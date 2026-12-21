import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { retryPendingAllocations } from "@/lib/distribution";
import { isTestToolsAuthorized } from "@/lib/test-auth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isTestToolsAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const input = z
    .object({ leadId: z.string().trim().min(1).optional() })
    .strict()
    .safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Invalid retry request" }, { status: 400 });
  const { leadId } = input.data;
  try {
    const summary = await retryPendingAllocations(leadId);
    return NextResponse.json(summary);
  } catch (err) {
    console.error("POST /api/test-tools/retry-allocations error:", err);
    return NextResponse.json({ error: "Failed to retry pending allocations" }, { status: 500 });
  }
}
