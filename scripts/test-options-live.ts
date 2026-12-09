/**
 * Live option test: makes a real AI photo for each option and has a vision model check
 * that the option was actually applied. Uses the same pipeline as the app (plan, generate,
 * quality check, retries). This costs money, so it only runs with --yes.
 *
 *   npm run test:live                                   list every group and how many photos it needs
 *   npm run test:live -- --group lights --yes           run one group
 *   npm run test:live -- --group all --yes              run everything
 *   npm run test:live -- --group scenes --repeat 3 --yes  run each option 3 times (consistency)
 *   npm run test:live -- --group cad --cad my-cad.png --yes
 *   npm run test:live -- --group design --sketch s.jpg --nature leaf.jpg --doodle d.png --yes
 *   Options: --res 1K|2K|4K (default 1K)  --limit N  --only "text"  --concurrency 3
 *
 * A result passes only if the option is visibly applied AND (for jewellery shots) the
 * piece passes the accuracy check. Report: test-report/live/index.html
 */
import { promises as fs, existsSync, readdirSync } from "fs";
import path from "path";
import sharp from "sharp";
import { loadAppOptions } from "./lib/app-options";
import { ask } from "./lib/vision";
import { produce } from "../lib/pipeline";
import { SET_LIBRARY, libSetLook } from "../lib/sets";
import { buildPrompt, GenOptions, ENHANCE, singular } from "../lib/prompt";
import { getProvider } from "../lib/providers";
import { config } from "../lib/config";
import { CHOICES, SET_CHOICES, OUTFIT_COLOURS, DESIGN_CHOICES, parseAnySpec, modelPrompt, setPrompt, designPrompt, ModelSpec, SetSpec, DesignSpec } from "../lib/modelBuilder";
import type { InImage } from "../lib/providers/types";

const argv = process.argv.slice(2);
const arg = (k: string, d = "") => { const i = argv.indexOf("--" + k); return i >= 0 ? argv[i + 1] : d; };
const flag = (k: string) => argv.includes("--" + k);
const GROUP = arg("group"), RES = (arg("res", "1K") as "1K" | "2K" | "4K"), REPEAT = Math.max(1, +arg("repeat", "1"));
const LIMIT = +arg("limit", "0"), ONLY = arg("only").toLowerCase(), CONC = Math.max(1, +arg("concurrency", "3"));
const ROOT = path.join(__dirname, ".."), OUT = path.join(ROOT, "test-report", "live");

const { opts: A, html } = loadAppOptions();
const mime = (f: string) => (f.endsWith(".png") ? "image/png" : f.endsWith(".webp") ? "image/webp" : "image/jpeg");
const read = async (f: string): Promise<InImage> => ({ mime: mime(f), data: await fs.readFile(f) });
const lib = (n: string) => path.join(ROOT, "public", "img", n + ".jpg");
const line = (p: string, label: string) => (p.split("\n").find((l) => l.startsWith(label)) || "").replace(label, "").replace(/^\s*/, "").replace(/\.$/, "");

// Jewellery photo for a category: your own test photo if there is one, else the app's sample.
const SAMPLE: Record<string, string> = { necklace: "b_choker", earring: "s_drops", ring: "u_ring", bracelet: "c_bracelet", bangle: "c_bangle", pendant: "u_pendant" };
function piecePhoto(cat: string): string | null {
  const key = singular(cat);
  const dir = path.join(ROOT, "test-photos");
  const own = existsSync(dir) ? readdirSync(dir).find((f) => f.toLowerCase().includes(key)) : undefined;
  if (own) return path.join(dir, own);
  return SAMPLE[key] ? lib(SAMPLE[key]) : null;
}

