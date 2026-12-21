import nodemailer from "nodemailer";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { recordSystemEvent } from "./events";

export interface NotificationDispatchResult {
  notificationId: string;
  providerName: string;
  recipient: string;
  status: "SENT" | "FAILED";
  attempts: number;
  error?: string;
}

export interface RetryNotificationsSummary {
  attempted: number;
  sent: number;
  failed: number;
  results: NotificationDispatchResult[];
}

/**
 * Sends a single email notification via configured SMTP transport,
 * or falls back to a deterministic simulated dispatcher when SMTP_HOST is unset.
 */
async function deliverEmail(params: {
  recipient: string;
  providerName: string;
  serviceName: string;
  customerName: string;
  mobileNumber: string;
  city: string;
  description: string;
  forceFail?: boolean;
}): Promise<void> {
  if (params.forceFail) {
    throw new Error("Simulated email gateway failure: SMTP 421 connection timed out");
  }

  const smtpHost = process.env.SMTP_HOST?.trim();
  if (smtpHost) {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 12000,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT || 587) === 465,
      auth:
        process.env.SMTP_USER && process.env.SMTP_PASS
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
          : undefined,
    });

    await transporter.sendMail({
      from: process.env.SMTP_FROM || "notifications@prowider.local",
      to: params.recipient,
      subject: `[Prowider] New ${params.serviceName} Lead: ${params.customerName} (${params.city})`,
      text: [
        `Hello ${params.providerName},`,
        "",
        `You have received a new lead for ${params.serviceName}:`,
        `Customer: ${params.customerName}`,
        `Mobile: ${params.mobileNumber}`,
        `City: ${params.city}`,
        `Requirement: ${params.description}`,
      ].join("\n"),
    });
    return;
  }

  // Simulated delivery path for local/demo environments without an external SMTP relay.
  if (!params.recipient.includes("@")) {
    throw new Error(`Invalid provider email address: ${params.recipient}`);
  }
}

/**
 * Dispatches notifications for a list of NotificationLog IDs without ever modifying
 * LeadAssignment rows. Safe against repeated retries.
 */
export async function dispatchNotificationsByIds(
  notificationIds: string[],
  options?: { forceFail?: boolean },
): Promise<NotificationDispatchResult[]> {
  if (notificationIds.length === 0) return [];

  const logs = await prisma.notificationLog.findMany({
    where: { id: { in: notificationIds } },
    include: {
      provider: { select: { name: true } },
      lead: {
        select: {
          customerName: true,
          mobileNumber: true,
          city: true,
          description: true,
          service: { select: { name: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const results: NotificationDispatchResult[] = [];

  // Bound SMTP concurrency. Claim each row before I/O without holding DB locks
  // during delivery. A crashed sender's lease can be reclaimed after two minutes.
  for (let i = 0; i < logs.length; i += 3) {
    await Promise.all(
      logs.slice(i, i + 3).map(async (log) => {
        const claimed = await prisma.notificationLog.updateMany({
          where: { id: log.id, attempts: log.attempts, ...retryable() },
          data: { status: "PENDING", attempts: { increment: 1 }, lastAttemptAt: new Date() },
        });
        if (!claimed.count) return;

        let error: string | undefined;
        try {
          await deliverEmail({
            recipient: log.recipient,
            providerName: log.provider.name,
            serviceName: log.lead.service.name,
            customerName: log.lead.customerName,
            mobileNumber: log.lead.mobileNumber,
            city: log.lead.city,
            description: log.lead.description,
            forceFail: options?.forceFail,
          });
        } catch (err) {
          error = err instanceof Error && err.message ? err.message : "Email delivery failed";
        }

        const attempts = log.attempts + 1;
        const status = error ? "FAILED" : "SENT";
        const done = await prisma.$transaction(async (tx) => {
          const saved = await tx.notificationLog.updateMany({
            where: { id: log.id, attempts, status: "PENDING" },
            data: { status, sentAt: error ? null : new Date(), lastError: error ?? null },
          });
          if (saved.count)
            await recordSystemEvent(
              tx,
              "NOTIFICATION_UPDATED",
              `${log.provider.name} email ${status.toLowerCase()}`,
            );
          return saved.count;
        });
        if (done)
          results.push({
            notificationId: log.id,
            providerName: log.provider.name,
            recipient: log.recipient,
            status,
            attempts,
            error,
          });
      }),
    );
  }

  return results;
}

/**
 * Retries all FAILED (or stale PENDING) notifications without creating duplicate LeadAssignments.
 */
export async function retryFailedNotifications(
  notificationId?: string,
): Promise<RetryNotificationsSummary> {
  const pendingOrFailed = await prisma.notificationLog.findMany({
    where: { id: notificationId, ...retryable() },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });

  const ids = pendingOrFailed.map((item) => item.id);
  const results = await dispatchNotificationsByIds(ids, { forceFail: false });
  const sent = results.filter((r) => r.status === "SENT").length;
  const failed = results.filter((r) => r.status === "FAILED").length;

  return {
    attempted: results.length,
    sent,
    failed,
    results,
  };
}

function retryable(): Prisma.NotificationLogWhereInput {
  return {
    OR: [
      { status: "FAILED" },
      { status: "PENDING", lastAttemptAt: null },
      { status: "PENDING", lastAttemptAt: { lt: new Date(Date.now() - 120_000) } },
    ],
  };
}
