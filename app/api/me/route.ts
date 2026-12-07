import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { store } from "@/lib/store";
import { config, localMode, paymentsLive } from "@/lib/config";
import { ok, unauthorized } from "@/lib/http";

const flags = () => ({
  localMode,
  paymentsLive,
  provider: config.provider,
  razorpayKeyId: paymentsLive ? config.razorpay.keyId : null, // public key, safe to share
});

export async function GET() {
  const me = await requireUser();
  if (!me) return ok({ user: null, ...flags() });
  const p = me.profile;
  return ok({ user: { id: p.id, name: p.name, email: p.email, phone: p.phone, role: p.role }, credits: p.credits, ...flags() });
}

const ROLES = ["Jewellery brand", "Retail showroom", "Manufacturer", "Photographer", "Content creator", "Other"];
export async function PATCH(req: NextRequest) {
  const me = await requireUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => ({}));
  const patch: { name?: string; role?: string } = {};
  if (typeof b.name === "string" && b.name.trim()) patch.name = b.name.trim().slice(0, 80);
  if (typeof b.role === "string" && ROLES.includes(b.role)) patch.role = b.role;
  await store.updateProfile(me.user.id, patch);
  return ok({ ok: true });
}