type Case = {
  group: string; option: string;
  kind: "model" | "product" | "portrait" | "set"; category?: string;
  gen: GenOptions | null; second?: string | null; prompt?: string; ratio?: string; res?: "1K" | "2K" | "4K";
  question?: string; compare?: string;   // ask about image vs this image (same person / same set)
  check?: (img: InImage) => Promise<{ yes: boolean; reason: string }>;
  designInput?: string;                  // sketch / nature / doodle file for a design case
  skip?: string;
};
const cases: Case[] = [];
const g = (o: Partial<GenOptions>): GenOptions => ({ mode: "model", category: "Necklaces", ratio: "3:4", res: RES, light: "softbox", grade: "natural", frame: "portrait", ...o } as GenOptions);
const libModel = lib("m2"), libSet = lib("p_velvet");

/* Categories on a model and as a product */
const WHERE: Record<string, string> = { necklace: "around the neck", earring: "on the ear", ring: "on a finger", bracelet: "on the wrist", bangle: "on the wrist", pendant: "around the neck on a chain", watch: "on the wrist" };
for (const [name] of A.CATS) {
  const k = singular(name), photo = piecePhoto(name);
  const skip = photo ? undefined : `add a ${k} photo to test-photos/ (name containing "${k}")`;
  cases.push({ group: "categories", option: `${name} on a model`, kind: "model", category: name, gen: g({ category: name, hasModelPhoto: true, modelTag: "Minimal", ownMode: "place" }), second: libModel, question: `Is the ${k} worn correctly ${WHERE[k] || "where it belongs"}, at a believable size?`, skip });
  cases.push({ group: "categories", option: `${name} product shot`, kind: "product", category: name, gen: g({ mode: "product", category: name, setName: "Cream seamless" }), question: `Is the ${k} displayed the way a jeweller would (${line(buildPrompt(g({ mode: "product", category: name })), "Display:").split(".")[0]}), resting on or hanging from something real, not floating?`, skip });
}
/* Scenes, lights, grades, framing, brand colour use (necklace on a library model) */
for (const s of A.SCENES) cases.push({ group: "scenes", option: s.name, kind: "model", category: "Necklaces", gen: g({ hasModelPhoto: true, ownMode: "place", modelTag: "Editorial", scene: { name: s.name, d: s.d } }), second: libModel, question: `Does the setting match "${s.name}: ${s.d}"?` });
for (const k of Object.keys(A.LIGHTS)) { const t = line(buildPrompt(g({ light: k })), "Lighting:"); cases.push({ group: "lights", option: (A.LIGHTS[k] as string[])[0], kind: "model", category: "Necklaces", gen: g({ light: k, hasModelPhoto: true, ownMode: "place" }), second: libModel, question: `Is the lighting clearly "${t}"?` }); }
for (const k of Object.keys(A.GRADES)) { const t = line(buildPrompt(g({ grade: k })), "Colour:"); cases.push({ group: "grades", option: (A.GRADES[k] as string[])[0], kind: "model", category: "Necklaces", gen: g({ grade: k, hasModelPhoto: true, ownMode: "place" }), second: libModel, question: `Does the photo have a "${t}"?` }); }
for (const k of Object.keys(A.FRAMES)) { const t = line(buildPrompt(g({ frame: k })), "Camera:"); cases.push({ group: "framing", option: (A.FRAMES[k] as unknown[])[0] as string, kind: "model", category: "Necklaces", gen: g({ frame: k, hasModelPhoto: true, ownMode: "place" }), second: libModel, question: `Is the shot "${t}"?` }); }
const USE: Record<string, string> = { accent: "in accents or props (ribbons, flowers, fabric or a box)", bg: "as the main backdrop or set colour", light: "as a soft coloured glow in the light" };
for (const k of Object.keys(A.BUSE)) cases.push({ group: "brand-colour", option: (A.BUSE[k] as string[])[0], kind: "product", category: "Rings", gen: g({ mode: "product", category: "Rings", brand: "#7A1F2B", brandUse: k }), question: `Is a deep maroon colour (#7A1F2B) used ${USE[k]}, while the jewellery keeps its own colours?` });
/* Library models and sets: same person / same set as the library photo */
for (const m of A.MODELS) { const f = lib((m as unknown as { id: string }).id.replace("m", "m")); cases.push({ group: "models", option: `${m.name} (${m.tag})`, kind: "model", category: "Necklaces", gen: g({ hasModelPhoto: true, modelTag: m.tag, ownMode: "place" }), second: f, compare: f, question: "Is the person in the AI photo the same person (same face) as in the model photo?" }); }
for (const s of SET_LIBRARY) { const cat = s.suits.includes("ring") ? "Rings" : s.suits.includes("earring") ? "Earrings" : s.suits.includes("necklace") ? "Necklaces" : "Bangles"; cases.push({ group: "sets", option: s.name, kind: "product", category: cat, gen: g({ mode: "product", category: cat, setName: s.name, setLook: libSetLook(s) }), question: `Is the piece shown on a ${s.display.toLowerCase()} on a ${s.surfaceColour.toLowerCase()} ${s.surface.toLowerCase()} surface, with ${s.props.toLowerCase()} and ${s.light.toLowerCase()}?` }); }
/* Own model: keep their setting vs place in a new scene */
cases.push({ group: "own-model", option: "Keep their setting", kind: "model", category: "Necklaces", gen: g({ hasModelPhoto: true, ownMode: "keep" }), second: libModel, compare: libModel, question: "Is the background the same as in the model photo?" });
cases.push({ group: "own-model", option: "Place in a new scene", kind: "model", category: "Necklaces", gen: g({ hasModelPhoto: true, ownMode: "place", scene: { name: "Royal haveli", d: "carved arches, warm stone" } }), second: libModel, question: "Is the person shown in a royal haveli with carved arches and warm stone, not the original background?" });
/* Reference photo: copy only what was ticked */
const REFUSE = new Function(`return ${(/const REFUSE=(\{[^;]*\});/.exec(html)?.[1]) || "{}"}`)() as Record<string, [string, string][]>;
for (const [mode, list] of Object.entries(REFUSE)) for (const [k, label] of list) {
  const ref = mode === "model" ? lib("m5") : lib("p_noir");
  cases.push({ group: "reference", option: `${mode}: copy ${label.toLowerCase()}`, kind: mode as "model" | "product", category: mode === "model" ? "Necklaces" : "Rings", gen: g({ mode: mode as "model" | "product", category: mode === "model" ? "Necklaces" : "Rings", hasRef: true, refUse: { [k]: 1 }, hasModelPhoto: mode === "model", ownMode: "place" }), second: mode === "model" ? libModel : null, compare: ref, question: `Does the AI photo copy the ${label.toLowerCase()} of the reference photo?` });
}
/* Enhance */
const EOPTS = new Function(`return ${(/const EOPTS=(\{[^;]*\});/.exec(html)?.[1]) || "{}"}`)() as Record<string, [string, string][]>;
for (const [mode, list] of Object.entries(EOPTS)) for (const [k, label] of list) cases.push({ group: "enhance", option: `${mode}: ${label}`, kind: mode as "model" | "product", category: mode === "model" ? "Necklaces" : "Rings", gen: g({ mode: mode as "model" | "product", category: mode === "model" ? "Necklaces" : "Rings", enh: true, eo: { [k]: 1 }, hasModelPhoto: mode === "model", ownMode: "place" }), second: mode === "model" ? libModel : null, question: `Is this visible in the photo: "${ENHANCE[k]}"?` });
/* Size and resolution: measured, not asked */
const RATIOS = ["3:4", "1:1", "4:5", "9:16", "16:9"];
for (const r of RATIOS) cases.push({ group: "size", option: r, kind: "product", category: "Rings", gen: g({ mode: "product", category: "Rings", ratio: r }), ratio: r, check: async (img) => { const m = await sharp(img.data).metadata(); const [w, h] = r.split(":").map(Number); const got = (m.width || 1) / (m.height || 1), want = w / h; return { yes: Math.abs(got / want - 1) < 0.04, reason: `${m.width}×${m.height} (${got.toFixed(3)} vs ${want.toFixed(3)})` }; } });
for (const r of ["1K", "2K", "4K"] as const) cases.push({ group: "resolution", option: r, kind: "product", category: "Rings", gen: g({ mode: "product", category: "Rings" }), res: r, check: async (img) => { const m = await sharp(img.data).metadata(); const long = Math.max(m.width || 0, m.height || 0), min = { "1K": 1000, "2K": 1800, "4K": 3500 }[r]; return { yes: long >= min, reason: `long side ${long}px (needs ${min}+)` }; } });
/* CAD: every metal × stone, finishes, and both outputs */
const CAD = arg("cad");
for (const [metal] of A.METALS) for (const stone of A.STONES) cases.push({ group: "cad", option: `${metal} + ${stone}`, kind: "product", category: "Rings", gen: g({ mode: "cad", category: "Rings", metal: metal as string, stone, finish: "High polish", cadOut: "product" }), question: `Is the metal ${metal} and are the stones ${stone === "No stones" ? "absent (plain metal)" : stone}?`, skip: CAD ? undefined : "give a CAD render with --cad file.png" });
for (const f of A.FINISH) cases.push({ group: "cad", option: `Finish: ${f}`, kind: "product", category: "Rings", gen: g({ mode: "cad", category: "Rings", metal: "Yellow gold", stone: "Diamond", finish: f }), question: `Is the metal finish ${f.toLowerCase()}?`, skip: CAD ? undefined : "give a CAD render with --cad file.png" });
/* Brand model builder: one casting portrait per choice */
const baseModel = { kind: "model", name: "Test", style: "minimal", brandColour: null, notes: "", outfitColour: "Black", ethnicity: "North Indian", ...A.MBPRE.minimal } as Record<string, unknown>;
const MB_KEYS = [...Object.keys(CHOICES), "outfitColour"];
for (const k of MB_KEYS) for (const v of (k === "outfitColour" ? OUTFIT_COLOURS : (CHOICES as Record<string, readonly string[]>)[k])) {
  const extra: Record<string, unknown> = { [k]: v };
  if (k === "gender" && v === "Man") Object.assign(extra, A.MANPRE);
  // Menswear-only choices are tested on a man, the way the app offers them.
  if (["Sherwani", "Bandhgala", "Clean groomed", "Natural short"].includes(v)) Object.assign(extra, A.MANPRE, { gender: "Man", [k]: v });
  if (k === "outfitColour" && v === "Brand colour") extra.brandColour = "#7A1F2B";
  const r = parseAnySpec({ ...baseModel, ...extra });
  if (typeof r === "string") { cases.push({ group: "model-builder", option: `${k}: ${v}`, kind: "portrait", gen: null, skip: "server rejected: " + r }); continue; }
  const label = k === "outfitColour" && v === "Brand colour" ? "deep maroon (#7A1F2B)" : v;
  cases.push({ group: "model-builder", option: `${k}: ${v}`, kind: "portrait", gen: null, prompt: modelPrompt(r.spec as ModelSpec, 0), ratio: "3:4", question: `Does the person match "${k === "madeFor" ? "framed so " + ({ "Neck and ears": "ears, neck and collarbones are clearly visible", "Hands and wrists": "a hand, fingers and wrist are clearly visible", "All jewellery": "ears, neck and a hand are clearly visible" } as Record<string, string>)[v] : k.replace(/([A-Z])/g, " $1").toLowerCase() + ": " + label}" AND wear no jewellery at all?` });
}
/* Brand set builder: one empty set per choice */
const baseSet = { kind: "set", name: "Test set", style: "minimal", brandColour: null, notes: "", ...A.SBPRE.minimal } as Record<string, unknown>;
for (const k of Object.keys(SET_CHOICES)) for (const v of (SET_CHOICES as Record<string, readonly string[]>)[k]) {
  const extra: Record<string, unknown> = { [k]: v };
  if (k === "surfaceColour" && v === "Brand colour") extra.brandColour = "#7A1F2B";
  const r = parseAnySpec({ ...baseSet, ...extra });
  if (typeof r === "string") { cases.push({ group: "set-builder", option: `${k}: ${v}`, kind: "set", gen: null, skip: "server rejected: " + r }); continue; }
  const label = k === "surfaceColour" && v === "Brand colour" ? "deep maroon (#7A1F2B)" : v;
  cases.push({ group: "set-builder", option: `${k}: ${v}`, kind: "set", gen: null, prompt: setPrompt(r.spec as SetSpec, 0), ratio: "3:4", question: `Does the set show "${k.replace(/([A-Z])/g, " $1").toLowerCase()}: ${label}" AND contain no jewellery at all?` });
}

