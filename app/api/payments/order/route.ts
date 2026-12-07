import { NextRequest } from "next/server";
import crypto from "crypto";
import { requireUser } from "@/lib/auth";
import { store } from "@/lib/store";
import { packPrice } from "@/lib/pricing";
import { config, localMode, paymentsLive } from "@/lib/config";
import { createOrder } from "@/lib/razorpay";
import { ok, fail, unauthorized } from "@/lib/http";

// Step 1 of buying credits: the server prices the pack and creates a Razorpay order.
export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => ({}));
  let price;
  try { price = packPrice(String(b.pack || ""), b.credits); } catch (e) { return fail(e instanceof Error ? e.message : "bad_pack"); }

  if (!paymentsLive) {
    // Without Razorpay keys, only local mode may simulate a purchase (for testing the flow).
    if (!localMode) return fail("payments_not_configured", 503);
    const orderId = "local_" + crypto.randomUUID();
    await store.createPayment({ user_id: me.user.id, pack: b.pack, credits: price.credits, amount_paise: price.totalPaise, gst_paise: price.gstPaise, razorpay_order_id: orderId });
    return ok({ simulated: true, orderId, amount: price.totalPaise, credits: price.credits });
  }

  const order = await createOrder(price.totalPaise, `pv1_${Date.now()}`, { user: me.user.id, pack: String(b.pack), credits: String(price.credits) });
  await store.createPayment({ user_id: me.user.id, pack: b.pack, credits: price.credits, amount_paise: price.totalPaise, gst_paise: price.gstPaise, razorpay_order_id: order.id });
  return ok({
    keyId: config.razorpay.keyId,
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    credits: price.credits,
    prefill: { email: me.user.email || undefined, contact: me.user.phone || undefined, name: me.profile.name || undefined },
  });
}
