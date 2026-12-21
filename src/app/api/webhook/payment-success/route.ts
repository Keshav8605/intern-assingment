import { NextRequest, NextResponse } from "next/server";
import { processPaymentWebhook } from "@/lib/webhook";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ error: "Unable to read webhook request body" }, { status: 400 });
  }

  const signatureHeader = request.headers.get("x-webhook-signature");
  const result = await processPaymentWebhook({ rawBody, signatureHeader });
  return NextResponse.json(result.body, { status: result.statusCode });
}
