import crypto from "crypto";
import { PaymentStatus, Prisma, SubscriptionStatus, WebhookOutcome } from "@prisma/client";
import { getWebhookSecret } from "./env";
import { prisma } from "./prisma";
import { recordSystemEvent } from "./events";
import { webhookPayloadSchema } from "./validation";

export function signWebhookPayload(rawBody: string, secret: string = getWebhookSecret()): string {
  return crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string = getWebhookSecret(),
): boolean {
  if (!signatureHeader) return false;
  const cleaned = signatureHeader.trim().replace(/^sha256=/i, "");
  if (!/^[a-f0-9]{64}$/i.test(cleaned)) {
    return false;
  }

  const expectedHex = signWebhookPayload(rawBody, secret);
  const providedBuf = Buffer.from(cleaned.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export interface WebhookProcessResult {
  statusCode: number;
  body: Record<string, unknown>;
}

/**
 * Verifies HMAC-SHA256 webhook signature, enforces DB-level idempotency via
 * ProcessedWebhookEvent + Payment row lock, handles payment failures, records
 * full immutable PaymentEvent history, and resets provider quota at most once.
 */
export async function processPaymentWebhook(params: {
  rawBody: string;
  signatureHeader: string | null;
}): Promise<WebhookProcessResult> {
  const { rawBody, signatureHeader } = params;

  const signatureValid = verifyWebhookSignature(rawBody, signatureHeader);
  if (!signatureValid) {
    await prisma.paymentEvent.create({
      data: {
        eventType: "unverified",
        outcome: WebhookOutcome.REJECTED_INVALID_SIGNATURE,
        signatureValid: false,
        payload: {},
        message: "Signature verification failed.",
      },
    });
    return {
      statusCode: 401,
      body: {
        ok: false,
        error: "Invalid webhook signature",
        outcome: WebhookOutcome.REJECTED_INVALID_SIGNATURE,
      },
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    parsedJson = null;
  }
  const validation = webhookPayloadSchema.safeParse(parsedJson);
  if (!validation.success) {
    await prisma.paymentEvent.create({
      data: {
        eventType: "invalid",
        outcome: WebhookOutcome.REJECTED_INVALID_PAYLOAD,
        signatureValid: true,
        payload: {},
        message: validation.error.issues.map((i) => i.message).join("; "),
      },
    });

    return {
      statusCode: 400,
      body: {
        ok: false,
        error: "Invalid webhook payload",
        details: validation.error.flatten().fieldErrors,
      },
    };
  }

  const payload = validation.data;

  try {
    const txResult = await prisma.$transaction(
      async (tx) => {
        const [payment] = await tx.$queryRaw<
          Array<{
            id: string;
            providerId: string;
            orderId: string;
            status: PaymentStatus;
          }>
        >`
        SELECT id, provider_id AS "providerId", order_id AS "orderId", status::text
        FROM payments
        WHERE ${payload.paymentId ? Prisma.sql`id = ${payload.paymentId}` : Prisma.sql`order_id = ${payload.orderId}`}
        FOR NO KEY UPDATE
      `;

        if (!payment || (payload.orderId && payload.orderId !== payment.orderId)) {
          const error = payment ? "Payment and order IDs do not match" : "Payment record not found";
          await tx.paymentEvent.create({
            data: {
              eventId: payload.eventId,
              eventType: payload.eventType,
              signatureValid: true,
              outcome: WebhookOutcome.REJECTED_INVALID_PAYLOAD,
              payload,
              message: error,
            },
          });
          return { statusCode: payment ? 400 : 404, body: { ok: false, error } };
        }

        // ON CONFLICT DO NOTHING leaves the transaction usable for the replay audit.
        const claim = await tx.processedWebhookEvent.createMany({
          data: [{ eventId: payload.eventId, paymentId: payment.id, eventType: payload.eventType }],
          skipDuplicates: true,
        });
        if (!claim.count || payment.status !== PaymentStatus.PENDING) {
          const message = !claim.count
            ? "Duplicate event ID. Quota unchanged."
            : `Payment already ${payment.status}. Quota unchanged.`;
          await tx.paymentEvent.create({
            data: {
              paymentId: payment.id,
              providerId: payment.providerId,
              eventId: payload.eventId,
              eventType: payload.eventType,
              outcome: WebhookOutcome.REJECTED_DUPLICATE,
              signatureValid: true,
              payload,
              message,
            },
          });

          return {
            statusCode: 409,
            body: {
              ok: false,
              duplicate: true,
              error: message,
              outcome: WebhookOutcome.REJECTED_DUPLICATE,
            },
          };
        }

        if (payload.eventType === "payment.failed") {
          const reason = payload.reason || "Payment declined by payment gateway";
          await tx.payment.update({
            where: { id: payment.id },
            data: {
              status: PaymentStatus.FAILED,
              failureReason: reason,
            },
          });

          const provider = await tx.provider.findUnique({
            where: { id: payment.providerId },
            select: { name: true },
          });

          await tx.paymentEvent.create({
            data: {
              paymentId: payment.id,
              providerId: payment.providerId,
              eventId: payload.eventId,
              eventType: payload.eventType,
              outcome: WebhookOutcome.FAILED_PAYMENT,
              signatureValid: true,
              payload,
              message: `Payment ${payment.orderId} failed for ${provider?.name ?? payment.providerId}: ${reason}`,
            },
          });

          await recordSystemEvent(
            tx,
            "PAYMENT_UPDATED",
            `Payment failed for ${provider?.name ?? payment.providerId} (${payment.orderId})`,
          );

          return {
            statusCode: 200,
            body: {
              ok: true,
              outcome: WebhookOutcome.FAILED_PAYMENT,
              paymentId: payment.id,
              orderId: payment.orderId,
              status: PaymentStatus.FAILED,
              message: "Failed payment recorded; subscription and quota unchanged.",
            },
          };
        }

        const now = new Date();
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.SUCCEEDED,
            paidAt: now,
            quotaResetCount: 1,
          },
        });

        const updatedProvider = await tx.provider.update({
          where: { id: payment.providerId },
          data: {
            subscriptionStatus: SubscriptionStatus.ACTIVE,

            monthlyQuota: 10,
            usedQuota: 0,
            quotaResetAt: now,
          },
          select: {
            id: true,
            name: true,
            monthlyQuota: true,
            usedQuota: true,
            subscriptionStatus: true,
          },
        });

        await tx.paymentEvent.create({
          data: {
            paymentId: payment.id,
            providerId: payment.providerId,
            eventId: payload.eventId,
            eventType: payload.eventType,
            outcome: WebhookOutcome.PROCESSED,
            signatureValid: true,
            payload,
            message: `Payment ${payment.orderId} succeeded; ${updatedProvider.name} subscription ACTIVE and quota reset to 10.`,
          },
        });

        await recordSystemEvent(
          tx,
          "QUOTA_UPDATED",
          `${updatedProvider.name} subscription renewed via webhook (${payment.orderId}); quota reset to 10`,
        );

        return {
          statusCode: 200,
          body: {
            ok: true,
            outcome: WebhookOutcome.PROCESSED,
            paymentId: payment.id,
            orderId: payment.orderId,
            status: PaymentStatus.SUCCEEDED,
            provider: {
              id: updatedProvider.id,
              name: updatedProvider.name,
              subscriptionStatus: updatedProvider.subscriptionStatus,
              monthlyQuota: updatedProvider.monthlyQuota,
              usedQuota: updatedProvider.usedQuota,
              remainingQuota: updatedProvider.monthlyQuota - updatedProvider.usedQuota,
            },
          },
        };
      },
      { maxWait: 15000, timeout: 15000 },
    );

    return txResult;
  } catch (err) {
    console.error("Webhook processing error:", err);
    return {
      statusCode: 500,
      body: {
        ok: false,
        error: "Internal error while processing webhook",
      },
    };
  }
}
