import { isTestToolsAuthorized } from "@/lib/test-auth";
import { NextRequest, NextResponse } from "next/server";
import { createAndDistributeLead, DuplicateLeadError, ServiceNotFoundError } from "@/lib/distribution";
import { prisma } from "@/lib/prisma";
import { enquiryInputSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const parsed = enquiryInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  try {
    const result = await createAndDistributeLead(parsed.data);
    return NextResponse.json(
      {
        ...result,
        notifications: result.notifications.map(({ providerName, status }) => ({
          providerName,
          status,
        })),
      },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof DuplicateLeadError) {
      return NextResponse.json(
        {
          error: err.message,
          code: "DUPLICATE_ENQUIRY",
        },
        { status: 409 },
      );
    }
    if (err instanceof ServiceNotFoundError) {
      return NextResponse.json(
        {
          error: err.message,
          code: "SERVICE_NOT_FOUND",
        },
        { status: 404 },
      );
    }

    console.error("POST /api/enquiries error:", err);
    return NextResponse.json({ error: "Failed to process customer enquiry" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  if (!isTestToolsAuthorized(request))
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limitParam = Number(request.nextUrl.searchParams.get("limit") || "25");
  const limit = Number.isInteger(limitParam) ? Math.min(Math.max(limitParam, 1), 100) : 25;

  try {
    const leads = await prisma.lead.findMany({
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        service: { select: { code: true, name: true } },
        assignments: {
          include: {
            provider: { select: { id: true, code: true, name: true } },
            notification: { select: { status: true, attempts: true, lastError: true } },
          },
        },
      },
    });

    return NextResponse.json({ leads });
  } catch (err) {
    console.error("GET /api/enquiries error:", err);
    return NextResponse.json({ error: "Failed to load enquiries" }, { status: 500 });
  }
}
