// Option audit: checks EVERY option a jeweller can pick in the app, end to end in code.
// For each option it checks that the app sends it, the server accepts and prices it,
// and the exact instruction reaches the image model's prompt. No AI calls, no cost.
//   npm run test:options            (exit code 1 if any option fails)
import { mkdirSync, writeFileSync, readFileSync } from "fs";
import path from "path";
import { loadAppOptions, inlineLists } from "./lib/app-options";
import { SET_LIBRARY, libSetLook } from "../lib/sets";
import { parseKit, parseLook, applyKit, seedFor, houseStyle, LOCKABLE } from "../lib/brandKit";
import { buildPrompt, GenOptions, singular, POSES, pieceList } from "../lib/prompt";
import { COST, HIGH_EFFORT, MODEL_BUILD_COST, EXTRAS, FREE_CREDITS, jobCost } from "../lib/pricing";
import { CHOICES, SET_CHOICES, OUTFIT_COLOURS, STYLES, DESIGN_CHOICES, NATURE_TAKE, parseAnySpec, modelPrompt, setPrompt, designPrompt, ModelSpec, SetSpec, DesignSpec } from "../lib/modelBuilder";

type Row = { group: string; option: string; pass: boolean; detail: string };
const rows: Row[] = [];
const check = (group: string, option: string, pass: boolean, detail = "") => rows.push({ group, option, pass, detail: pass ? "" : detail });
const has = (text: string, ...parts: string[]) => parts.every((p) => text.toLowerCase().includes(p.toLowerCase()));
const missing = (text: string, ...parts: string[]) => parts.filter((p) => !text.toLowerCase().includes(p.toLowerCase())).join(", ");

const { opts: A, html, bridge } = loadAppOptions();
const L = inlineLists(html);
const root = path.join(__dirname, "..");
const route = readFileSync(path.join(root, "app/api/generate/route.ts"), "utf8");
const FREE = Number(/FREE=(\d+)/.exec(html)?.[1]);
const base = (o: Partial<GenOptions>): GenOptions => ({ mode: "model", category: "Necklaces", ratio: "3:4", res: "2K", ...o } as GenOptions);

/* 1. Prices: the app shows the same numbers the server charges. */
for (const r of L.res) for (const e of L.effort) {
  const app = A.COST[r] + (e === "High" ? A.HI : 0);
  let server = NaN; try { server = jobCost(r, e); } catch { /* reported below */ }
  check("Prices", `${r} photo, ${e} effort`, app === server, `app ${app}, server ${server}`);
}
for (const r of L.res) check("Prices", `${r} base cost`, A.COST[r] === COST[r as keyof typeof COST], `app ${A.COST[r]}, server ${COST[r as keyof typeof COST]}`);
check("Prices", "High effort extra", A.HI === HIGH_EFFORT, `app ${A.HI}, server ${HIGH_EFFORT}`);
check("Prices", "Enhance extra", A.ENH === EXTRAS.enhance, `app ${A.ENH}, server ${EXTRAS.enhance}`);
let enhCost = NaN; try { enhCost = jobCost("2K", "Low", true); } catch { /* */ }
check("Prices", "Enhance is charged by the server", enhCost === A.COST["2K"] + A.ENH, `server charges ${enhCost} for 2K + enhance, app shows ${A.COST["2K"] + A.ENH}`);
check("Prices", "Brand model / set build", A.MB === MODEL_BUILD_COST, `app ${A.MB}, server ${MODEL_BUILD_COST}`);
check("Prices", "Fix with AI", A.FIXA === EXTRAS.fixAI, `app ${A.FIXA}, server ${EXTRAS.fixAI}`);
check("Prices", "Fix with human", A.FIXH === EXTRAS.fixHuman, `app ${A.FIXH}, server ${EXTRAS.fixHuman}`);
check("Prices", "Free credits", FREE === FREE_CREDITS, `app ${FREE}, server ${FREE_CREDITS}`);

/* 2. Size: every ratio in the picker is accepted by the server and reaches the prompt. */
const serverRatios = (/const RATIOS = \[([^\]]*)\]/.exec(route)?.[1] || "").match(/"[^"]+"/g)?.map((x) => x.slice(1, -1)) || [];
for (const r of L.ratios) {
  check("Size", r + " accepted", serverRatios.includes(r), `server accepts ${serverRatios.join(", ")}`);
  const p = buildPrompt(base({ ratio: r }));
  check("Size", r + " in prompt", has(p, `Aspect ratio ${r}`), "aspect ratio missing");
}

