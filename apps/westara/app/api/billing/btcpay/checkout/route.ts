import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getBtcpayCheckoutPaymentView } from "@/lib/billing/btcpay-invoices";

export async function GET(request: Request) {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const url = new URL(request.url);
  const invoiceId = url.searchParams.get("invoiceId")?.trim() ?? "";
  if (!invoiceId) {
    return NextResponse.json(
      { error: "invoiceId is required." },
      { status: 400 },
    );
  }

  try {
    const checkout = await getBtcpayCheckoutPaymentView({ userId, invoiceId });
    if (!checkout) {
      return NextResponse.json(
        { error: "Invoice not found." },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, checkout });
  } catch {
    return NextResponse.json(
      { error: "Could not load Bitcoin checkout." },
      { status: 500 },
    );
  }
}
