import { NextRequest, after } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import { requireUser } from "@/lib/auth";
import { store } from "@/lib/store";
import { jobCost } from "@/lib/pricing";
import { buildPrompt, GenOptions } from "@/lib/prompt";
import { runJob, jobView } from "@/lib/jobs";
import { config } from "@/lib/config";
import { ok, fail, unauthorized, parseDataUrl } from "@/lib/http";

export const maxDuration = 300; // seconds; the image model can take a while
const RATIOS = ["3:4", "4:5", "1:1", "9:16", "16:9"];

/** An input image is either an upload (data: URL) or one of our library images (img/name.jpg). */
async function loadImage(v: unknown): Promise<{ mime: string; data: Buffer } | null> {
  if (typeof v === "string" && /^img\/[a-z0-9_]+\.jpg$/i.test(v)) {
    const f = path.join(process.cwd(), "public", v);
    return { mime: "image/jpeg", data: await fs.readFile(f) };
  }
  return parseDataUrl(v);
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return unauthorized();
  const body = await req.json().catch(() => null);
  if (!body) return fail("bad_json");

  const mode = body.mode;
  if (!["model", "product", "cad"].includes(mode)) return fail("bad_mode");
  const res = String(body.res || "2K"), effort = String(body.effort || "Low"), ratio = String(body.ratio || "3:4");
  if (!RATIOS.includes(ratio)) return fail("bad_ratio");
  let cost: number;
  try { cost = jobCost(res, effort); } catch { return fail("bad_resolution"); }

  // Inputs, in the order the prompt refers to them: jewellery, model or set photo, style reference.
  let piece, second, ref;
  try {
    piece = await loadImage(body.images?.piece);
    second = await loadImage(body.images?.second);
    ref = await loadImage(body.images?.ref);
  } catch (e) {
    return fail(e instanceof Error && e.message === "image_too_large" ? "image_too_large" : "bad_image");
  }
  if (!piece) return fail("missing_jewellery_photo");

  const o = (body.options || {}) as GenOptions;
  const opts: GenOptions = {
    mode, category: o.category, modelName: o.modelName, modelTag: o.modelTag, ownMode: o.ownMode,
    setName: o.setName, scene: o.scene ? { name: String(o.scene.name || ""), d: String(o.scene.d || "") } : null,
    light: o.light, grade: o.grade, frame: o.frame, ratio, res,
    brand: typeof o.brand === "string" && /^#[0-9A-F]{6}$/i.test(o.brand) ? o.brand.toUpperCase() : null,
    brandUse: o.brandUse, brief: typeof o.brief === "string" ? o.brief.slice(0, 500) : "",
    refUse: o.refUse, cadOut: o.cadOut, metal: o.metal, stone: o.stone, finish: o.finish,
    hasRef: !!ref, hasModelPhoto: !!second && (mode === "model" || (mode === "cad" && o.cadOut === "model")),
    hasSetPhoto: !!second && !(mode === "model" || (mode === "cad" && o.cadOut === "model")),
  };
  // Small snapshot of the app's own state, so the gallery can reopen this photoshoot later.
  const ui = body.ui && JSON.stringify(body.ui).length < 6000 && !JSON.stringify(body.ui).includes("data:") ? body.ui : {};
  const prompt = buildPrompt(opts);

  const id = crypto.randomUUID();
  try {
    await store.spendCredits(me.user.id, cost, "generate", id);
  } catch (e) {
    if (e instanceof Error && e.message === "insufficient_credits") return fail("insufficient_credits", 402);
    throw e;
  }

  try {
    const inputs: string[] = [];
    for (const [n, img] of [["piece", piece], ["second", second], ["ref", ref]] as const) {
      if (!img) continue;
      const ext = img.mime === "image/png" ? "png" : img.mime === "image/webp" ? "webp" : "jpg";
      const key = `${me.user.id}/${id}/${n}.${ext}`;
      await store.putFile("inputs", key, img.data, img.mime);
      inputs.push(key);
    }
    const job = await store.createJob({
      id, user_id: me.user.id, mode, options: { ...opts, ui }, cost,
      provider: config.provider, prompt, inputs,
    });
    after(() => runJob(id));
    const profile = await store.getProfile(me.user.id);
    return ok({ job: await jobView(job), credits: profile?.credits ?? 0 }, 202);
  } catch (e) {
    await store.addCredits(me.user.id, cost, "refund", id);
    console.error("generate setup failed", e);
    return fail("could_not_start", 500);
  }
}
