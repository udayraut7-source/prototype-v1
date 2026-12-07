// Brand model builder: turns a jeweller's brand style and casting choices into
// a fictional model, shot as a clean casting portrait that later photoshoots reuse.
import { store, BrandModel } from "./store";
import { getProvider } from "./providers";
import { MODEL_OPTIONS } from "./pricing";
import type { InImage } from "./providers/types";

/** Brand styles with the casting direction a jewellery art director would give. */
export const STYLES: Record<string, { label: string; direction: string; backdrop: string }> = {
  heritage: { label: "Heritage luxury", direction: "royal, timeless Indian heritage; rich silks, temple-jewellery mood, regal poise", backdrop: "warm antique ivory" },
  bridal: { label: "Bridal couture", direction: "bridal couture; romantic, radiant, celebratory, a bride on her wedding day", backdrop: "soft blush" },
  festive: { label: "Festive", direction: "festive celebration; joyful, warm, jewel-toned, Diwali and wedding-guest energy", backdrop: "warm champagne" },
  minimal: { label: "Modern minimal", direction: "modern minimal fine jewellery; clean lines, understated, quietly luxurious", backdrop: "pale warm grey" },
  everyday: { label: "Everyday fine", direction: "everyday fine jewellery; natural, relatable, working professional, effortless", backdrop: "soft beige" },
  editorial: { label: "Editorial high fashion", direction: "high-fashion editorial; sculptural, bold, magazine-cover attitude", backdrop: "deep charcoal" },
};

/** Every choice is a whitelist, so nothing free-form reaches the prompt except the short note. */
export const CHOICES = {
  gender: ["Woman", "Man"],
  age: ["18–24", "25–34", "35–44", "45+"],
  skin: ["Fair", "Light wheatish", "Wheatish", "Medium brown", "Dusky", "Deep brown"],
  face: ["Oval", "Round", "Heart", "Angular"],
  hair: ["Sleek low bun", "Braided bun with flowers", "Soft waves tucked behind ears", "Sleek high ponytail", "Long side braid", "Short textured crop", "Slicked back", "Neat side part"],
  hairColour: ["Natural black", "Dark brown", "Soft brown highlights", "Salt and pepper"],
  makeup: ["Natural, no-makeup look", "Soft glam", "Bridal", "Bold editorial", "Clean groomed"],
  expression: ["Soft smile", "Serene", "Confident"],
  outfit: ["Silk saree", "Kanjeevaram saree", "Lehenga choli", "Anarkali", "Indo-western drape", "Evening gown", "Minimal satin top", "Tailored blazer", "Sherwani", "Bandhgala", "Kurta"],
  neckline: ["Deep V", "Off-shoulder", "Boat neck", "Sweetheart", "High neck", "Open collar"],
  nails: ["Nude", "Soft pink", "Classic red", "French", "Natural short"],
  madeFor: ["Neck and ears", "Hands and wrists", "All jewellery"],
} as const;

export type ModelSpec = {
  name: string; style: string; brandColour: string | null; outfitColour: string; notes: string;
} & { [K in keyof typeof CHOICES]: string };

const COLOURS = ["Brand colour", "Ivory", "Black", "Deep maroon", "Emerald", "Royal blue", "Blush", "Champagne gold", "Navy", "Pastel"];
export const OUTFIT_COLOURS = COLOURS;

/** Validates input from the app. Returns a clean spec or an error code. */
export function parseSpec(b: unknown): ModelSpec | string {
  const x = (b || {}) as Record<string, unknown>;
  const name = typeof x.name === "string" ? x.name.trim().replace(/[<>]/g, "").slice(0, 40) : "";
  if (!name) return "missing_name";
  if (typeof x.style !== "string" || !STYLES[x.style]) return "bad_style";
  const out: Record<string, string> = {};
  for (const [k, list] of Object.entries(CHOICES)) {
    const v = x[k];
    if (typeof v !== "string" || !(list as readonly string[]).includes(v)) return "bad_" + k;
    out[k] = v;
  }
  const brandColour = typeof x.brandColour === "string" && /^#[0-9A-F]{6}$/i.test(x.brandColour) ? x.brandColour.toUpperCase() : null;
  const outfitColour = typeof x.outfitColour === "string" && COLOURS.includes(x.outfitColour) ? x.outfitColour : "Ivory";
  const notes = typeof x.notes === "string" ? x.notes.replace(/\s+/g, " ").trim().slice(0, 300) : "";
  if (/look(s)? like|lookalike|celebrity|actress|actor|resembl/i.test(notes)) return "no_real_people";
  return { name, style: x.style, brandColour, outfitColour, notes, ...out } as ModelSpec;
}

