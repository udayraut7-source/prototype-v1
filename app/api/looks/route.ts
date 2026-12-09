// Saved looks: every setting of a shoot the brand liked, with its own fixed seed.
import { NextRequest } from "next/server";
import crypto from "crypto";
import { requireUser } from "@/lib/auth";
import { store } from "@/lib/store";
import { parseLook, seedFor } from "@/lib/brandKit";
import { ok, fail, unauthorized } from "@/lib/http";

const MAX_LOOKS = 50;

export async function GET() {
  const me = await requireUser();
  if (!me) return unauthorized();
  return ok({ looks: await store.listLooks(me.user.id) });
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return unauthorized();
  const parsed = parseLook(await req.json().catch(() => null));
  if (typeof parsed === "string") return fail(parsed);
  if ((await store.listLooks(me.user.id)).length >= MAX_LOOKS) return fail("too_many_looks");
  let ref = parsed.refJobId;
  if (ref) { const j = await store.getJob(ref); if (!j || j.user_id !== me.user.id || j.status !== "done") ref = null; }
  const id = crypto.randomUUID();
  const look = await store.createLook({ id, user_id: me.user.id, name: parsed.name, settings: parsed.settings, seed: seedFor(me.user.id, "look", id), ref_job_id: ref });
  return ok({ look }, 201);
}
