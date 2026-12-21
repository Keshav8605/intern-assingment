import { NextRequest, NextResponse } from "next/server";
import { SubscriptionStatus } from "@prisma/client";
import { z } from "zod";
import { recordSystemEvent } from "@/lib/events";
import { prisma } from "@/lib/prisma";
import { isTestToolsAuthorized } from "@/lib/test-auth";

export const dynamic = "force-dynamic";

const providerStateSchema = z.object({
  providerId: z.string().trim().min(1),
  isActive: z.boolean().optional(),
  usedQuota: z.number().int().min(0).max(10).optional(),
  subscriptionStatus: z.nativeEnum(SubscriptionStatus).optional(),
});

export async function PATCH(request: NextRequest) {
  if (!isTestToolsAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = providerStateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const { providerId, isActive, usedQuota, subscriptionStatus } = parsed.data;

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.provider.findFirst({
        where: { OR: [{ id: providerId }, { code: providerId.toUpperCase() }] },
      });
      if (!existing) return null;

      const nextUsedQuota =
        usedQuota !== undefined ? Math.min(usedQuota, existing.monthlyQuota) : existing.usedQuota;

      const provider = await tx.provider.update({
        where: { id: existing.id },
        data: {
          ...(isActive !== undefined ? { isActive } : {}),
          ...(subscriptionStatus !== undefined ? { subscriptionStatus } : {}),
          ...(usedQuota !== undefined ? { usedQuota: nextUsedQuota, quotaResetAt: new Date() } : {}),
        },
      });

      await recordSystemEvent(
        tx,
        "PROVIDER_UPDATED",
        `${provider.name} updated (active=${provider.isActive}, quota=${provider.usedQuota}/${provider.monthlyQuota})`,
      );

      return provider;
    });

    if (!updated) {
      return NextResponse.json({ error: "Provider not found" }, { status: 404 });
    }

    return NextResponse.json({ provider: updated });
  } catch (err) {
    console.error("PATCH /api/test-tools/provider-state error:", err);
    return NextResponse.json({ error: "Failed to update provider state" }, { status: 500 });
  }
}
