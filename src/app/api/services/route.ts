import { currentUsage } from "@/lib/quota";
import { selectProvidersForLead } from "@/lib/distribution";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Provider } from "@prisma/client";

export const dynamic = "force-dynamic";

function publicProvider(p: Provider) {
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    displayOrder: p.displayOrder,
    active: p.isActive && p.subscriptionStatus === "ACTIVE",
    remaining: p.monthlyQuota - currentUsage(p),
    quota: p.monthlyQuota,
  };
}

export async function GET() {
  try {
    const services = await prisma.service.findMany({
      orderBy: { code: "asc" },
      include: {
        providerServices: {
          include: { provider: true },
          orderBy: [
            { allocationRole: "asc" },
            { poolOrder: "asc" },
            { provider: { displayOrder: "asc" } },
          ],
        },
      },
    });
    return NextResponse.json({
      services: services.map(({ providerServices, ...s }) => {
        const group = (role: "MANDATORY" | "POOL") =>
          providerServices
            .filter((ps) => ps.allocationRole === role)
            .map(({ provider }) => ({ ...provider, usedQuota: currentUsage(provider) }));
        const mandatoryProviders = group("MANDATORY");
        const poolProviders = group("POOL");
        const preview = selectProvidersForLead({ ...s, mandatoryProviders, poolProviders });
        return {
          ...s,
          mandatoryProviders: mandatoryProviders.map(publicProvider),
          poolProviders: poolProviders.map(publicProvider),
          next: preview.ok
            ? preview.selected.map(({ provider, role }) => ({ name: provider.name, role }))
            : [],
          reason: preview.ok ? null : preview.reason,
        };
      }),
    });
  } catch (err) {
    console.error("GET /api/services error:", err);
    return NextResponse.json({ error: "Failed to load services" }, { status: 500 });
  }
}
