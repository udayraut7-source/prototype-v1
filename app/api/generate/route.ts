import { NextRequest, after } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import { requireUser } from "@/lib/auth";
import { store } from "@/lib/store";
import { jobCost } from "@/lib/pricing";
import { libSet, libSetLook } from "@/lib/sets";
import { applyKit, seedFor, Kit } from "@/lib/brandKit";
import { buildPrompt, palette, pieceList, POSES, GenOptions } from "@/lib/prompt";
import { runJob, jobView } from "@/lib/jobs";
import { config } from "@/lib/config";
import { ok, fail, unauthorized, parseDataUrl } from "@/lib/http";
import { modelLook, setLook, type ModelSpec, type SetSpec } from "@/lib/modelBuilder";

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
  const res = String(body.res || "2K"), effort = String(body.effort || "Low");
  let ratio = String(body.ratio || "3:4");
  if (!RATIOS.includes(ratio)) return fail("bad_ratio");
  const enh = !!body.options?.enh && mode !== "cad";
  let cost: number;
  try { cost = jobCost(res, effort, enh); } catch { return fail("bad_resolution"); }

  // Inputs, in the order the prompt refers to them: jewellery, model or set photo, style reference.
  let piece, second, ref;
  const extra: { mime: string; data: Buffer }[] = [];
  try {
    piece = await loadImage(body.images?.piece);
    // Mix and match: up to 3 more pieces worn on the same model, right after the first piece.
    if (mode === "model" && Array.isArray(body.images?.extra)) for (const x of body.images.extra.slice(0, 3)) { const im = await loadImage(x); if (im) extra.push(im); }
    second = await loadImage(body.images?.second);
    ref = await loadImage(body.images?.ref);
  } catch (e) {
    return fail(e instanceof Error && e.message === "image_too_large" ? "image_too_large" : "bad_image");
  }

  // A brand model made in the model builder: use the casting portrait the brand picked.
  let brandModel: { name: string; look: string } | null = null;
  let brandSet: { name: string; look: string } | null = null;
  // Brand kit and saved look: what keeps this brand's photos the same from shoot to shoot.
  const kit = (await store.getKit(me.user.id)) as Kit | null;
  const look = typeof body.lookId === "string" ? await store.getLook(body.lookId) : null;
  if (look && look.user_id !== me.user.id) return fail("look_not_found", 404);
  const onModelShot = mode === "model" || (mode === "cad" && body.options?.cadOut === "model");
  if (kit?.locks?.includes("modelId") && kit.modelId && onModelShot && body.options?.ownMode !== "keep") body.modelId = kit.modelId;

  if (typeof body.modelId === "string" && body.modelId) {
    const m = await store.getModel(body.modelId);
    if (!m || m.user_id !== me.user.id) return fail("model_not_found", 404);
    if (m.status !== "ready" || m.chosen == null || !m.options[m.chosen]) return fail("model_not_ready");
    const key = m.options[m.chosen];
    const img = { mime: key.endsWith(".png") ? "image/png" : key.endsWith(".webp") ? "image/webp" : "image/jpeg", data: await store.getFile("outputs", key) };
    // A saved design is the "CAD" for a CAD shoot; a brand model or set is the second photo.
    if (m.kind === "design") { if (mode !== "cad") return fail("design_needs_cad_mode"); piece = img; }
    else second = img;
    if (m.kind === "design") { /* nothing else to add */ }
    else if ((m.kind || "model") === "set") brandSet = { name: m.name, look: setLook(m.spec as SetSpec) };
    else brandModel = { name: m.name, look: modelLook(m.spec as ModelSpec) };
  }

  if (!piece) return fail("missing_jewellery_photo");

  const o = (body.options || {}) as GenOptions & { setId?: string };
  if (kit?.locks?.includes("setId") && kit.setId && !body.modelId) o.setId = kit.setId;
  // A set from the set library. With no set photo yet, the set is described in words.
  const ls = !brandSet && (mode === "product" || (mode === "cad" && o.cadOut !== "model")) ? libSet(o.setId) : null;
  const opts: GenOptions = {
    mode, category: o.category, modelName: brandModel?.name ?? o.modelName, modelTag: o.modelTag,
    ownMode: brandModel ? "place" : o.ownMode, modelLook: brandModel?.look,
    setName: brandSet?.name ?? ls?.name ?? o.setName, setLook: brandSet?.look ?? (ls ? libSetLook(ls) : undefined), scene: o.scene ? { name: String(o.scene.name || ""), d: String(o.scene.d || "") } : null,
    light: o.light, grade: o.grade, frame: o.frame, ratio, res,
    pose: typeof o.pose === "string" && POSES[o.pose] ? o.pose : undefined,
    pieces: extra.length ? pieceList(o.pieces).slice(0, extra.length + 1) : undefined,
    brand: typeof o.brand === "string" && /^#[0-9A-F]{6}$/i.test(o.brand) ? o.brand.toUpperCase() : null,
    brands: palette(o.brands, o.brand), brandUse: o.brandUse, brief: typeof o.brief === "string" ? o.brief.slice(0, 500) : "",
    refUse: o.refUse, cadOut: o.cadOut, enh: !!o.enh && enh,
    eo: o.eo && typeof o.eo === "object" ? Object.fromEntries(Object.entries(o.eo).map(([k, v]) => [k, v ? 1 : 0])) : undefined, metal: o.metal, stone: o.stone, finish: o.finish,
    hasRef: !!ref, hasModelPhoto: !!second && (mode === "model" || (mode === "cad" && o.cadOut === "model")),
    hasSetPhoto: !!second && !(mode === "model" || (mode === "cad" && o.cadOut === "model")),
  };
  // Small snapshot of the app's own state, so the gallery can reopen this photoshoot later.
  let pinned = false;
  if (kit) {
    const a = applyKit(opts, kit);
    Object.assign(opts, a.opts);
    if (a.ratio) opts.ratio = ratio = a.ratio;
    // The brand's pinned photo (or the look's own) is sent as a style reference, unless this shoot has its own.
    const refJob = look?.ref_job_id || kit.refJobId;
    if (!ref && refJob) {
      const j = await store.getJob(refJob);
      if (j && j.user_id === me.user.id && j.status === "done" && j.output_path) {
        const p = j.output_path;
        ref = { mime: p.endsWith(".png") ? "image/png" : p.endsWith(".webp") ? "image/webp" : "image/jpeg", data: await store.getFile("outputs", p) };
        opts.hasRef = true; pinned = true;
        opts.refUse = onModelShot ? { mood: 1, light: 1, styling: 1 } : { mood: 1, light: 1, bg: 1, angle: 1 };
      }
    }
  }
  // A fixed seed per look (or per brand kit version), so the image model starts from the same point every time.
  const seed = look ? look.seed : kit ? seedFor(me.user.id, "kit", kit.version) : undefined;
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
    for (const [n, img] of [["piece", piece], ...extra.map((x, i) => [`extra${i + 1}`, x] as const), ["second", second], ["ref", ref]] as const) {
      if (!img) continue;
      const ext = img.mime === "image/png" ? "png" : img.mime === "image/webp" ? "webp" : "jpg";
      const key = `${me.user.id}/${id}/${n}.${ext}`;
      await store.putFile("inputs", key, img.data, img.mime);
      inputs.push(key);
    }
    const job = await store.createJob({
      id, user_id: me.user.id, mode, options: { ...opts, ui, seed, lookId: look?.id ?? null, kitVersion: kit?.version ?? null, pinnedRef: pinned }, cost,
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
