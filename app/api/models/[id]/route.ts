import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { store } from "@/lib/store";
import { modelView } from "@/lib/modelBuilder";
import { ok, fail, unauthorized } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };
async function mine(ctx: Ctx) {
  const me = await requireUser();
  if (!me) return { error: unauthorized() };
  const m = await store.getModel((await ctx.params).id);
  if (!m || m.user_id !== me.user.id) return { error: fail("not_found", 404) };
  return { me, m };
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const r = await mine(ctx);
  if ("error" in r) return r.error;
  const p = await store.getProfile(r.me.user.id);
  return ok({ model: await modelView(r.m), credits: p?.credits ?? 0 });
}

/** Pick one of the casting options and/or rename. */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const r = await mine(ctx);
  if ("error" in r) return r.error;
  const b = await req.json().catch(() => ({}));
  const patch: { chosen?: number; name?: string } = {};
  if (b.chosen != null) {
    const n = Number(b.chosen);
    if (r.m.status !== "ready" || !Number.isInteger(n) || n < 0 || n >= r.m.options.length) return fail("bad_choice");
    patch.chosen = n;
  }
  if (typeof b.name === "string" && b.name.trim()) patch.name = b.name.trim().replace(/[<>]/g, "").slice(0, 40);
  await store.updateModel(r.m.id, patch);
  return ok({ model: await modelView({ ...r.m, ...patch }) });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const r = await mine(ctx);
  if ("error" in r) return r.error;
  await store.deleteModel(r.m.id);
  return ok({ ok: true });
}
