// Brand kit and saved looks: what keeps a brand's photos consistent from shoot to shoot.
//  - Brand kit: the brand's fixed look (colours, style, light, filter, camera, set, model, house rules).
//    Locked fields are enforced on the server, so a shoot can never drift from them.
//  - Saved look: every setting of a shoot the brand liked, reused in one tap.
//  - Seed: each brand kit and each look gets a fixed seed, so the image model starts from the same point.
//  - Pinned reference: an approved photo the brand pinned is sent with every shoot as a style reference.
// No AI model gives a 100% identical photo every time. These steps keep the drift small.
import crypto from "crypto";
import { LIGHTS, GRADES, FRAMES, BRAND_USE, POSES, palette, GenOptions } from "./prompt";
import { STYLES } from "./modelBuilder";
import { libSet } from "./sets";

export const RATIOS = ["3:4", "1:1", "4:5", "9:16", "16:9"];
export const RESES = ["1K", "2K", "4K"];
/** Fields a brand can lock. A locked field overrides whatever a single shoot sends. */
export const LOCKABLE = ["colours", "light", "grade", "frame", "ratio", "setId", "modelId"] as const;

export type Kit = {
  name: string; colours: string[]; brandUse: string; style: string; light: string; grade: string; frame: string;
  ratio: string; res: string; setId: string | null; modelId: string | null; rules: string; locks: string[];
  refJobId: string | null; version: number;
};

const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "");
const pick = (v: unknown, ok: Record<string, unknown> | readonly string[], d: string) => {
  const s = typeof v === "string" ? v : "";
  return (Array.isArray(ok) ? ok.includes(s) : Object.prototype.hasOwnProperty.call(ok, s)) ? s : d;
};
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

export const DEFAULT_KIT: Kit = {
  name: "", colours: [], brandUse: "accent", style: "minimal", light: "softbox", grade: "natural", frame: "portrait",
  ratio: "3:4", res: "2K", setId: null, modelId: null, rules: "", locks: [], refJobId: null, version: 0,
};

/** Cleans a brand kit sent by the app. Anything unknown falls back to the default. */
export function parseKit(x: unknown, prev?: Kit | null): Kit {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  return {
    name: str(o.name, 60),
    colours: palette(o.colours),
    brandUse: pick(o.brandUse, BRAND_USE, "accent"),
    style: pick(o.style, STYLES, "minimal"),
    light: pick(o.light, LIGHTS, "softbox"),
    grade: pick(o.grade, GRADES, "natural"),
    frame: pick(o.frame, FRAMES, "portrait"),
    ratio: pick(o.ratio, RATIOS, "3:4"),
    res: pick(o.res, RESES, "2K"),
    setId: libSet(o.setId) ? String(o.setId) : null,
    modelId: uuid(o.modelId),
    rules: str(o.rules, 300),
    locks: Array.isArray(o.locks) ? [...new Set(o.locks.filter((k): k is string => (LOCKABLE as readonly string[]).includes(k as string)))] : [],
    refJobId: uuid(o.refJobId),
    version: (prev?.version ?? 0) + 1,
  };
}

/** The settings a saved look keeps. Same whitelists as a shoot. */
export function parseLook(x: unknown): { name: string; settings: Record<string, unknown>; refJobId: string | null } | string {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const s = (o.settings && typeof o.settings === "object" ? o.settings : {}) as Record<string, unknown>;
  const name = str(o.name, 40);
  if (!name) return "missing_name";
  const mode = pick(s.mode, ["model", "product", "cad"], "");
  if (!mode) return "bad_mode";
  const scene = s.scene && typeof s.scene === "object" ? { name: str((s.scene as Record<string, unknown>).name, 60), d: str((s.scene as Record<string, unknown>).d, 120) } : null;
  return {
    name,
    refJobId: uuid(o.refJobId),
    settings: {
      mode, category: str(s.category, 40), light: pick(s.light, LIGHTS, "softbox"), grade: pick(s.grade, GRADES, "natural"),
      frame: pick(s.frame, FRAMES, "portrait"), pose: pick(s.pose, POSES, "auto"), ratio: pick(s.ratio, RATIOS, "3:4"), res: pick(s.res, RESES, "2K"),
      brands: palette(s.brands), brandUse: pick(s.brandUse, BRAND_USE, "accent"), brief: str(s.brief, 400), scene: scene?.name ? scene : null,
      setId: libSet(s.setId) ? String(s.setId) : null, modelId: uuid(s.modelId), pickId: str(s.pickId, 20), pickName: str(s.pickName, 60),
    },
  };
}

/** A fixed 31-bit seed from the user and what is being kept the same. */
export function seedFor(...parts: (string | number | null | undefined)[]): number {
  return crypto.createHash("sha256").update(parts.map((p) => String(p ?? "")).join("|")).digest().readUInt32BE(0) & 0x7fffffff;
}

/** The brand's house style in words. The same words go into every shoot, so the look stays put. */
export function houseStyle(k: Kit): string {
  const st = STYLES[k.style];
  return [`${st.label}: ${st.direction}`, k.rules ? `House rules: ${k.rules}` : ""].filter(Boolean).join(". ");
}

/** Applies the kit to one shoot's options. Locked fields always win. */
export function applyKit(o: GenOptions, k: Kit): { opts: GenOptions; ratio?: string; setId?: string; modelId?: string } {
  const L = new Set(k.locks), out: GenOptions = { ...o, house: houseStyle(k) };
  if (L.has("colours") && k.colours.length) { out.brands = k.colours; out.brand = k.colours[0]; out.brandUse = k.brandUse; }
  if (L.has("light")) out.light = k.light;
  if (L.has("grade")) out.grade = k.grade;
  if (L.has("frame")) out.frame = k.frame;
  return { opts: out, ratio: L.has("ratio") ? k.ratio : undefined, setId: L.has("setId") && k.setId ? k.setId : undefined, modelId: L.has("modelId") && k.modelId ? k.modelId : undefined };
}
