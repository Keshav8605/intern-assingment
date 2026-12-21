import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { retryFailedNotifications } from "@/lib/notifications";
import { isTestToolsAuthorized } from "@/lib/test-auth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isTestToolsAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const input = z
    .object({ notificationId: z.string().trim().min(1).optional() })
    .strict()
    .safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Invalid retry request" }, { status: 400 });
  const { notificationId } = input.data;
  try {
    const summary = await retryFailedNotifications(notificationId);
    return NextResponse.json(summary);
  } catch (err) {
    console.error("POST /api/test-tools/retry-notifications error:", err);
    return NextResponse.json({ error: "Failed to retry notifications" }, { status: 500 });
  }
}
