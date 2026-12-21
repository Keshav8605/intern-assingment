import { currentUsage } from "@/lib/quota";
import { isTestToolsAuthorized } from "@/lib/test-auth";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { normalizeServiceCode } from "@/lib/validation";

export const dynamic = "force-dynamic";

function parseProviderPages(raw: string | null): Map<string, number> {
  const map = new Map<string, number>();
  if (!raw) return map;
  for (const part of raw.split(",")) {
    const [code, pageStr] = part.split(":");
    const pageNum = Number(pageStr);
    if (code && Number.isInteger(pageNum) && pageNum >= 1) {
      map.set(code.trim().toUpperCase(), pageNum);
    }
  }
  return map;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const search = params.get("search")?.trim() || "";
  const serviceParam = params.get("service")?.trim() || "ALL";
  const pageSizeRaw = Number(params.get("pageSize") || "5");
  const pageSize = Number.isInteger(pageSizeRaw) ? Math.min(Math.max(pageSizeRaw, 1), 25) : 5;
  const providerPages = parseProviderPages(params.get("pages"));
  const serviceFilter = serviceParam === "ALL" ? null : normalizeServiceCode(serviceParam);

  const unlocked = isTestToolsAuthorized(request);
  if (search.length > 100 || (!serviceFilter && serviceParam !== "ALL")) {
    return NextResponse.json({ error: "Invalid search or service" }, { status: 400 });
  }
  try {
    // Use one consistent snapshot for all eight sections. The window query
    // returns only a page per provider, with no per-provider network calls.
    const result = await prisma.$transaction(
      async (tx) => {
        const providers = await tx.provider.findMany({
          orderBy: { displayOrder: "asc" },
          include: {
            providerServices: {
              include: { service: { select: { code: true, name: true } } },
              orderBy: { service: { code: "asc" } },
            },
            _count: { select: { assignments: true } },
          },
        });
        const searchPattern = "%" + search.replace(/[\\%_]/g, "\\$&") + "%";
        const pages = JSON.stringify(
          Object.fromEntries([...providerPages].map(([k, v]) => [k, Math.min(v, 1000000)])),
        );
        const rows = await tx.$queryRaw<
          Array<{
            providerId: string;
            total: number;
            assignmentId: string;
            leadId: string;
            customerName: string;
            mobileNumber: string;
            city: string;
            serviceCode: string;
            serviceName: string;
            description: string;
            allocationRole: string;
            receivedAt: Date;
            notificationStatus: string;
          }>
        >`
        WITH ranked AS (
          SELECT a.id, a.provider_id,
            row_number() OVER (PARTITION BY a.provider_id ORDER BY a.assigned_at DESC, a.id DESC) AS pos,
            count(*) OVER (PARTITION BY a.provider_id)::int AS total
          FROM lead_assignments a
          JOIN services s ON s.id = a.service_id
          JOIN leads l ON l.id = a.lead_id
          WHERE TRUE
          ${serviceFilter ? Prisma.sql`AND s.code = ${serviceFilter}` : Prisma.empty}
          ${
            search
              ? Prisma.sql`AND (l.city ILIKE ${searchPattern}
            ${
              unlocked
                ? Prisma.sql`OR l.customer_name ILIKE ${searchPattern}
              OR l.mobile_number ILIKE ${searchPattern} OR l.description ILIKE ${searchPattern}`
                : Prisma.empty
            }
          )`
              : Prisma.empty
          }
        )
        SELECT p.id AS "providerId", r.total, a.id AS "assignmentId", l.id AS "leadId",
          l.customer_name AS "customerName", l.mobile_number AS "mobileNumber", l.city,
          s.code AS "serviceCode", s.name AS "serviceName", l.description,
          a.role::text AS "allocationRole", a.assigned_at AS "receivedAt",
          COALESCE(n.status::text, 'PENDING') AS "notificationStatus"
        FROM ranked r
        JOIN providers p ON p.id = r.provider_id
        JOIN lead_assignments a ON a.id = r.id
        JOIN leads l ON l.id = a.lead_id
        JOIN services s ON s.id = a.service_id
        LEFT JOIN notification_logs n ON n.assignment_id = a.id
        WHERE (r.pos - 1) / ${pageSize} = LEAST(
          COALESCE((${pages}::jsonb ->> p.code)::int, 1) - 1, (r.total - 1) / ${pageSize})
        ORDER BY p.display_order, r.pos
      `;
        const [summary] = await tx.$queryRaw<
          Array<{
            totalLeads: number;
            allocatedLeads: number;
            pendingLeads: number;
            failedNotifications: number;
            latestEventId: number;
          }>
        >`
        SELECT count(*)::int AS "totalLeads",
          count(*) FILTER (WHERE allocation_status='ALLOCATED')::int AS "allocatedLeads",
          count(*) FILTER (WHERE allocation_status='PENDING_ALLOCATION')::int AS "pendingLeads",
          (SELECT count(*)::int FROM notification_logs WHERE status='FAILED') AS "failedNotifications",
          (SELECT COALESCE(max(id),0) FROM system_events) AS "latestEventId"
        FROM leads
      `;
        return {
          summary,
          unlocked,
          providers: providers.map((provider) => {
            const leads = rows.filter((row) => row.providerId === provider.id);
            const totalItems = leads[0]?.total ?? 0;
            const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
            const usedQuota = currentUsage(provider);
            return {
              id: provider.id,
              code: provider.code,
              name: provider.name,
              displayOrder: provider.displayOrder,
              isActive: provider.isActive,
              subscriptionStatus: provider.subscriptionStatus,
              monthlyQuota: provider.monthlyQuota,
              usedQuota,
              remainingQuota: provider.monthlyQuota - usedQuota,
              totalLeadsReceived: provider._count.assignments,
              servicesOffered: provider.providerServices.map((ps) => ({
                ...ps.service,
                role: ps.allocationRole,
              })),
              pagination: {
                page: Math.min(providerPages.get(provider.code) ?? 1, totalPages),
                pageSize,
                totalItems,
                totalPages,
              },
              leads: leads.map((row) =>
                unlocked
                  ? row
                  : {
                      ...row,
                      customerName: "Customer " + row.leadId.slice(-5).toUpperCase(),
                      mobileNumber: "••••••" + row.mobileNumber.slice(-4),
                      description: "Private enquiry",
                    },
              ),
            };
          }),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15000 },
    );
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("GET /api/dashboard error:", err);
    return NextResponse.json({ error: "Failed to load provider dashboard" }, { status: 500 });
  }
}