/* New designs: every type, metal, stone and detail from an AI prompt; sketch / nature / doodle with your own file */
const baseDesign = { kind: "design", name: "Test design", style: "minimal", source: "prompt", category: "Rings", metal: "Yellow gold", stone: "Diamond", detail: "Balanced", take: [], prompt: "an elegant cocktail piece with a floral motif", notes: "" } as Record<string, unknown>;
for (const k of ["category", "metal", "stone", "detail"]) for (const v of (DESIGN_CHOICES as Record<string, readonly string[]>)[k]) {
  const r = parseAnySpec({ ...baseDesign, [k]: v });
  if (typeof r === "string") continue;
  cases.push({ group: "design", option: `${k}: ${v}`, kind: "set", gen: null, prompt: designPrompt(r.spec as DesignSpec, 0), ratio: "1:1", question: `Is this a single ${k === "category" ? v.toLowerCase().replace(/s$/, "") : "piece of jewellery"}${k === "metal" ? ` in ${v.toLowerCase()}` : ""}${k === "stone" ? (v === "No stones" ? " with no stones" : ` with ${v.toLowerCase()} as the main stone`) : ""}${k === "detail" ? ` with a ${v.toLowerCase()} level of detail` : ""}, shown as a clean render on a white background, that a jeweller could actually make?` });
}
for (const src of ["sketch", "nature", "doodle"]) {
  const file = arg(src);
  const r = parseAnySpec({ ...baseDesign, source: src, take: ["Shape", "Pattern"] });
  if (typeof r === "string") continue;
  cases.push({ group: "design", option: `source: ${src}`, kind: "set", gen: null, prompt: designPrompt(r.spec as DesignSpec, 0), ratio: "1:1", compare: file || undefined, designInput: file || undefined, question: src === "nature" ? "Is the jewellery in the AI image clearly inspired by the shapes or patterns of the nature photo, shown as a clean render on white?" : "Does the jewellery in the AI image follow the drawing's outline and motifs, shown as a clean render on white?", skip: file ? undefined : `give a ${src} image with --${src} file.jpg` });
}