/* 3. Categories: placement on a model and display in a product shot are right for each type. */
const WEAR: [RegExp, string][] = [[/earring|jhumka/, "ear"], [/ring/, "finger"], [/choker|necklace|pendant|mangalsutra|haar/, "neck"], [/bangle|bracelet|kada/, "wrist"], [/watch/, "wrist"], [/anklet|payal/, "ankle"], [/nose/, "nose"], [/maang|tikka/, "forehead"]];
const SHOW: [RegExp, string][] = [[/earring|jhumka/, "earring stand"], [/ring/, "ring holder"], [/choker|necklace|haar/, "neck bust"], [/pendant/, "chain"], [/bangle|bracelet|kada/, "bangle stand"], [/watch/, "watch"], [/anklet|payal/, "anklet"]];
for (const [name] of A.CATS) {
  const piece = singular(name);
  const want = WEAR.find(([re]) => re.test(piece))?.[1];
  const pm = buildPrompt(base({ category: name, mode: "model" }));
  const placementLine = pm.split("\n").find((l) => l.startsWith("Placement:")) || "";
  check("Category on model", name, !!want && has(placementLine, want) && !has(placementLine, "where this piece is meant to be worn"), `placement line: "${placementLine.slice(0, 110)}"`);
  const show = SHOW.find(([re]) => re.test(piece))?.[1];
  const pp = buildPrompt(base({ category: name, mode: "product" }));
  const displayLine = pp.split("\n").find((l) => l.startsWith("Display:")) || "";
  check("Category product shot", name, !!show && has(displayLine, show), `display line: "${displayLine.slice(0, 110)}"`);
  check("Category", name + " keeps the piece unchanged", has(pm, `real ${piece}`, "unchanged"), "keep-unchanged rule missing");
}

/* 4. Scenes, light, colour grade, camera framing, brand colour use. */
for (const sc of A.SCENES) {
  const p = buildPrompt(base({ scene: { name: sc.name, d: sc.d }, ownMode: "place" }));
  check("Scene", sc.name, has(p, `Scene: ${sc.name}`, sc.d), "missing: " + missing(p, sc.name, sc.d));
}
const lineFor = (p: string, label: string) => p.split("\n").find((l) => l.startsWith(label)) || "";
const seen: Record<string, Set<string>> = { light: new Set(), grade: new Set(), frame: new Set() };
for (const k of Object.keys(A.LIGHTS)) {
  const l = lineFor(buildPrompt(base({ light: k })), "Lighting:");
  check("Light", `${(A.LIGHTS[k] as string[])[0]} (${k})`, !!l && !seen.light.has(l), l ? "same text as another light" : "server has no text for this light");
  seen.light.add(l);
}
for (const k of Object.keys(A.GRADES)) {
  const l = lineFor(buildPrompt(base({ grade: k })), "Colour:");
  check("Colour grade", `${(A.GRADES[k] as string[])[0]} (${k})`, !!l && !seen.grade.has(l), l ? "same text as another grade" : "server has no text for this grade");
  seen.grade.add(l);
}
for (const k of Object.keys(A.FRAMES)) {
  const l = lineFor(buildPrompt(base({ frame: k })), "Camera:");
  check("Camera framing", `${(A.FRAMES[k] as unknown[])[0]} (${k})`, !!l && !seen.frame.has(l), l ? "same text as another frame" : "server has no text for this frame");
  seen.frame.add(l);
}
for (const k of Object.keys(A.BUSE)) {
  const p = buildPrompt(base({ brand: "#7A1F2B", brandUse: k }));
  const l = lineFor(p, "Brand colour #7A1F2B");
  const def = lineFor(buildPrompt(base({ brand: "#7A1F2B", brandUse: "accent" })), "Brand colour");
  check("Brand colour use", `${(A.BUSE[k] as string[])[0]} (${k})`, !!l && (k === "accent" || l !== def) && has(l, "never recolour the jewellery"), "brand colour line missing or falls back to default");
}

