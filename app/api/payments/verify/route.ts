import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { store } from "@/lib/store";
import { localMode, paymentsLive } from "@/lib/config";
import { verifyCheckout } from "@/lib/razorpay";
import { ok, fail, unauthorized } from "@/lib/http";

// Step 2: after Checkout succeeds, the browser sends the signed result. Credits are added once.
export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => ({}));
  const orderId = String(b.razorpay_order_id || ""), paymentId = String(b.razorpay_payment_id || "");
  const pay = await store.getPaymentByOrder(orderId);
  if (!pay || pay.user_id !== me.user.id) return fail("unknown_order", 404);

  if (orderId.startsWith("local_")) {
    if (!localMode || paymentsLive) return fail("bad_order");
  } else if (!verifyCheckout(orderId, paymentId, String(b.razorpay_signature || ""))) {
    return fail("bad_signature", 400);
  }
  const bal = await store.completePayment(orderId, paymentId || "local");
  const profile = await store.getProfile(me.user.id);
  return ok({ credits: profile?.credits ?? bal, added: bal === null ? 0 : pay.credits });
}