/* ---------- choose ---------- */
const groups = [...new Set(cases.map((c) => c.group))];
if (!GROUP) {
  console.log("Live option test. Pick a group with --group <name> (or all), then add --yes to run.\n");
  for (const gname of groups) { const c = cases.filter((x) => x.group === gname); const s = c.filter((x) => x.skip).length; console.log(`  ${gname.padEnd(15)} ${String(c.length - s).padStart(3)} photos${s ? `  (${s} skipped: ${c.find((x) => x.skip)!.skip})` : ""}`); }
  console.log(`\n  all             ${cases.filter((c) => !c.skip).length} photos`);
  process.exit(0);
}
let run = cases.filter((c) => (GROUP === "all" || c.group === GROUP) && !c.skip && (!ONLY || c.option.toLowerCase().includes(ONLY)));
const skipped = cases.filter((c) => (GROUP === "all" || c.group === GROUP) && c.skip);
if (LIMIT) run = run.slice(0, LIMIT);
const total = run.length * REPEAT;
// Rough guide only: about $0.14 per 1K/2K image and $0.24 per 4K on Gemini Pro image, plus checks and retries.
console.log(`${run.length} options × ${REPEAT} = ${total} photos with ${config.provider}${skipped.length ? `, ${skipped.length} skipped` : ""}. Rough cost: $${(total * (RES === "4K" ? 0.3 : 0.18)).toFixed(2)} to $${(total * (RES === "4K" ? 0.9 : 0.55)).toFixed(2)} incl. retries.`);
if (!flag("yes")) { console.log("Add --yes to run."); process.exit(0); }
if (config.provider === "mock") console.log("Note: IMAGE_PROVIDER is mock, so photos are not real AI output. Use this only to test the script.");
if (!config.gemini.key) console.log("Note: GEMINI_API_KEY missing, so options cannot be checked and will fail.");