/* 5. Who wears it / which set. */
for (const m of A.MODELS) {
  const p = buildPrompt(base({ hasModelPhoto: true, modelName: m.name, modelTag: m.tag, ownMode: "place" }));
  check("Library model", `${m.name} (${m.tag})`, has(p, "model photo", m.tag.toLowerCase(), "face and identity"), "model photo instruction missing");
}
check("Library model", "app sends the model photo", /second = "img\/" \+ a\.MPH/.test(bridge), "bridge does not send library model photo");
{
  const LIB = (A as Record<string, unknown>).SETLIB as Record<string, unknown>[];
  const strip = (x: Record<string, unknown>) => JSON.stringify(["id", "name", "style", "suits", "surface", "surfaceColour", "display", "props", "backdrop", "light", "angle"].map((k) => x[k]));
  check("Set library", "app list = server list", !!LIB && LIB.length === SET_LIBRARY.length && LIB.every((x, i) => strip(x) === strip(SET_LIBRARY[i] as unknown as Record<string, unknown>)), "app SETLIB and lib/sets.ts differ");
  const FIT: Record<string, string[]> = { "Neck bust": ["necklace", "pendant"], "Earring stand": ["earring"], "Ring holder": ["ring"], "Bangle stand": ["bangle", "bracelet"], "Watch pillow": ["watch", "bracelet"] };
  for (const st of SET_LIBRARY) {
    const bad = (Object.keys(SET_CHOICES) as (keyof typeof SET_CHOICES)[]).filter((k) => !(SET_CHOICES[k] as readonly string[]).includes(st[k]));
    const fit = !FIT[st.display] || st.suits.every((c) => FIT[st.display].includes(c));
    const p = buildPrompt(base({ mode: "product", category: "Rings", setName: st.name, setLook: libSetLook(st) }));
    check("Set library", `${st.id} ${st.name}`, !bad.length && fit && has(p, "Build this product set", st.display.toLowerCase(), st.surface.toLowerCase()), bad.length ? `not a set-builder value: ${bad}` : !fit ? `${st.display} offered for ${st.suits}` : "set not described in the prompt");
  }
  for (const c of A.CATS.map((c) => c[1])) { const n = SET_LIBRARY.filter((x) => x.suits.includes(c)).length; check("Set library", `${c}: at least 6 proper sets`, n >= 6, `${n} sets`); }
  check("Set library", "dummy photos are labelled", /Dummy photo/.test(html), "no dummy label");
  check("Set library", "real set photo is used once it exists", /SETOK\[p\.id\] \? "img\/" \+ p\.id/.test(bridge), "bridge never sends a set photo");
  const q = buildPrompt(base({ mode: "product", hasSetPhoto: true, setName: "x" }));
  check("Set library", "a set photo is used as the backdrop", has(q, "set photo", "hero product"), "set photo instruction missing");
}
for (const mode of ["keep", "place"] as const) {
  const p = buildPrompt(base({ hasModelPhoto: true, modelName: "own", ownMode: mode, scene: { name: "Royal haveli", d: "x" } }));
  check("Own model photo", mode === "keep" ? "Keep their setting" : "Place in a new scene", mode === "keep" ? has(p, "keeping their background") && !has(p, "Scene: Royal haveli") : has(p, "Scene: Royal haveli"), "keep/place not honoured");
}
{
  const p = buildPrompt(base({ hasModelPhoto: true, modelName: "Ira", modelLook: "Bridal couture model of North Indian ethnicity", ownMode: "place" }));
  check("Brand model in shoot", "face, hair and outfit kept", has(p, "brand's own model", "north indian", "exactly the same"), "brand model instruction missing");
  const q = buildPrompt(base({ mode: "product", hasSetPhoto: true, setLook: "Bridal couture set: silk surface, neck bust" }));
  check("Brand set in shoot", "set kept, piece on display spot", has(q, "brand's own set", "silk surface", "display spot", "otherwise rest it"), "brand set instruction missing");
  check("Brand model in shoot", "app sends saved model/set id", /p\.bm \|\| p\.bs \|\| undefined/.test(bridge) && /body\.modelId/.test(route), "modelId not wired");
}

/* 6. Reference photo: every "copy only" choice. */
const REFUSE = (/const REFUSE=(\{[^;]*\});/.exec(html)?.[1]) || "{}";
const refuse = new Function(`return ${REFUSE}`)() as Record<string, [string, string][]>;
for (const [mode, list] of Object.entries(refuse)) for (const [k, label] of list) {
  const p = buildPrompt(base({ mode: mode as "model" | "product", hasRef: true, refUse: { [k]: 1 } }));
  const l = lineFor(p, "The last image is a style reference");
  check(`Reference (${mode})`, label, !!l && !has(l, "overall mood") || k === "mood" && has(l, "colour mood"), `reference line: "${l.slice(0, 100)}"`);
}

