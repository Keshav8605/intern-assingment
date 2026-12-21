import { currentUsage } from "@/lib/quota";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isTestToolsAuthorized } from "@/lib/test-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isTestToolsAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [providers, services, pendingAllocations, failedNotifications, recentPayments, paymentEvents] =
      await Promise.all([
        prisma.provider.findMany({
          orderBy: { displayOrder: "asc" },
          include: {
            _count: { select: { assignments: true } },
            providerServices: {
              include: { service: { select: { code: true, name: true } } },
              orderBy: { service: { code: "asc" } },
            },
          },
        }),
        prisma.service.findMany({
          orderBy: { code: "asc" },
          select: { id: true, code: true, name: true, rotationCursor: true },
        }),
        prisma.lead.findMany({
          where: { allocationStatus: "PENDING_ALLOCATION" },
          orderBy: { createdAt: "desc" },
          include: { service: { select: { code: true, name: true } } },
          take: 50,
        }),
        prisma.notificationLog.findMany({
          where: { status: { in: ["FAILED", "PENDING"] } },
          orderBy: { createdAt: "desc" },
          include: {
            provider: { select: { name: true, code: true } },
            lead: {
              select: { customerName: true, mobileNumber: true, service: { select: { name: true } } },
            },
          },
          take: 50,
        }),
        prisma.payment.findMany({
          orderBy: { createdAt: "desc" },
          include: { provider: { select: { code: true, name: true } } },
          take: 25,
        }),
        prisma.paymentEvent.findMany({
          orderBy: { createdAt: "desc" },
          include: {
            provider: { select: { code: true, name: true } },
            payment: { select: { orderId: true, status: true } },
          },
          take: 30,
        }),
      ]);

    return NextResponse.json({
      providers: providers.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        email: p.email,
        displayOrder: p.displayOrder,
        isActive: p.isActive,
        subscriptionStatus: p.subscriptionStatus,
        monthlyQuota: p.monthlyQuota,
        usedQuota: currentUsage(p),
        remainingQuota: Math.max(0, p.monthlyQuota - currentUsage(p)),
        totalLeadsReceived: p._count.assignments,
        services: p.providerServices.map((ps) => ({
          code: ps.service.code,
          name: ps.service.name,
          role: ps.allocationRole,
        })),
      })),
      services,
      pendingAllocations: pendingAllocations.map((lead) => ({
        id: lead.id,
        customerName: lead.customerName,
        mobileNumber: lead.mobileNumber,
        city: lead.city,
        serviceCode: lead.service.code,
        serviceName: lead.service.name,
        pendingReason: lead.pendingReason,
        createdAt: lead.createdAt,
      })),
      failedNotifications: failedNotifications.map((n) => ({
        id: n.id,
        leadId: n.leadId,
        providerName: n.provider.name,
        customerName: n.lead.customerName,
        serviceName: n.lead.service.name,
        recipient: n.recipient,
        status: n.status,
        attempts: n.attempts,
        lastError: n.lastError,
        lastAttemptAt: n.lastAttemptAt,
      })),
      recentPayments: recentPayments.map((pay) => ({
        id: pay.id,
        orderId: pay.orderId,
        providerCode: pay.provider.code,
        providerName: pay.provider.name,
        amountInr: pay.amountInr,
        status: pay.status,
        quotaResetCount: pay.quotaResetCount,
        failureReason: pay.failureReason,
        paidAt: pay.paidAt,
        createdAt: pay.createdAt,
      })),
      paymentEvents: paymentEvents.map((ev) => ({
        id: ev.id,
        eventId: ev.eventId,
        eventType: ev.eventType,
        outcome: ev.outcome,
        signatureValid: ev.signatureValid,
        orderId: ev.payment?.orderId ?? null,
        providerName: ev.provider?.name ?? null,
        message: ev.message,
        createdAt: ev.createdAt,
      })),
    });
  } catch (err) {
    console.error("GET /api/test-tools/overview error:", err);
    return NextResponse.json({ error: "Failed to load test tools overview" }, { status: 500 });
  }
}
