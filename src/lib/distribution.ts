import { AllocationRole, AllocationStatus, NotificationStatus, Prisma } from "@prisma/client";
import { isPrismaUniqueConstraintError, prisma } from "./prisma";
import { recordSystemEvent } from "./events";
import { dispatchNotificationsByIds, type NotificationDispatchResult } from "./notifications";
import { startOfMonth } from "./quota";
import type { ValidatedEnquiryInput } from "./validation";

export class DuplicateLeadError extends Error {
  constructor(message = "An enquiry with this mobile number already exists for this service.") {
    super(message);
    this.name = "DuplicateLeadError";
  }
}

export class ServiceNotFoundError extends Error {
  constructor(serviceCode: string) {
    super(`Service ${serviceCode} was not found in the database.`);
    this.name = "ServiceNotFoundError";
  }
}

export interface ProviderCandidate {
  id: string;
  code: string;
  name: string;
  email: string;
  displayOrder: number;
  monthlyQuota: number;
  usedQuota: number;
  isActive: boolean;
  subscriptionStatus: string;
}

export type SelectionResult =
  | {
      ok: true;
      selected: Array<{ provider: ProviderCandidate; role: AllocationRole }>;
      nextCursor: number;
    }
  | {
      ok: false;
      reason: string;
    };

/**
 * Pure deterministic lead allocation selector.
 * Enforces mandatory providers, active/subscription/quota eligibility,
 * exact required provider count (3), no duplicate providers, and persistent round-robin rotation.
 */
export function selectProvidersForLead(params: {
  requiredProviders: number;
  rotationCursor: number;
  mandatoryProviders: ProviderCandidate[];
  poolProviders: ProviderCandidate[];
}): SelectionResult {
  const { requiredProviders, rotationCursor, mandatoryProviders, poolProviders } = params;

  for (const provider of mandatoryProviders) {
    if (!provider.isActive) {
      return {
        ok: false,
        reason: `Mandatory provider ${provider.name} is inactive.`,
      };
    }
    if (provider.subscriptionStatus !== "ACTIVE") {
      return {
        ok: false,
        reason: `Mandatory provider ${provider.name} subscription is ${provider.subscriptionStatus}.`,
      };
    }
    if (provider.usedQuota >= provider.monthlyQuota) {
      return {
        ok: false,
        reason: `Mandatory provider ${provider.name} has exhausted monthly quota (${provider.usedQuota}/${provider.monthlyQuota}).`,
      };
    }
  }

  const selectedIds = new Set(mandatoryProviders.map((p) => p.id));
  const selected: Array<{ provider: ProviderCandidate; role: AllocationRole }> = mandatoryProviders.map(
    (provider) => ({
      provider,
      role: AllocationRole.MANDATORY,
    }),
  );

  const neededFromPool = requiredProviders - selected.length;
  if (neededFromPool < 0) {
    return {
      ok: false,
      reason: `Configuration error: mandatory providers (${selected.length}) exceed required count (${requiredProviders}).`,
    };
  }

  if (neededFromPool === 0) {
    return { ok: true, selected, nextCursor: rotationCursor };
  }

  if (poolProviders.length === 0) {
    return {
      ok: false,
      reason: "No pool providers configured for this service.",
    };
  }

  const poolLength = poolProviders.length;
  const startCursor = ((rotationCursor % poolLength) + poolLength) % poolLength;
  const poolSelected: Array<{ provider: ProviderCandidate; role: AllocationRole }> = [];
  let lastSelectedIndex = startCursor;

  for (let offset = 0; offset < poolLength && poolSelected.length < neededFromPool; offset++) {
    const idx = (startCursor + offset) % poolLength;
    const candidate = poolProviders[idx];
    if (selectedIds.has(candidate.id)) continue;

    const isEligible =
      candidate.isActive &&
      candidate.subscriptionStatus === "ACTIVE" &&
      candidate.usedQuota < candidate.monthlyQuota;

    if (isEligible) {
      selectedIds.add(candidate.id);
      poolSelected.push({ provider: candidate, role: AllocationRole.POOL });
      lastSelectedIndex = idx;
    }
  }

  if (poolSelected.length < neededFromPool) {
    return {
      ok: false,
      reason: `Insufficient eligible pool providers: required ${neededFromPool}, found ${poolSelected.length} active with remaining quota.`,
    };
  }

  const nextCursor = (lastSelectedIndex + 1) % poolLength;
  return {
    ok: true,
    selected: [...selected, ...poolSelected],
    nextCursor,
  };
}