/* 7. CAD: every metal, stone and finish, and both outputs. */
for (const [metal] of A.METALS) for (const stone of A.STONES) {
  const p = buildPrompt(base({ mode: "cad", metal: metal as string, stone, finish: "High polish", cadOut: "product" }));
  check("CAD metal × stone", `${metal} + ${stone}`, has(p, `Material: ${metal}`, `Stones: ${stone}`), "missing: " + missing(p, `Material: ${metal}`, `Stones: ${stone}`));
}
for (const f of A.FINISH) check("CAD finish", f, has(buildPrompt(base({ mode: "cad", finish: f })), `Finish: ${f}`), "finish missing");
for (const out of ["product", "model"] as const) {
  const p = buildPrompt(base({ mode: "cad", cadOut: out }));
  check("CAD output", out === "model" ? "On a model" : "Product shot", out === "model" ? has(p, "Placement:") : has(p, "Display:"), "wrong shot type");
}

/* 8. Enhance: the toggle, each enhancement, and the background style. */
const EOPTS = new Function(`return ${(/const EOPTS=(\{[^;]*\});/.exec(html)?.[1]) || "{}"}`)() as Record<string, [string, string][]>;
for (const [mode, list] of Object.entries(EOPTS)) for (const [k, label] of list) {
  const on = buildPrompt(base({ mode: mode as "model" | "product", enh: true, eo: { [k]: 1 } } as Partial<GenOptions>));
  const off = buildPrompt(base({ mode: mode as "model" | "product", enh: true, eo: { [k]: 0 } } as Partial<GenOptions>));
  check(`Enhance (${mode})`, label, on !== off, "turning this enhancement on does not change the instruction");
}
check("Enhance", "app sends enhance choices", /enh: (!!)?S\.enh/.test(bridge) && /eo: S\.eo/.test(bridge), "bridge does not send enh / eo");
check("Enhance", "server reads enhance choices", /o\.enh\b/.test(route) && /o\.eo\b/.test(route), "generate route ignores enh / eo");
for (const [mode, list] of Object.entries(A.BGSTYLE)) for (const v of list) {
  check(`Enhance background (${mode})`, v, v === "Auto" || /enhBg/.test(html), "background style not used");
}

/* 9. Brief and brand colour always reach the prompt. */
{
  const p = buildPrompt(base({ brief: "deep maroon velvet with rose petals", brand: "#0F3D35", brandUse: "bg" }));
  check("Brief", "your own words reach the AI", has(p, "deep maroon velvet with rose petals", "takes priority"), "brief missing");
  check("Brand colour", "hex code reaches the AI", has(p, "#0F3D35"), "hex missing");
  const q = buildPrompt(base({ brand: "#0F3D35", brands: ["#0F3D35", "#C9A35C", "#7A1F2B"], brandUse: "accent" }));
  check("Brand colour", "several colours reach the AI, main first", has(q, "main #0F3D35", "#C9A35C", "#7A1F2B"), "palette missing");
  const r = buildPrompt(base({ brand: "#0f3d35", brands: ["#0F3D35", "bad", "#0F3D35", "#111111", "#222222", "#333333", "#444444"] }));
  check("Brand colour", "palette is cleaned: no repeats, no bad codes, at most 4", has(r, "#111111", "#222222", "#333333") && !r.includes("#444444") && !r.includes("bad"), "palette not cleaned");
}

/* 10. Every value the app sends is wired through the bridge and the server. */
for (const k of ["category", "modelName", "modelTag", "ownMode", "scene", "light", "grade", "frame", "pose", "pieces", "setId", "brand", "brands", "brandUse", "brief", "refUse", "cadOut", "metal", "stone", "finish", "enh", "eo"]) {
  check("Wiring", k, new RegExp(`\\b${k}:`).test(bridge.slice(bridge.indexOf("function payload"))) && new RegExp(`o\\.${k}\\b`).test(route), `${!new RegExp(`\\b${k}:`).test(bridge) ? "app does not send it" : "server does not read it"}`);
}