/* ---------- run ---------- */
type Result = { c: Case; n: number; file: string | null; honoured: boolean; accurate: boolean | null; pass: boolean; reason: string; qa: string; secs: number };
const results: Result[] = [];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

async function one(c: Case, n: number): Promise<Result> {
  const t0 = Date.now();
  try {
    let img: InImage, accurate: boolean | null = null, qaText = "";
    if (c.kind === "portrait" || c.kind === "set") {
      const out = await getProvider().generate({ prompt: c.prompt!, images: c.designInput ? [await read(c.designInput)] : [], ratio: c.ratio || "3:4", res: RES });
      img = { mime: out.mime, data: out.data };
    } else {
      const gen = { ...c.gen!, res: c.res || RES, ratio: c.ratio || c.gen!.ratio, hasModelPhoto: !!c.second && c.kind === "model", hasSetPhoto: !!c.second && c.kind === "product" } as GenOptions;
      const piece = c.gen!.mode === "cad" ? await read(CAD) : await read(piecePhoto(c.category || "Rings")!);
      const images = [piece, ...(c.second ? [await read(c.second)] : []), ...(c.gen!.hasRef && c.compare ? [await read(c.compare)] : [])];
      const r = await produce({ prompt: buildPrompt(gen), images, ratio: gen.ratio || "3:4", res: gen.res as "1K", kind: c.kind as "model" | "product", piece: singular(c.category || "ring"), realPixels: c.gen!.mode === "cad" ? false : undefined, scene: gen.scene?.name });
      img = r.image;
      accurate = r.qa.checked ? r.qa.pass : null;
      qaText = r.qa.checked ? `piece accuracy ${r.qa.sub?.accuracy}/10${r.qa.issues.length ? ": " + r.qa.issues.map((i) => i.detail).join("; ") : ""}` : "accuracy not checked";
    }
    let v: { yes: boolean; reason: string };
    if (c.check) v = await c.check(img);
    else if (c.compare && c.designInput) v = await ask([{ label: "Input image:", img: await read(c.compare) }, { label: "AI image:", img }], c.question!);
    else if (c.compare && !c.gen?.hasRef) v = await ask([{ label: c.kind === "model" ? "Model photo:" : "Set photo:", img: await read(c.compare) }, { label: "AI photo:", img }], c.question!);
    else if (c.compare) v = await ask([{ label: "Reference photo:", img: await read(c.compare) }, { label: "AI photo:", img }], c.question!);
    else v = await ask([{ label: "AI photo:", img }], c.question!);
    const file = `${slug(c.group)}__${slug(c.option)}${REPEAT > 1 ? `__${n + 1}` : ""}.${img.mime.includes("png") ? "png" : "jpg"}`;
    await fs.writeFile(path.join(OUT, file), img.data);
    const pass = v.yes && accurate !== false;
    return { c, n, file, honoured: v.yes, accurate, pass, reason: v.reason, qa: qaText, secs: (Date.now() - t0) / 1000 };
  } catch (e) {
    return { c, n, file: null, honoured: false, accurate: null, pass: false, reason: "error: " + (e instanceof Error ? e.message : String(e)).slice(0, 200), qa: "", secs: (Date.now() - t0) / 1000 };
  }
}

