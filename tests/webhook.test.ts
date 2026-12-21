import { describe, expect, it } from "vitest";
import { signWebhookPayload, verifyWebhookSignature } from "@/lib/webhook";

describe("webhook HMAC-SHA256 signing & verification", () => {
  const secret = "test-webhook-secret-key-at-least-32-chars";

  it("accepts valid HMAC-SHA256 signatures (raw and sha256= prefixed)", () => {
    const rawBody = JSON.stringify({
      eventId: "evt_123",
      eventType: "payment.succeeded",
      orderId: "ord_abc",
    });

    const sig = signWebhookPayload(rawBody, secret);
    expect(verifyWebhookSignature(rawBody, sig, secret)).toBe(true);
    expect(verifyWebhookSignature(rawBody, `sha256=${sig}`, secret)).toBe(true);
  });

  it("rejects tampered payloads, wrong secrets, missing or malformed signatures", () => {
    const rawBody = JSON.stringify({
      eventId: "evt_123",
      eventType: "payment.succeeded",
      orderId: "ord_abc",
    });
    const sig = signWebhookPayload(rawBody, secret);

    expect(verifyWebhookSignature(rawBody.replace("ord_abc", "ord_xyz"), sig, secret)).toBe(false);
    expect(verifyWebhookSignature(rawBody, sig, "wrong-secret-key-at-least-32-chars")).toBe(false);
    expect(verifyWebhookSignature(rawBody, null, secret)).toBe(false);
    expect(verifyWebhookSignature(rawBody, "not-a-hex-signature", secret)).toBe(false);
    expect(verifyWebhookSignature(rawBody, "0".repeat(64), secret)).toBe(false);
  });
});
