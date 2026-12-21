import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { PaymentStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isTestToolsAuthorized } from "@/lib/test-auth";
import { processPaymentWebhook, signWebhookPayload } from "@/lib/webhook";

export const dynamic = "force-dynamic";

const simulateWebhookSchema = z.object({
  mode: z.enum(["success", "failed", "duplicate", "invalid_signature"]),
  providerCode: z.string().trim().optional().default("PROVIDER_1"),
});

export async function POST(request: NextRequest) {
  if (!isTestToolsAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawJson: unknown;
  try {
    rawJson = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = simulateWebhookSchema.safeParse(rawJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const { mode, providerCode } = parsed.data;

  try {
    if (mode === "duplicate") {
      const lastProcessed = await prisma.paymentEvent.findFirst({
        where: {
          provider: { OR: [{ code: providerCode.toUpperCase() }, { id: providerCode }] },
          outcome: "PROCESSED",
          eventId: { not: null },
        },
        orderBy: { createdAt: "desc" },
        include: { payment: { select: { id: true, orderId: true } } },
      });

      if (!lastProcessed || !lastProcessed.eventId || !lastProcessed.payment) {
        return NextResponse.json(
          {
            error:
              "No successful payment found for this provider. Run 'Simulate Successful Payment' first.",
          },
          { status: 400 },
        );
      }

      const payload = JSON.stringify({
        eventId: lastProcessed.eventId,
        eventType: "payment.succeeded",
        paymentId: lastProcessed.payment.id,
        orderId: lastProcessed.payment.orderId,
      });

      const signature = signWebhookPayload(payload);
      const webhookResult = await processPaymentWebhook({
        rawBody: payload,
        signatureHeader: signature,
      });

      return NextResponse.json({
        mode,
        replayedEventId: lastProcessed.eventId,
        orderId: lastProcessed.payment.orderId,
        webhookStatus: webhookResult.statusCode,
        webhookResponse: webhookResult.body,
      });
    }

    const provider = await prisma.provider.findFirst({
      where: {
        OR: [{ code: providerCode.toUpperCase() }, { id: providerCode }],
      },
      select: { id: true, code: true, name: true },
    });

    if (!provider) {
      return NextResponse.json({ error: `Provider ${providerCode} not found` }, { status: 404 });
    }

    // Complete the selected provider's pending subscription if one exists.
    const payment =
      (await prisma.payment.findFirst({
        where: { providerId: provider.id, status: PaymentStatus.PENDING },
        orderBy: { createdAt: "desc" },
      })) ??
      (await prisma.payment.create({
        data: { providerId: provider.id, orderId: `ord_${crypto.randomUUID()}` },
      }));

    const eventId = `evt_${crypto.randomBytes(8).toString("hex")}`;
    const eventType = mode === "failed" ? "payment.failed" : "payment.succeeded";
    const payload = JSON.stringify({
      eventId,
      eventType,
      paymentId: payment.id,
      orderId: payment.orderId,
      ...(mode === "failed" ? { reason: "Simulated card declined (insufficient funds)" } : {}),
    });

    const signature = mode === "invalid_signature" ? "0".repeat(64) : signWebhookPayload(payload);

    const webhookResult = await processPaymentWebhook({
      rawBody: payload,
      signatureHeader: signature,
    });

    return NextResponse.json({
      mode,
      providerName: provider.name,
      paymentId: payment.id,
      orderId: payment.orderId,
      eventId,
      webhookStatus: webhookResult.statusCode,
      webhookResponse: webhookResult.body,
    });
  } catch (err) {
    console.error("POST /api/test-tools/simulate-webhook error:", err);
    return NextResponse.json({ error: "Failed to simulate webhook" }, { status: 500 });
  }
}
