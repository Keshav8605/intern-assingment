import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma";
import {
  createAndDistributeLead,
  DuplicateLeadError,
  retryPendingAllocations,
} from "../src/lib/distribution";
import { processPaymentWebhook, signWebhookPayload } from "../src/lib/webhook";
import { retryFailedNotifications } from "../src/lib/notifications";
import { enquiryInputSchema } from "../src/lib/validation";

async function verify() {
  assert.match(new URL(process.env.DATABASE_URL!).searchParams.get("schema") ?? "", /^qa_[0-9a-f]{24}$/);
  const lead = (i: number, serviceType = "1", fail = false) =>
    createAndDistributeLead(
      enquiryInputSchema.parse({
        customerName: "Fixture",
        city: "Mumbai",
        description: "Check allocation",
        mobileNumber: String(9000000000 + i),
        serviceType,
      }),
      { forceNotificationFailure: fail },
    );
  const batch = await Promise.all(Array.from({ length: 20 }, (_, i) => lead(i)));
  const allocated = batch.filter((x) => x.lead.allocationStatus === "ALLOCATED");
  assert.equal(allocated.length, 10);
  const providers = await prisma.provider.findMany({ orderBy: { displayOrder: "asc" } });
  assert.deepEqual(
    providers.map((p) => p.usedQuota),
    [10, 7, 7, 6, 0, 0, 0, 0],
  );
  for (const row of await prisma.lead.findMany({
    include: { assignments: true, notifications: true },
  })) {
    const count = row.allocationStatus === "ALLOCATED" ? 3 : 0;
    assert.equal(new Set(row.assignments.map((a) => a.providerId)).size, count);
    assert.equal(row.notifications.length, count);
    if (count) assert.ok(row.assignments.some((a) => a.providerId === providers[0].id));
    else assert.match(row.pendingReason!, /exhausted/);
  }
  console.log("20 concurrent enquiries • 10 allocated, 10 pending, 30 unique assignments");
  const race = await Promise.allSettled(Array.from({ length: 10 }, () => lead(0, "2", true)));
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(
    race.filter((x) => x.status === "rejected" && x.reason instanceof DuplicateLeadError).length,
    9,
  );
  assert.equal(await prisma.notificationLog.count({ where: { status: "FAILED" } }), 3);
  const retries = await Promise.all([retryFailedNotifications(), retryFailedNotifications()]);
  assert.equal(retries[0].sent + retries[1].sent, 3);
  assert.equal(await prisma.leadAssignment.count(), 33);
  assert.equal(await prisma.notificationLog.count({ where: { attempts: 2, status: "SENT" } }), 3);
  console.log("Same mobile across services • 1 accepted, 9 duplicates, 3 emails recovered once");

  const providerId = providers[0].id;
  const payment = await prisma.payment.create({ data: { orderId: "qa_order", providerId } });
  const callback = (
    eventId: string,
    orderId = payment.orderId,
    bad = false,
    eventType = "payment.succeeded",
  ) => {
    const rawBody = JSON.stringify({ eventId, eventType, orderId });
    return processPaymentWebhook({
      rawBody,
      signatureHeader: bad ? "bad" : signWebhookPayload(rawBody),
    });
  };
  assert.equal((await callback("evt_first", payment.orderId, true)).statusCode, 401);
  await prisma.payment.create({ data: { orderId: "qa_declined", providerId } });
  assert.equal(
    (await callback("evt_declined", "qa_declined", false, "payment.failed")).body.outcome,
    "FAILED_PAYMENT",
  );
  const usage = async () =>
    (await prisma.provider.findUniqueOrThrow({ where: { id: providerId } })).usedQuota;
  assert.equal(await usage(), 10);
  const calls = await Promise.all(Array.from({ length: 10 }, () => callback("evt_first")));
  assert.equal(calls.filter((x) => x.statusCode === 200).length, 1);
  assert.equal(calls.filter((x) => x.statusCode === 409).length, 9);
  assert.equal(await usage(), 0);
  const pending = batch.find((x) => !x.assignedProviders.length)!.lead.id;
  await Promise.all([retryPendingAllocations(pending), retryPendingAllocations(pending)]);
  assert.equal(await prisma.leadAssignment.count({ where: { leadId: pending } }), 3);
  assert.equal((await callback("evt_different")).statusCode, 409);
  assert.equal(await usage(), 1);
  assert.equal(await prisma.paymentEvent.count({ where: { outcome: "REJECTED_DUPLICATE" } }), 10);
  console.log("Webhook replay • 1 reset, 10 audited rejections and one concurrent recovery");
  await prisma.provider.update({ where: { id: providerId }, data: { isActive: false } });
  assert.match((await lead(30, "3")).lead.pendingReason!, /inactive/);
  await prisma.provider.update({
    where: { id: providerId },
    data: { isActive: true, usedQuota: 10, quotaResetAt: new Date(0) },
  });
  assert.deepEqual(
    (await lead(31, "3")).assignedProviders.map((p) => p.code),
    ["PROVIDER_1", "PROVIDER_4", "PROVIDER_2"],
  );
  assert.equal(await usage(), 1);
  console.log("Inactive provider, UTC rollover and Service 3 rotation passed");
}
verify().finally(() => prisma.$disconnect());
