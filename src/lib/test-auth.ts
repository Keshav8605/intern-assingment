import crypto from "crypto";
import type { NextRequest } from "next/server";
import { getSessionSigningSecret, getTestToolsAccessKey } from "./env";

export const TEST_SESSION_COOKIE = "prowider_test_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

function safeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyAccessKey(candidate: string): boolean {
  if (!candidate) return false;
  return safeStringEqual(candidate.trim(), getTestToolsAccessKey());
}

export function createTestSessionToken(nowMs: number = Date.now()): string {
  const expiresAt = nowMs + SESSION_TTL_MS;
  const payload = `${expiresAt}`;
  const sig = crypto.createHmac("sha256", getSessionSigningSecret()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function verifyTestSessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [expiresStr, providedSig] = parts;
  const expiresAt = Number(expiresStr);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
    return false;
  }
  const expectedSig = crypto
    .createHmac("sha256", getSessionSigningSecret())
    .update(expiresStr)
    .digest("hex");
  return safeStringEqual(providedSig, expectedSig);
}

export function isTestToolsAuthorized(request: NextRequest): boolean {
  const headerKey = request.headers.get("x-test-tools-key");
  if (headerKey && verifyAccessKey(headerKey)) {
    return true;
  }
  const cookieToken = request.cookies.get(TEST_SESSION_COOKIE)?.value;
  return verifyTestSessionToken(cookieToken);
}