const FRAMING: Record<string, string> = {
  "Neck and ears": "Head-and-shoulders to mid-chest. Both ears clearly visible, hair kept fully off the ears, neck and collarbones so earrings and necklaces can be placed later.",
  "Hands and wrists": "Waist-up portrait with one hand raised softly near the jaw and the other resting at the collarbone, fingers relaxed and slightly apart, wrists and every finger clearly visible.",
  "All jewellery": "Chest-up portrait, both ears visible, neck and collarbones clear, one hand raised gently near the jaw with fingers and wrist clearly visible.",
};
const VARIANTS = [
  "",
  "Make this person clearly different from a typical first casting choice: different bone structure and eye shape.",
  "Give this person a distinct face: different nose, brow and lip shape from the usual choice.",
  "Cast a distinctive, memorable face with unique features, still matching the brief.",
];

/** The casting-portrait prompt. Knowledge of jewellery shoots is baked in here. */
export function modelPrompt(s: ModelSpec, n: number): string {
  const st = STYLES[s.style];
  const man = s.gender === "Man";
  const colour = s.outfitColour === "Brand colour" && s.brandColour ? `the brand colour ${s.brandColour}` : s.outfitColour === "Brand colour" ? "ivory" : s.outfitColour.toLowerCase();
  const backdrop = s.brandColour ? `a soft, desaturated tint of the brand colour ${s.brandColour}` : st.backdrop;
  const L = [
    "Create a photorealistic casting portrait of a fictional adult fashion model for a fine-jewellery brand.",
    "This person is entirely invented. They must not resemble any real person, celebrity or public figure.",
    `Brand style: ${st.label}, ${st.direction}.`,
    `Model: ${s.gender.toLowerCase()}, age ${s.age}, ${s.skin.toLowerCase()} skin tone with natural, true-to-life skin texture, ${s.face.toLowerCase()} face shape.`,
    `Hair: ${s.hair.toLowerCase()}, ${s.hairColour.toLowerCase()}. ${man ? "Grooming" : "Makeup"}: ${s.makeup.toLowerCase()}. Expression: ${s.expression.toLowerCase()}.`,
    `Wardrobe: ${s.outfit.toLowerCase()} in ${colour}, ${s.neckline.toLowerCase()} neckline. Plain fabric near the neck and hands, no busy prints or embroidery that would fight with jewellery.`,
    man ? "Nails: clean and short." : `Nails: ${s.nails.toLowerCase()}, neat and short enough that rings read clearly.`,
    "The model wears NO jewellery at all: no earrings, necklace, nose pin, rings, bangles, bracelets or watch. Jewellery is added later.",
    `Framing: ${FRAMING[s.madeFor]}`,
    `Light and camera: 85mm portrait lens at eye level, soft large key light with gentle fill and a subtle rim, seamless backdrop in ${backdrop}. Even, flattering light on skin so metal and stones will read well later.`,
    "Real skin pores and fine hair detail, no plastic retouching, natural proportions, correct hands with five fingers. No text, logos or watermark.",
  ];
  if (s.notes) L.push(`Extra notes from the brand: ${s.notes}`);
  if (VARIANTS[n]) L.push(VARIANTS[n]);
  return L.join("\n");
}

/** Short description reused in photoshoot prompts so the model stays on-brand. */
export function modelLook(s: ModelSpec): string {
  return `${STYLES[s.style].label} model, ${s.hair.toLowerCase()}, ${s.makeup.toLowerCase()} ${s.gender === "Man" ? "grooming" : "makeup"}, ${s.outfit.toLowerCase()}`;
}

/** Generates the casting options in parallel. Refunds if none come back. */
export async function runModelBuild(id: string, cost: number) {
  const m = await store.getModel(id);
  if (!m || m.status !== "creating") return;
  const provider = getProvider();
  const spec = m.spec as ModelSpec;
  const results = await Promise.allSettled(
    Array.from({ length: MODEL_OPTIONS }, (_, n) =>
      provider.generate({ prompt: modelPrompt(spec, n), images: [] as InImage[], ratio: "3:4", res: "1K" }),
    ),
  );
  const keys: string[] = [];
  for (const [n, r] of results.entries()) {
    if (r.status !== "fulfilled") { console.error(`model ${id} option ${n} failed`, r.reason); continue; }
    const ext = r.value.mime.includes("png") ? "png" : r.value.mime.includes("webp") ? "webp" : "jpg";
    const key = `${m.user_id}/models/${id}/option-${n + 1}.${ext}`;
    await store.putFile("outputs", key, r.value.data, r.value.mime);
    keys.push(key);
  }
  if (!keys.length) {
    await store.updateModel(id, { status: "failed", error: "generation_failed" });
    await store.addCredits(m.user_id, cost, "refund", id).catch((e) => console.error("model refund failed", id, e));
    return;
  }
  await store.updateModel(id, { status: "ready", options: keys });
}

export async function modelView(m: BrandModel) {
  const urls = await Promise.all(m.options.map((k) => store.fileUrl("outputs", k)));
  return {
    id: m.id, name: m.name, status: m.status, spec: m.spec, created_at: m.created_at,
    options: urls, chosen: m.chosen, portrait: m.chosen != null && urls[m.chosen] ? urls[m.chosen] : null,
    error: m.status === "failed" ? "generation_failed" : null,
  };
}
