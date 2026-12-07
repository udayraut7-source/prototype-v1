// Razorpay Orders API and signature checks (no SDK needed).
import crypto from "crypto";
import { config } from "./config";

export async function createOrder(amountPaise: number, receipt: string, notes: Record<string, string>) {
  const auth = Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString("base64");
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Basic ${auth}` },
    body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt, notes }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.id) throw new Error(`razorpay_${res.status}: ${j?.error?.description || "order failed"}`);
  return j as { id: string; amount: number; currency: string };
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** Checkout success handler signature: HMAC_SHA256(order_id|payment_id, key_secret). */
export function verifyCheckout(orderId: string, paymentId: string, signature: string) {
  const exp = crypto.createHmac("sha256", config.razorpay.keySecret).update(`${orderId}|${paymentId}`).digest("hex");
  return safeEqual(exp, signature || "");
}

/** Webhook signature: HMAC_SHA256(raw body, webhook secret). */
export function verifyWebhook(raw: string, signature: string) {
  if (!config.razorpay.webhookSecret) return false;
  const exp = crypto.createHmac("sha256", config.razorpay.webhookSecret).update(raw).digest("hex");
  return safeEqual(exp, signature || "");
}
