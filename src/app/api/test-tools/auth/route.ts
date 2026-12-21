import { NextRequest, NextResponse } from "next/server";
import {
  createTestSessionToken,
  isTestToolsAuthorized,
  TEST_SESSION_COOKIE,
  verifyAccessKey,
} from "@/lib/test-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return NextResponse.json({
    authorized: isTestToolsAuthorized(request),
  });
}

export async function POST(request: NextRequest) {
  let body: { accessKey?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const accessKey = typeof body?.accessKey === "string" ? body.accessKey : "";
  if (!verifyAccessKey(accessKey)) {
    return NextResponse.json({ error: "Invalid evaluator access key" }, { status: 401 });
  }

  const token = createTestSessionToken();
  const response = NextResponse.json({ authorized: true });
  response.cookies.set(TEST_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });

  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ authorized: false });
  response.cookies.delete(TEST_SESSION_COOKIE);
  return response;
}
