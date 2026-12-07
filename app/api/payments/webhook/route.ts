import { NextRequest } from "next/server";
import { store } from "@/lib/store";
import { verifyWebhook } from "@/lib/razorpay";
import { ok, fail } from "@/lib/http";

// Backup path: Razorpay tells us directly when a payment is captured,
// so credits are added even if the jeweller closes the app mid-payment.
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyWebhook(raw, req.headers.get("x-razorpay-signature") || "")) return fail("bad_signature", 401);
  const ev = JSON.parse(raw);
  if (ev.event === "payment.captured" || ev.event === "order.paid") {
    const p = ev.payload?.payment?.entity;
    if (p?.order_id) await store.completePayment(p.order_id, p.id);
  }
  return ok({ received: true });
}
