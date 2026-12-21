import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const [servicesCount, providersCount, leadsCount] = await Promise.all([
      prisma.service.count(),
      prisma.provider.count(),
      prisma.lead.count(),
    ]);

    return NextResponse.json({
      ok: true,
      database: "connected",
      counts: {
        services: servicesCount,
        providers: providersCount,
        leads: leadsCount,
      },
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        database: "disconnected",
        error: "Database connection failed",
      },
      { status: 503 },
    );
  }
}
