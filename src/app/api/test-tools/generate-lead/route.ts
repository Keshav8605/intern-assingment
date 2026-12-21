import { randomInt } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAndDistributeLead, DuplicateLeadError } from "@/lib/distribution";
import { isTestToolsAuthorized } from "@/lib/test-auth";
import type { ServiceCode } from "@/lib/validation";

export const dynamic = "force-dynamic";

const generateSchema = z.object({
  count: z.number().int().min(1).max(25).default(1),
  serviceType: z.enum(["SERVICE_1", "SERVICE_2", "SERVICE_3", "MIXED"]).default("SERVICE_1"),
  simulateNotificationFailure: z.boolean().optional().default(false),
  includeDuplicate: z.boolean().optional().default(false),
});

const SAMPLE_CITIES = ["Mumbai", "Bengaluru", "Delhi", "Pune", "Hyderabad", "Chennai", "Jaipur"];
const SERVICE_POOL: ServiceCode[] = ["SERVICE_1", "SERVICE_2", "SERVICE_3"];

export async function POST(request: NextRequest) {
  if (!isTestToolsAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = generateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const { count, serviceType, simulateNotificationFailure, includeDuplicate } = parsed.data;
  const start = Date.now();
  const batch = randomInt(1000000000, 10000000000);
  const tasks = Array.from({ length: count }, (_, idx) => {
    const slot = includeDuplicate && idx === 1 ? 0 : idx;
    const resolvedService: ServiceCode =
      serviceType === "MIXED" ? SERVICE_POOL[slot % SERVICE_POOL.length] : serviceType;
    const mobileNumber = `99${batch}${String(slot).padStart(2, "0")}`;

    return createAndDistributeLead(
      {
        customerName: `Test Customer ${idx + 1}`,
        mobileNumber,
        city: SAMPLE_CITIES[idx % SAMPLE_CITIES.length],
        serviceType: resolvedService,
        description: `Automated concurrency & distribution test lead #${idx + 1} for ${resolvedService}.`,
      },
      {
        forceNotificationFailure: simulateNotificationFailure,
      },
    )
      .then((res) => ({
        index: idx + 1,
        outcome: res.lead.allocationStatus,
        leadId: res.lead.id,
        serviceCode: res.lead.serviceCode,
        mobileNumber: res.lead.mobileNumber,
        assignedProviders: res.assignedProviders.map((p) => p.name),
        pendingReason: res.lead.pendingReason,
        notificationStatuses: res.notifications.map((n) => `${n.providerName}:${n.status}`),
      }))
      .catch((err) => {
        if (err instanceof DuplicateLeadError) {
          return {
            index: idx + 1,
            outcome: "DUPLICATE_REJECTED" as const,
            serviceCode: resolvedService,
            mobileNumber,
            error: err.message,
          };
        }
        return {
          index: idx + 1,
          outcome: "ERROR" as const,
          serviceCode: resolvedService,
          mobileNumber,
          error: err instanceof Error ? err.message : "Unknown error",
        };
      });
  });

  const results = await Promise.all(tasks);
  const durationMs = Date.now() - start;

  const summary = {
    requested: count,
    durationMs,
    allocated: results.filter((r) => r.outcome === "ALLOCATED").length,
    pendingAllocation: results.filter((r) => r.outcome === "PENDING_ALLOCATION").length,
    duplicateRejected: results.filter((r) => r.outcome === "DUPLICATE_REJECTED").length,
    errors: results.filter((r) => r.outcome === "ERROR").length,
  };

  return NextResponse.json({ summary, results });
}