interface LockedServiceRow {
  id: string;
  code: string;
  name: string;
  requiredProviders: number;
  rotationCursor: number;
}

interface AllocationTxOutcome {
  leadId: string;
  allocationStatus: AllocationStatus;
  pendingReason: string | null;
  assignedProviders: Array<{ id: string; code: string; name: string; role: AllocationRole }>;
  notificationIds: string[];
}

/**
 * Allocates an existing Lead inside an active Prisma transaction using NO KEY UPDATE locks.
 * These serialize writers without conflicting with the KEY SHARE locks held by
 * concurrent lead inserts on their service foreign key. Lock providers in code order.
 */
async function allocateLeadInTx(
  tx: Prisma.TransactionClient,
  leadId: string,
  serviceId: string,
): Promise<AllocationTxOutcome> {
  const lockedServices = await tx.$queryRaw<LockedServiceRow[]>`
    SELECT id, code, name, required_providers AS "requiredProviders", rotation_cursor AS "rotationCursor"
    FROM services
    WHERE id = ${serviceId}
    FOR NO KEY UPDATE
  `;

  const service = lockedServices[0];
  if (!service) {
    throw new ServiceNotFoundError(serviceId);
  }

  const rules = await tx.providerService.findMany({
    where: { serviceId },
    orderBy: [{ allocationRole: "asc" }, { poolOrder: "asc" }],
    select: {
      providerId: true,
      allocationRole: true,
      poolOrder: true,
    },
  });

  const candidateIds = rules.map((r) => r.providerId);
  if (candidateIds.length === 0) {
    const reason = `No providers configured for ${service.name}.`;
    await tx.lead.update({
      where: { id: leadId },
      data: {
        allocationStatus: AllocationStatus.PENDING_ALLOCATION,
        pendingReason: reason,
      },
    });
    await recordSystemEvent(tx, "LEAD_PENDING", `Lead pending for ${service.name}: ${reason}`);
    return {
      leadId,
      allocationStatus: AllocationStatus.PENDING_ALLOCATION,
      pendingReason: reason,
      assignedProviders: [],
      notificationIds: [],
    };
  }

  // Canonical ascending lock order prevents deadlocks across concurrent Service 1/2/3 requests.
  const lockedProviders = await tx.$queryRaw<Array<ProviderCandidate & { quotaResetAt: Date }>>`
    SELECT id, code, name, email, quota_reset_at AS "quotaResetAt", display_order AS "displayOrder",
           monthly_quota AS "monthlyQuota", used_quota AS "usedQuota",
           is_active AS "isActive", subscription_status::text AS "subscriptionStatus"
    FROM providers
    WHERE id IN (${Prisma.join(candidateIds)})
    ORDER BY code ASC
    FOR NO KEY UPDATE
  `;

  const month = startOfMonth();
  const expired = lockedProviders.filter((p) => p.quotaResetAt < month);
  if (expired.length) {
    await tx.provider.updateMany({
      where: { id: { in: expired.map((p) => p.id) } },
      data: { usedQuota: 0, quotaResetAt: month },
    });
    for (const p of expired) p.usedQuota = 0;
  }

  const providerMap = new Map(lockedProviders.map((p) => [p.id, p]));
  const mandatoryProviders: ProviderCandidate[] = [];
  const poolProviders: ProviderCandidate[] = [];

  for (const rule of rules) {
    const provider = providerMap.get(rule.providerId);
    if (!provider) continue;
    if (rule.allocationRole === AllocationRole.MANDATORY) {
      mandatoryProviders.push(provider);
    } else {
      poolProviders.push(provider);
    }
  }

  mandatoryProviders.sort((a, b) => a.displayOrder - b.displayOrder);

  const selection = selectProvidersForLead({
    requiredProviders: service.requiredProviders,
    rotationCursor: service.rotationCursor,
    mandatoryProviders,
    poolProviders,
  });

  if (!selection.ok) {
    await tx.lead.update({
      where: { id: leadId },
      data: {
        allocationStatus: AllocationStatus.PENDING_ALLOCATION,
        pendingReason: selection.reason,
      },
    });
    await recordSystemEvent(tx, "LEAD_PENDING", `${service.name} pending: ${selection.reason}`);
    return {
      leadId,
      allocationStatus: AllocationStatus.PENDING_ALLOCATION,
      pendingReason: selection.reason,
      assignedProviders: [],
      notificationIds: [],
    };
  }

  const now = new Date();
  const selected = selection.selected;
  const updated = await tx.provider.updateMany({
    where: {
      id: { in: selected.map(({ provider }) => provider.id) },
      isActive: true,
      subscriptionStatus: "ACTIVE",
      usedQuota: { lt: tx.provider.fields.monthlyQuota },
    },
    data: { usedQuota: { increment: 1 } },
  });
  if (updated.count !== 3) throw new Error("Expected exactly three eligible providers");

  const assignments = await tx.leadAssignment.createManyAndReturn({
    data: selected.map(({ provider, role }) => ({
      leadId,
      serviceId,
      providerId: provider.id,
      role,
      assignedAt: now,
    })),
    select: { id: true, providerId: true },
  });
  // PostgreSQL need not return bulk inserts in input order.
  const logs = await tx.notificationLog.createManyAndReturn({
    data: assignments.map(({ id, providerId }) => ({
      leadId,
      providerId,
      assignmentId: id,
      recipient: providerMap.get(providerId)!.email,
      status: NotificationStatus.PENDING,
    })),
    select: { id: true },
  });
  const notificationIds = logs.map((log) => log.id);

  await tx.service.update({
    where: { id: serviceId },
    data: { rotationCursor: selection.nextCursor },
  });

  await tx.lead.update({
    where: { id: leadId },
    data: {
      allocationStatus: AllocationStatus.ALLOCATED,
      pendingReason: null,
      allocatedAt: now,
    },
  });

  const assignedNames = selection.selected.map((s) => s.provider.name).join(", ");
  await recordSystemEvent(tx, "LEAD_ALLOCATED", `${service.name} lead allocated to ${assignedNames}`);

  return {
    leadId,
    allocationStatus: AllocationStatus.ALLOCATED,
    pendingReason: null,
    assignedProviders: selection.selected.map((s) => ({
      id: s.provider.id,
      code: s.provider.code,
      name: s.provider.name,
      role: s.role,
    })),
    notificationIds,
  };
}

