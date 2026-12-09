// The brand kit: one per account. Every shoot reads it, so the brand's photos stay consistent.
import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { store } from "@/lib/store";
import { parseKit, DEFAULT_KIT, Kit } from "@/lib/brandKit";
import { ok, fail, unauthorized } from "@/lib/http";

export async function GET() {
  const me = await requireUser();
  if (!me) return unauthorized();
  const kit = ((await store.getKit(me.user.id)) as Kit | null) ?? DEFAULT_KIT;
  return ok({ kit });
}

export async function PUT(req: NextRequest) {
  const me = await requireUser();
  if (!me) return unauthorized();
  const body = await req.json().catch(() => null);
  if (!body) return fail("bad_json");
  const prev = (await store.getKit(me.user.id)) as Kit | null;
  const kit = parseKit(body.kit ?? body, prev);
  // A pinned photo must be one of this brand's own finished photos.
  if (kit.refJobId) {
    const j = await store.getJob(kit.refJobId);
    if (!j || j.user_id !== me.user.id || j.status !== "done") kit.refJobId = null;
  }
  await store.saveKit(me.user.id, kit);
  return ok({ kit });
}
