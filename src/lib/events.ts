import type { Prisma } from "@prisma/client";

export type SystemEventType =
  | "LEAD_ALLOCATED"
  | "LEAD_PENDING"
  | "QUOTA_UPDATED"
  | "PAYMENT_UPDATED"
  | "NOTIFICATION_UPDATED"
  | "PROVIDER_UPDATED";

export async function recordSystemEvent(
  tx: Prisma.TransactionClient,
  eventType: SystemEventType,
  summary: string,
): Promise<void> {
  await tx.systemEvent.create({
    data: {
      eventType,
      summary,
    },
  });
}