export interface CreateEnquiryResult {
  lead: {
    id: string;
    customerName: string;
    mobileNumber: string;
    city: string;
    serviceCode: string;
    serviceName: string;
    description: string;
    allocationStatus: AllocationStatus;
    pendingReason: string | null;
    createdAt: Date;
  };
  assignedProviders: Array<{ id: string; code: string; name: string; role: AllocationRole }>;
  notifications: NotificationDispatchResult[];
}

/**
 * Creates a customer enquiry, enforces DB-level uniqueness on (mobileNumber, serviceId),
 * atomically allocates it to 3 providers (or marks PENDING_ALLOCATION), and dispatches
 * notifications outside the transaction so notification failures never lose leads.
 */
export async function createAndDistributeLead(
  input: ValidatedEnquiryInput,
  options?: { forceNotificationFailure?: boolean },
): Promise<CreateEnquiryResult> {
  const service = await prisma.service.findUnique({
    where: { code: input.serviceType },
    select: { id: true, code: true, name: true },
  });

  if (!service) {
    throw new ServiceNotFoundError(input.serviceType);
  }

  let txOutcome: AllocationTxOutcome;
  let createdLeadRecord: {
    id: string;
    customerName: string;
    mobileNumber: string;
    city: string;
    description: string;
    createdAt: Date;
  };

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const lead = await tx.lead.create({
          data: {
            customerName: input.customerName,
            mobileNumber: input.mobileNumber,
            city: input.city,
            serviceId: service.id,
            description: input.description,
            allocationStatus: AllocationStatus.PENDING_ALLOCATION,
          },
          select: {
            id: true,
            customerName: true,
            mobileNumber: true,
            city: true,
            description: true,
            createdAt: true,
          },
        });

        const outcome = await allocateLeadInTx(tx, lead.id, service.id);

        return { lead, outcome };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 20000,
        timeout: 30000,
      },
    );

    createdLeadRecord = result.lead;
    txOutcome = result.outcome;
  } catch (err) {
    if (isPrismaUniqueConstraintError(err, "mobile_number")) {
      throw new DuplicateLeadError();
    }
    throw err;
  }

  const notifications = await dispatchAfterCommit(
    txOutcome.notificationIds,
    options?.forceNotificationFailure,
  );

  return {
    lead: {
      id: createdLeadRecord.id,
      customerName: createdLeadRecord.customerName,
      mobileNumber: createdLeadRecord.mobileNumber,
      city: createdLeadRecord.city,
      serviceCode: service.code,
      serviceName: service.name,
      description: createdLeadRecord.description,
      allocationStatus: txOutcome.allocationStatus,
      pendingReason: txOutcome.pendingReason,
      createdAt: createdLeadRecord.createdAt,
    },
    assignedProviders: txOutcome.assignedProviders,
    notifications,
  };
}

