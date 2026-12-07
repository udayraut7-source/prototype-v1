import { after } from "next/server";
import { NextRequest } from "next/server";
import crypto from "crypto";
import { requireUser } from "@/lib/auth";
import { store } from "@/lib/store";
import { MODEL_BUILD_COST } from "@/lib/pricing";
import { parseAnySpec, runModelBuild, modelView } from "@/lib/modelBuilder";
import { ok, fail, unauthorized } from "@/lib/http";

export const maxDuration = 300;
const MAX_MODELS = 30;

export async function GET() {
  const me = await requireUser();
  if (!me) return unauthorized();
  const list = await store.listModels(me.user.id);
  return ok({ models: await Promise.all(list.map(modelView)) });
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return unauthorized();
  const parsed = parseAnySpec(await req.json().catch(() => null));
  if (typeof parsed === "string") return fail(parsed);
  const { kind, spec } = parsed;
  if ((await store.listModels(me.user.id)).length >= MAX_MODELS) return fail("too_many_models");

  const id = crypto.randomUUID();
  try {
    await store.spendCredits(me.user.id, MODEL_BUILD_COST, kind === "set" ? "set_build" : "model_build", id);
  } catch (e) {
    if (e instanceof Error && e.message === "insufficient_credits") return fail("insufficient_credits", 402);
    throw e;
  }
  try {
    const m = await store.createModel({ id, user_id: me.user.id, kind, name: spec.name, spec });
    after(() => runModelBuild(id, MODEL_BUILD_COST).catch(async (e) => {
      console.error("model build crashed", id, e);
      await store.updateModel(id, { status: "failed", error: "crashed" });
      await store.addCredits(me.user.id, MODEL_BUILD_COST, "refund", id);
    }));
    const p = await store.getProfile(me.user.id);
    return ok({ model: await modelView(m), credits: p?.credits ?? 0 }, 202);
  } catch (e) {
    await store.addCredits(me.user.id, MODEL_BUILD_COST, "refund", id);
    console.error("model setup failed", e);
    return fail("could_not_start", 500);
  }
}