(async () => {
  await fs.mkdir(OUT, { recursive: true });
  const queue = run.flatMap((c) => Array.from({ length: REPEAT }, (_, n) => ({ c, n })));
  let done = 0;
  await Promise.all(Array.from({ length: CONC }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const r = await one(job.c, job.n); results.push(r); done++;
      console.log(`[${done}/${total}] ${r.pass ? "PASS" : "FAIL"} ${r.c.group} / ${r.c.option}${REPEAT > 1 ? ` #${r.n + 1}` : ""}: ${r.reason}${r.accurate === false ? ` | ${r.qa}` : ""}`);
      await report(false);
    }
  }));
  await report(true);
})();

async function report(final: boolean) {
  const byOpt = new Map<string, Result[]>();
  for (const r of results) { const k = r.c.group + " / " + r.c.option; byOpt.set(k, [...(byOpt.get(k) || []), r]); }
  const passed = results.filter((r) => r.pass).length;
  const pct = results.length ? (passed / results.length) * 100 : 0;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
  const gs = [...new Set(results.map((r) => r.c.group))];
  const page = `<!doctype html><meta charset="utf-8"><title>Live option test</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font:14px system-ui;margin:24px;background:#f6f3ee;color:#1d1d1f}h1{margin:0 0 4px}table{border-collapse:collapse;margin:12px 0}td,th{padding:6px 10px;border-bottom:1px solid #ddd;text-align:left}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}.c{background:#fff;border-radius:12px;overflow:hidden;border:2px solid #ddd}.c.ok{border-color:#2e7d55}.c.no{border-color:#c0392b}.c img{width:100%;display:block;aspect-ratio:3/4;object-fit:cover}.c div{padding:8px}.b{font-weight:700}.s{color:#666;font-size:12px;margin-top:4px}</style>
<h1>Live option test</h1><p><b>${passed} of ${results.length} photos pass (${pct.toFixed(1)}%)</b> · provider ${config.provider} · ${RES}${final ? "" : " · running…"}</p>
<table><tr><th>Group</th><th>Photos</th><th>Pass</th><th>Rate</th></tr>${gs.map((x) => { const r = results.filter((y) => y.c.group === x), p = r.filter((y) => y.pass).length; return `<tr><td>${x}</td><td>${r.length}</td><td>${p}</td><td>${((p / r.length) * 100).toFixed(0)}%</td></tr>`; }).join("")}</table>
${skipped.length ? `<p class="s">Skipped: ${skipped.map((s) => esc(`${s.group} / ${s.option} (${s.skip})`)).join("; ")}</p>` : ""}
<div class="grid">${[...byOpt.values()].flat().map((r) => `<div class="c ${r.pass ? "ok" : "no"}">${r.file ? `<img src="${r.file}" loading="lazy">` : ""}<div><span class="b">${r.pass ? "✓" : "✕"} ${esc(r.c.option)}</span><div class="s">${esc(r.c.group)}${REPEAT > 1 ? ` · run ${r.n + 1}` : ""} · ${r.secs.toFixed(0)}s</div><div class="s">${esc(r.reason)}</div>${r.qa ? `<div class="s">${esc(r.qa)}</div>` : ""}</div></div>`).join("")}</div>`;
  await fs.writeFile(path.join(OUT, "index.html"), page);
  await fs.writeFile(path.join(OUT, "results.json"), JSON.stringify(results.map((r) => ({ group: r.c.group, option: r.c.option, run: r.n + 1, pass: r.pass, honoured: r.honoured, accurate: r.accurate, reason: r.reason, qa: r.qa, file: r.file })), null, 1));
  if (final) {
    console.log(`\n${passed} of ${results.length} photos pass (${pct.toFixed(1)}%). Report: test-report/live/index.html`);
    process.exit(passed === results.length ? 0 : 1);
  }
}