/* 10b. Pose: every pose in the app reaches the prompt; Auto adds nothing; keep-their-setting skips it. */
{
  const P = (A as Record<string, unknown>).POSES as Record<string, [string, string]>;
  check("Pose", "app list = server list (plus Auto)", !!P && JSON.stringify(Object.keys(P).filter((k) => k !== "auto")) === JSON.stringify(Object.keys(POSES)), `app [${P && Object.keys(P)}] vs server [${Object.keys(POSES)}]`);
  const SETS = (A as Record<string, unknown>).POSESETS as Record<string, string[]>;
  for (const c of [...A.CATS.map((c) => c[1]), "mix"]) check("Pose", `${c}: has its own poses`, !!SETS?.[c] && SETS[c].length >= 5 && SETS[c].every((k) => POSES[k]), `poses for ${c}: [${SETS?.[c]}]`);
  check("Pose", "earrings, bangles and mix get different poses", !!SETS && SETS.earring[0] !== SETS.bangle[0] && SETS.mix.every((k) => !SETS.earring.includes(k) || k === "straight" || k === "candid"), "sets too similar");
  check("Pose", "mix poses are wide", !!SETS && SETS.mix.filter((k) => /waist|wide/.test(POSES[k])).length >= 4, "mix poses not wide");
  for (const k of Object.keys(POSES)) { const p = buildPrompt(base({ pose: k })); check("Pose", P?.[k]?.[0] || k, has(p, "Pose: " + POSES[k], "never hide"), "pose missing"); }
  check("Pose", "Auto lets the AI choose", !buildPrompt(base({ pose: "auto" })).includes("Pose:"), "auto should add no pose line");
  check("Pose", "not added to product shots", !buildPrompt(base({ mode: "product", pose: "face" })).includes("Pose:"), "pose in product shot");
  check("Pose", "server only accepts known poses", /POSES\[o\.pose\]/.test(route), "route does not validate pose");
}
/* 10c. Mix and match: several pieces on one model, each kept and placed. */
{
  const p = buildPrompt(base({ category: "Necklaces", pieces: ["Necklaces", "Earrings", "Bangles"] }));
  check("Mix and match", "every piece is named in image order", has(p, "first 3 images", "image 1 is a necklace", "image 2 is an earring", "image 3 is a bangle"), missing(p, "first 3 images", "image 2 is an earring"));
  check("Mix and match", "each piece placed where it is worn", has(p, "the necklace worn around", "the earring worn on the model's ear", "the bangle worn on the model's wrist", "all of them must be clearly visible", "waist-up"), "placement missing");
  check("Mix and match", "keeps every piece unchanged", has(p, "Keep every piece exactly unchanged"), "keep rule missing");
  check("Mix and match", "one piece falls back to the normal prompt", has(buildPrompt(base({ pieces: ["Necklaces"] })), "The first image is a real necklace"), "single piece wrong");
  check("Mix and match", "not used for product shots", !buildPrompt(base({ mode: "product", pieces: ["Rings", "Bangles"] })).includes("first 2 images"), "mix in product shot");
  check("Mix and match", "at most 4 pieces, cleaned", pieceList(["A", "B", "C", "D", "E", 3, ""]).length === 4, "not capped");
  check("Mix and match", "server loads up to 3 extra photos", /images\?\.extra/.test(route) && /slice\(0, 3\)/.test(route), "route does not load extras");
  check("Mix and match", "app offers it for model shots", /id="mixcat"/.test(html) && /MIXPRE=/.test(html), "no mix tile");
  check("Mix and match", "app sends the extra photos", /extra:\s*mix/.test(bridge), "bridge does not send extra");
}