export interface RetryAllocationsSummary {
  attempted: number;
  allocated: number;
  stillPending: number;
  results: Array<{
    leadId: string;
    customerName: string;
    status: AllocationStatus;
    pendingReason: string | null;
    assignedProviders: string[];
  }>;
}

/**
 * Retries all PENDING_ALLOCATION leads (or a specific leadId) inside row-locked
 * transactions so concurrent retries never double-allocate the same lead.
 */
export async function retryPendingAllocations(leadId?: string): Promise<RetryAllocationsSummary> {
  const pendingLeads = await prisma.lead.findMany({
    where: leadId
      ? { id: leadId, allocationStatus: AllocationStatus.PENDING_ALLOCATION }
      : { allocationStatus: AllocationStatus.PENDING_ALLOCATION },
    orderBy: { createdAt: "asc" },
    select: { id: true, customerName: true },
  });

  const results: RetryAllocationsSummary["results"] = [];
  const allNotificationIds: string[] = [];

  for (const candidate of pendingLeads) {
    const outcome = await prisma.$transaction(async (tx) => {
      const lockedLead = await tx.$queryRaw<
        Array<{ id: string; allocationStatus: string; serviceId: string }>
      >`
        SELECT id, allocation_status::text AS "allocationStatus", service_id AS "serviceId"
        FROM leads
        WHERE id = ${candidate.id}
        FOR UPDATE
      `;

      const row = lockedLead[0];
      if (!row || row.allocationStatus !== AllocationStatus.PENDING_ALLOCATION) {
        return null;
      }

      return allocateLeadInTx(tx, row.id, row.serviceId);
    });

    if (!outcome) continue;

    allNotificationIds.push(...outcome.notificationIds);
    results.push({
      leadId: outcome.leadId,
      customerName: candidate.customerName,
      status: outcome.allocationStatus,
      pendingReason: outcome.pendingReason,
      assignedProviders: outcome.assignedProviders.map((p) => p.name),
    });
  }

  if (allNotificationIds.length > 0) {
    await dispatchAfterCommit(allNotificationIds);
  }

  const allocated = results.filter((r) => r.status === AllocationStatus.ALLOCATED).length;
  return {
    attempted: results.length,
    allocated,
    stillPending: results.length - allocated,
    results,
  };
}

async function dispatchAfterCommit(ids: string[], forceFail?: boolean) {
  try {
    return await dispatchNotificationsByIds(ids, { forceFail });
  } catch (error) {
    // The lead is committed. A dispatcher outage leaves recoverable outbox rows.
    console.error("Notification dispatch interrupted", error);
    return [];
  }
}
