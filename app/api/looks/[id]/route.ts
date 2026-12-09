import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { store } from "@/lib/store";
import { ok, fail, unauthorized } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const me = await requireUser();
  if (!me) return unauthorized();
  const l = await store.getLook((await ctx.params).id);
  if (!l || l.user_id !== me.user.id) return fail("not_found", 404);
  await store.deleteLook(l.id);
  return ok({ deleted: true });
}