/* 10d. Brand kit and saved looks: the same look on every photo. */
{
  const k = parseKit({ name: "Rangoli", colours: ["#7a1f2b", "bad", "#C9A35C"], style: "heritage", light: "golden", grade: "warm", frame: "half", ratio: "4:5", setId: "ls01", rules: "Always warm light", locks: ["light", "colours", "frame", "nope"], refJobId: "x" });
  check("Brand kit", "kit is cleaned (bad colours, unknown locks, bad ids dropped)", k.colours.join() === "#7A1F2B,#C9A35C" && !k.locks.includes("nope") && k.refJobId === null && k.setId === "ls01", JSON.stringify(k));
  check("Brand kit", "unknown values fall back to defaults", parseKit({ light: "laser", style: "x", ratio: "7:1" }).light === "softbox", "no fallback");
  const a = applyKit(base({ light: "neon", grade: "mono", frame: "close", brands: ["#000000"], brand: "#000000" }), k).opts;
  check("Brand kit", "locked light, colours and camera win over the shoot", a.light === "golden" && a.frame === "half" && a.brand === "#7A1F2B" && a.grade === "mono", JSON.stringify(a));
  const p = buildPrompt(a);
  check("Brand kit", "house style and rules reach every prompt", has(p, "Brand house style", "Heritage luxury", "Always warm light"), "house style missing");
  check("Brand kit", "same words every time", buildPrompt(a) === p && houseStyle(k) === houseStyle(parseKit(k)), "prompt not stable");
  check("Brand kit", "seed is fixed for the same kit or look", seedFor("u", "kit", 3) === seedFor("u", "kit", 3) && seedFor("u", "kit", 3) !== seedFor("u", "kit", 4), "seed not stable");
  check("Brand kit", "every lockable setting has a lock in the app", LOCKABLE.every((x) => new RegExp(`${x}:'`).test(html.slice(html.indexOf("const KITLOCK")))), "app missing a lock");
  const l = parseLook({ name: "Diwali", settings: { mode: "model", light: "candle", pose: "collar", ratio: "4:5", brands: ["#7A1F2B"], hack: "x" } });
  check("Saved looks", "look keeps the shoot settings", typeof l !== "string" && l.settings.light === "candle" && l.settings.pose === "collar" && !("hack" in l.settings), JSON.stringify(l));
  check("Saved looks", "look needs a name", parseLook({ settings: { mode: "model" } }) === "missing_name", "no name accepted");
  check("Brand kit", "server applies the kit, seed and pinned photo", /applyKit\(opts, kit\)/.test(route) && /seedFor\(/.test(route) && /refJob/.test(route), "route does not apply the kit");
  check("Brand kit", "seed reaches the image model", /seed/.test(readFileSync(path.join(root, "lib/providers/gemini.ts"), "utf8")) && /seed/.test(readFileSync(path.join(root, "lib/pipeline.ts"), "utf8")), "seed not sent");
  check("Saved looks", "app sends the saved look", /lookId:/.test(bridge), "bridge does not send lookId");
}

/* 11. Brand model builder: app lists = server lists, every choice parses and reaches the prompt. */
const mbKeys = Object.keys(CHOICES) as (keyof typeof CHOICES)[];
for (const k of mbKeys) check("Model builder lists", k, JSON.stringify(A.MBOPT[k]) === JSON.stringify(CHOICES[k]), `app [${A.MBOPT[k]}] vs server [${CHOICES[k]}]`);
check("Model builder lists", "outfitColour", JSON.stringify(A.MBOPT.outfitColour) === JSON.stringify(OUTFIT_COLOURS), "outfit colours differ");
check("Model builder lists", "brand styles", JSON.stringify(Object.keys(A.MBSTYLE)) === JSON.stringify(Object.keys(STYLES)), "styles differ");
for (const k of Object.keys(A.MBMAN)) for (const v of A.MBMAN[k]) check("Model builder (man)", `${k}: ${v}`, (CHOICES as Record<string, readonly string[]>)[k]?.includes(v), "not a server value");
const goodModel = (over: Record<string, string>) => ({ kind: "model", name: "Test", style: "minimal", brandColour: "#7A1F2B", notes: "", outfitColour: "Ivory", ...A.MBPRE.minimal, ethnicity: "North Indian", ...over });
for (const [style, pre] of Object.entries(A.MBPRE)) {
  const r = parseAnySpec(goodModel({ style, ...pre }));
  check("Model builder presets", style, typeof r !== "string", `rejected: ${r}`);
}
for (const k of [...mbKeys, "outfitColour"]) for (const v of (A.MBOPT[k] || [])) {
  const r = parseAnySpec(goodModel({ [k]: v }));
  if (typeof r === "string") { check("Model builder", `${k}: ${v}`, false, `server rejected: ${r}`); continue; }
  const p = modelPrompt(r.spec as ModelSpec, 0);
  const want = k === "outfitColour" && v === "Brand colour" ? "#7A1F2B" : k === "madeFor" ? ({ "Neck and ears": "ears clearly visible", "Hands and wrists": "every finger clearly visible", "All jewellery": "both ears visible" } as Record<string, string>)[v] : k === "nails" && false ? "" : v;
  check("Model builder", `${k}: ${v}`, has(p, want), `"${want}" not in prompt`);
}
for (const style of Object.keys(STYLES)) {
  const r = parseAnySpec(goodModel({ style }));
  check("Model builder", `style: ${style}`, typeof r !== "string" && has(modelPrompt((r as { spec: ModelSpec }).spec, 0), STYLES[style].label), "style missing from prompt");
}
{
  const r = parseAnySpec({ ...goodModel({}), brandColours: ["#7A1F2B", "#C9A35C", "#0F3D35"] });
  check("Model builder", "brand palette: main and supporting colours", typeof r !== "string" && has(modelPrompt((r as { spec: ModelSpec }).spec, 0), "#7A1F2B", "#C9A35C", "#0F3D35"), "palette missing from model prompt");
  const t = parseAnySpec({ kind: "set", name: "Test set", style: "minimal", brandColour: "#7A1F2B", brandColours: ["#7A1F2B", "#C9A35C"], notes: "", ...A.SBPRE.minimal });
  check("Set builder", "brand palette: main and supporting colours", typeof t !== "string" && has(setPrompt((t as { spec: SetSpec }).spec, 0), "#7A1F2B", "#C9A35C"), "palette missing from set prompt");
}
check("Model builder safety", "no lookalikes of real people", parseAnySpec(goodModel({ notes: "make her look like a famous actress" } as Record<string, string>)) === "no_real_people", "lookalike request accepted");
check("Model builder safety", "model wears no jewellery", has(modelPrompt((parseAnySpec(goodModel({})) as { spec: ModelSpec }).spec, 0), "wears NO jewellery"), "no-jewellery rule missing");
check("Model builder safety", "invented person", has(modelPrompt((parseAnySpec(goodModel({})) as { spec: ModelSpec }).spec, 0), "entirely invented"), "invented-person rule missing");
check("Model builder safety", "unknown value rejected", parseAnySpec(goodModel({ skin: "Purple" })) === "bad_skin", "bad value accepted");

/* 12. Brand set builder: same checks. */
const sbKeys = Object.keys(SET_CHOICES) as (keyof typeof SET_CHOICES)[];
for (const k of sbKeys) check("Set builder lists", k, JSON.stringify(A.SBOPT[k]) === JSON.stringify(SET_CHOICES[k]), `app [${A.SBOPT[k]}] vs server [${SET_CHOICES[k]}]`);
const goodSet = (over: Record<string, string>) => ({ kind: "set", name: "Test set", style: "minimal", brandColour: "#7A1F2B", notes: "", ...A.SBPRE.minimal, ...over });
for (const [style, pre] of Object.entries(A.SBPRE)) {
  const r = parseAnySpec(goodSet({ style, ...pre }));
  check("Set builder presets", style, typeof r !== "string", `rejected: ${r}`);
}
for (const k of sbKeys) for (const v of (A.SBOPT[k] || [])) {
  const r = parseAnySpec(goodSet({ [k]: v }));
  if (typeof r === "string") { check("Set builder", `${k}: ${v}`, false, `server rejected: ${r}`); continue; }
  const p = setPrompt(r.spec as SetSpec, 0);
  const want = k === "surfaceColour" && v === "Brand colour" ? "#7A1F2B" : k === "props" && v === "No props" ? "No props" : v;
  check("Set builder", `${k}: ${v}`, has(p, want), `"${want}" not in prompt`);
}
check("Set builder safety", "set is empty (no jewellery)", has(setPrompt((parseAnySpec(goodSet({})) as { spec: SetSpec }).spec, 0), "NO jewellery"), "empty-set rule missing");
check("Set builder safety", "reflections only on glossy surfaces", has(setPrompt((parseAnySpec(goodSet({})) as { spec: SetSpec }).spec, 0), "Reflections only on glossy"), "reflection rule missing");

/* 13. Design a new piece: sources, type, metal, stone, style, detail. */
const appDesign: Record<string, string[]> = { source: Object.keys(A.DSRC as object), category: A.CATS.map((c) => c[0]), metal: A.METALS.map((m) => m[0] as string), stone: A.STONES, detail: A.DDETAIL as string[] };
for (const k of Object.keys(DESIGN_CHOICES)) check("Design lists", k, JSON.stringify(appDesign[k]) === JSON.stringify((DESIGN_CHOICES as Record<string, readonly string[]>)[k]), `app [${appDesign[k]}] vs server [${(DESIGN_CHOICES as Record<string, readonly string[]>)[k]}]`);
check("Design lists", "nature: what to take", JSON.stringify(A.DTAKE) === JSON.stringify(NATURE_TAKE), "lists differ");
const goodDesign = (over: Record<string, unknown>) => ({ kind: "design", name: "Lotus", style: "minimal", source: "prompt", category: "Pendants", metal: "Rose gold", stone: "Sapphire", detail: "Balanced", take: [], prompt: "A lotus pendant with a pink sapphire centre", notes: "", ...over });
const SRC_WANT: Record<string, string> = { sketch: "hand-drawn sketch", nature: "nature photo used as inspiration", doodle: "rough doodle", prompt: "lotus pendant with a pink sapphire" };
const MAKE_WANT: Record<string, string> = { Rings: "1.6 mm", Earrings: "8 g", Necklaces: "clasp", Pendants: "bail", Bracelets: "clasp", Bangles: "inner diameter", Watches: "crown" };
for (const [k, list] of Object.entries(DESIGN_CHOICES)) for (const v of list) {
  const r = parseAnySpec(goodDesign({ [k]: v }));
  if (typeof r === "string") { check("Design", `${k}: ${v}`, false, `server rejected: ${r}`); continue; }
  const p = designPrompt(r.spec as DesignSpec, 0);
  const want = k === "source" ? SRC_WANT[v] : k === "category" ? MAKE_WANT[v] : k === "detail" ? ({ Minimal: "minimal and clean", Balanced: "balanced detail", Ornate: "ornate and intricate" } as Record<string, string>)[v] : v;
  check("Design", `${k}: ${v}`, has(p, want), `"${want}" not in prompt`);
}
for (const style of Object.keys(STYLES)) { const r = parseAnySpec(goodDesign({ style })); check("Design", `style: ${style}`, typeof r !== "string" && has(designPrompt((r as { spec: DesignSpec }).spec, 0), STYLES[style].label), "style missing"); }
for (const t of NATURE_TAKE) { const r = parseAnySpec(goodDesign({ source: "nature", take: [t] })); check("Design", `nature: take ${t}`, typeof r !== "string" && has(designPrompt((r as { spec: DesignSpec }).spec, 0), `inspired by its ${t.toLowerCase()}`), "take missing"); }
check("Design safety", "AI prompt needs words", parseAnySpec(goodDesign({ prompt: "" })) === "missing_prompt", "empty prompt accepted");
check("Design safety", "CAD-style render on white", has(designPrompt((parseAnySpec(goodDesign({})) as { spec: DesignSpec }).spec, 0), "CAD-style", "pure white background"), "render rule missing");
check("Design safety", "manufacturable", has(designPrompt((parseAnySpec(goodDesign({})) as { spec: DesignSpec }).spec, 0), "manufacturable"), "manufacturable rule missing");
check("Design in shoot", "saved design becomes the CAD", /S\.mode === "cad" && S\.designId/.test(bridge) && /m\.kind === "design"/.test(route), "design not wired into CAD shoots");

/* ---------- report ---------- */
const groups = [...new Set(rows.map((r) => r.group))];
const passed = rows.filter((r) => r.pass).length;
const out = path.join(root, "test-report");
mkdirSync(out, { recursive: true });
const md = [`# Option audit\n`, `**${passed} of ${rows.length} options pass** (${((passed / rows.length) * 100).toFixed(1)}%). Run: ${new Date().toISOString()}\n`,
  "| Group | Options | Pass | Fail |", "|---|---|---|---|",
  ...groups.map((g) => { const r = rows.filter((x) => x.group === g); const f = r.filter((x) => !x.pass).length; return `| ${g} | ${r.length} | ${r.length - f} | ${f || ""} |`; }),
  "", "## Failures", "", ...(rows.some((r) => !r.pass) ? rows.filter((r) => !r.pass).map((r) => `- **${r.group} / ${r.option}**: ${r.detail}`) : ["None."]),
  "", "## Every option checked", "", ...groups.flatMap((g) => [`### ${g}`, ...rows.filter((r) => r.group === g).map((r) => `- ${r.pass ? "✅" : "❌"} ${r.option}`), ""])];
writeFileSync(path.join(out, "options.md"), md.join("\n"));
writeFileSync(path.join(out, "options.json"), JSON.stringify(rows, null, 1));
for (const g of groups) {
  const r = rows.filter((x) => x.group === g), f = r.filter((x) => !x.pass);
  console.log(`${f.length ? "✗" : "✓"} ${g.padEnd(28)} ${r.length - f.length}/${r.length}`);
  for (const x of f) console.log(`    ✗ ${x.option}: ${x.detail}`);
}
console.log(`\n${passed} of ${rows.length} options pass. Report: test-report/options.md`);
process.exit(passed === rows.length ? 0 : 1);
