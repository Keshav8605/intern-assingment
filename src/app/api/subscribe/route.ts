import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { PaymentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { recordSystemEvent } from "@/lib/events";
import { subscribeInputSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const parsed = subscribeInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  const { providerId, amountInr } = parsed.data;

  try {
    const provider = await prisma.provider.findFirst({
      where: {
        OR: [{ id: providerId }, { code: providerId.toUpperCase() }],
      },
      select: { id: true, code: true, name: true },
    });

    if (!provider) {
      return NextResponse.json({ error: "Provider not found" }, { status: 404 });
    }

    const orderId = `ord_${crypto.randomBytes(8).toString("hex")}`;

    const payment = await prisma.$transaction(async (tx) => {
      const created = await tx.payment.create({
        data: {
          providerId: provider.id,
          orderId,
          amountInr,
          currency: "INR",
          status: PaymentStatus.PENDING,
        },
      });

      await recordSystemEvent(
        tx,
        "PAYMENT_UPDATED",
        `Pending subscription payment ${orderId} initiated for ${provider.name}`,
      );

      return created;
    });

    return NextResponse.json(
      {
        paymentId: payment.id,
        orderId: payment.orderId,
        providerId: provider.id,
        providerCode: provider.code,
        providerName: provider.name,
        amountInr: payment.amountInr,
        currency: payment.currency,
        status: payment.status,
        message:
          "Pending payment record created. Subscription remains unactivated until verified payment webhook confirmation.",
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("POST /api/subscribe error:", err);
    return NextResponse.json({ error: "Failed to initiate subscription payment" }, { status: 500 });
  }
}
