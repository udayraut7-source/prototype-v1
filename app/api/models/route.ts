import { after } from "next/server";
import { NextRequest } from "next/server";
import crypto from "crypto";
import { requireUser } from "@/lib/auth";
import { store } from "@/lib/store";
import { MODEL_BUILD_COST } from "@/lib/pricing";
import { parseAnySpec, runModelBuild, modelView } from "@/lib/modelBuilder";
import { ok, fail, unauthorized, parseDataUrl } from "@/lib/http";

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
  const body = await req.json().catch(() => null);
  const parsed = parseAnySpec(body);
  if (typeof parsed === "string") return fail(parsed);
  const { kind, spec } = parsed;
  if ((await store.listModels(me.user.id)).length >= MAX_MODELS) return fail("too_many_models");

  // A design from a sketch, nature photo or doodle needs that image.
  let input: { mime: string; data: Buffer } | null = null;
  if (kind === "design" && (spec as { source: string }).source !== "prompt") {
    try { input = parseDataUrl(body?.image); } catch { return fail("image_too_large"); }
    if (!input) return fail("missing_design_image");
  }
  const id = crypto.randomUUID();
  try {
    await store.spendCredits(me.user.id, MODEL_BUILD_COST, kind + "_build", id);
  } catch (e) {
    if (e instanceof Error && e.message === "insufficient_credits") return fail("insufficient_credits", 402);
    throw e;
  }
  try {
    if (input) {
      const key = `${me.user.id}/designs/${id}/input.${input.mime === "image/png" ? "png" : "jpg"}`;
      await store.putFile("inputs", key, input.data, input.mime);
      (spec as { inputKey?: string }).inputKey = key;
    }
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
