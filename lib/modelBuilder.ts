// Brand model builder: turns a jeweller's brand style and casting choices into
// a fictional model, shot as a clean casting portrait that later photoshoots reuse.
import { store, BrandModel } from "./store";
import { getProvider } from "./providers";
import { MODEL_OPTIONS } from "./pricing";
import { palette } from "./prompt";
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
  ethnicity: ["North Indian", "South Indian", "East Indian", "Northeast Indian", "West Indian", "Middle Eastern", "East Asian", "Southeast Asian", "African", "European", "Latin American", "Mixed heritage"],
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
  name: string; style: string; brandColour: string | null; brandColours?: string[]; outfitColour: string; notes: string;
} & { [K in keyof typeof CHOICES]: string };

const COLOURS = ["Brand colour", "Ivory", "Black", "Deep maroon", "Emerald", "Royal blue", "Blush", "Champagne gold", "Navy", "Pastel"];
export const OUTFIT_COLOURS = COLOURS;

/* ------------------------------ brand sets ------------------------------ */
/** Product-shot sets a jewellery stylist would build. Every choice is a whitelist. */
export const SET_CHOICES = {
  surface: ["Velvet", "Marble", "Silk", "Raw stone", "Polished wood", "Sand", "Linen", "Leather", "Acrylic mirror", "Terrazzo"],
  surfaceColour: ["Brand colour", "Ivory", "Black", "Deep maroon", "Emerald", "Royal blue", "Blush", "Champagne gold", "Navy", "Beige", "Grey"],
  display: ["Flat lay", "Neck bust", "Earring stand", "Ring holder", "Bangle stand", "Watch pillow", "Stone pedestal", "Jewellery box", "Tray"],
  props: ["No props", "Fresh flowers", "Dried flowers and leaves", "Fabric drape", "Pearls and shells", "Stones and pebbles", "Gift box and ribbon", "Diyas and marigold"],
  backdrop: ["Seamless", "Textured plaster wall", "Arch", "Soft gradient", "Window light with shadows"],
  light: ["Soft daylight", "Studio softbox", "Dramatic spotlight", "Golden hour", "Window shadow"],
  angle: ["Front, eye level", "45 degrees from above", "Top down"],
} as const;

export type SetSpec = { name: string; style: string; brandColour: string | null; brandColours?: string[]; notes: string } & { [K in keyof typeof SET_CHOICES]: string };

const SET_VARIANTS = ["", "Arrange the composition differently: shift the display off-centre.", "Use a different arrangement of props and a slightly different camera distance.", "Try a fresh layout with different negative space."];

/** Brand colours after the main one. */
const extra = (s: { brandColour: string | null; brandColours?: string[] }) => palette(s.brandColours, s.brandColour).slice(1);

export function setPrompt(s: SetSpec, n: number): string {
  const st = STYLES[s.style];
  const colour = s.surfaceColour === "Brand colour" ? (s.brandColour ? `the brand colour ${s.brandColour}` : "ivory") : s.surfaceColour.toLowerCase();
  const L = [
    "Create a photorealistic, empty product-photography set for a fine-jewellery brand. It is a backdrop only: there is NO jewellery in the image.",
    `Brand style: ${st.label}, ${st.direction}.`,
    `Surface: ${s.surface.toLowerCase()} in ${colour}, with true material texture.`,
    `Display: an empty ${s.display.toLowerCase()} placed where a jewellery piece will go later, clear and unobstructed, sized for real jewellery.`,
    s.props === "No props" ? "No props. Keep the set clean." : `Props: ${s.props.toLowerCase()}, kept small, soft and to the sides so they never compete with the jewellery spot.`,
    `Backdrop: ${s.backdrop.toLowerCase()}${s.brandColour ? `, harmonised with the brand colour ${s.brandColour}` : ""}.`,
    ...(extra(s).length ? [`Supporting brand colours ${extra(s).join(", ")}: use them only in small touches, such as ${s.props === "No props" ? "a fabric edge or soft light tint" : "the props, ribbon or fabric"}.`] : []),
    `Light: ${s.light.toLowerCase()}. Reflections only on glossy surfaces, natural contact shadows, nothing floating.`,
    `Camera: ${s.angle.toLowerCase()}, 100mm macro product lens, shallow but readable depth of field.`,
    "No people, no hands, no text, logos or watermark.",
  ];
  if (s.notes) L.push(`Extra notes from the brand: ${s.notes}`);
  if (SET_VARIANTS[n]) L.push(SET_VARIANTS[n]);
  return L.join("\n");
}
export function setLook(s: SetSpec): string {
  return `${STYLES[s.style].label} set: ${s.surface.toLowerCase()} surface, ${s.display.toLowerCase()}, ${s.light.toLowerCase()}`;
}

/* ------------------------------ new designs ------------------------------ */
/** Design a new piece from a sketch, a nature photo, a doodle or a text prompt. */
export const DESIGN_CHOICES = {
  source: ["sketch", "nature", "doodle", "prompt"],
  category: ["Necklaces", "Earrings", "Rings", "Bracelets", "Bangles", "Pendants", "Watches"],
  metal: ["Yellow gold", "Rose gold", "White gold", "Silver", "Platinum"],
  stone: ["Diamond", "Ruby", "Emerald", "Sapphire", "Pearl", "Polki", "No stones"],
  detail: ["Minimal", "Balanced", "Ornate"],
} as const;
export const NATURE_TAKE = ["Shape", "Pattern", "Colours"];

export type DesignSpec = { name: string; style: string; prompt: string; notes: string; take: string[]; inputKey?: string } & { [K in keyof typeof DESIGN_CHOICES]: string };

const SOURCE_TEXT: Record<string, (piece: string, take: string[]) => string> = {
  sketch: (p) => `Image 1 is the designer's hand-drawn sketch of a ${p}. Follow its outline, motifs, proportions and layout faithfully. Only clean up the lines and turn the drawing into real, manufacturable metalwork and stone settings. Do not add elements that are not in the sketch.`,
  doodle: (p) => `Image 1 is a rough doodle of a ${p}. Understand what the person meant, keep its main shape and idea, and turn it into a refined, manufacturable fine-jewellery design.`,
  nature: (p, take) => `Image 1 is a nature photo used as inspiration. Design a ${p} inspired by its ${take.length ? take.map((t) => t.toLowerCase()).join(", ") : "shape, pattern and colours"}. Stylise it into elegant jewellery; do not copy the photo literally and do not include the photo itself.`,
  prompt: (p) => `Design a new ${p} from the brief below.`,
};
const DETAIL: Record<string, string> = {
  Minimal: "minimal and clean, few elements, smooth surfaces",
  Balanced: "balanced detail, refined and wearable",
  Ornate: "ornate and intricate, with fine filigree, milgrain and layered detail",
};
const MAKE: Record<string, string> = {
  Rings: "ring shank at least 1.6 mm thick, comfortable inner band, stones in secure prong, bezel or channel settings",
  Earrings: "light enough to wear (about 8 g or less each), with a proper post, hook or lever-back fitting",
  Necklaces: "real links, joints and a clasp so it drapes naturally around a neck",
  Pendants: "a proper bail for the chain and a balanced centre of gravity so it hangs straight",
  Bracelets: "real links or hinges and a secure clasp",
  Bangles: "a round or oval form sized for a wrist (about 60 to 65 mm inner diameter), with an opening or hinge if needed",
  Watches: "a real watch case, dial, crown and strap or bracelet links",
};
const STONE_SET: Record<string, string> = {
  Pearl: "pearls on cups and pegs, never prongs",
  Polki: "polki as flat-cut uncut diamonds in closed, foil-backed kundan settings",
  "No stones": "no stones; the metalwork, texture and finish carry the design",
};

export function designPrompt(s: DesignSpec, n: number): string {
  const piece = s.category.toLowerCase().replace(/(ch|sh|x)es$/, "$1").replace(/s$/, "");
  const st = STYLES[s.style];
  const L = [
    SOURCE_TEXT[s.source](piece, s.take),
    `Brand style: ${st.label}, ${st.direction}. Detail level: ${DETAIL[s.detail]}.`,
    `Metal: ${s.metal}. Main stone: ${s.stone}${STONE_SET[s.stone] ? ` (${STONE_SET[s.stone]})` : ", in real, secure settings at true-to-life sizes"}.`,
    `It must be manufacturable by a jeweller: ${MAKE[s.category]}. Correct real-world scale and symmetry unless the design is meant to be asymmetric.`,
    "Show it as a clean CAD-style jewellery render: the whole piece on a pure white background, three-quarter front view, soft even studio light, crisp edges, true metal colour.",
    "Only the jewellery: no hands, people, packaging, props, text, logos or watermark.",
  ];
  if (s.prompt) L.push(`Brief: ${s.prompt}`);
  if (s.notes) L.push(`Extra notes: ${s.notes}`);
  if (SET_VARIANTS[n]) L.push(["", "Give this option a clearly different interpretation of the idea.", "Explore a bolder version of the idea.", "Explore a more delicate version of the idea."][n]);
  return L.join("\n");
}

function parseDesignSpec(x: Record<string, unknown>): DesignSpec | string {
  const name = typeof x.name === "string" ? x.name.trim().replace(/[<>]/g, "").slice(0, 40) : "";
  if (!name) return "missing_name";
  if (typeof x.style !== "string" || !STYLES[x.style]) return "bad_style";
  const out: Record<string, string> = {};
  for (const [k, list] of Object.entries(DESIGN_CHOICES)) {
    const v = x[k];
    if (typeof v !== "string" || !(list as readonly string[]).includes(v)) return "bad_" + k;
    out[k] = v;
  }
  const prompt = typeof x.prompt === "string" ? x.prompt.replace(/\s+/g, " ").trim().slice(0, 500) : "";
  if (out.source === "prompt" && prompt.length < 8) return "missing_prompt";
  const notes = typeof x.notes === "string" ? x.notes.replace(/\s+/g, " ").trim().slice(0, 300) : "";
  const take = Array.isArray(x.take) ? x.take.filter((t): t is string => typeof t === "string" && NATURE_TAKE.includes(t)) : [];
  return { name, style: x.style, prompt, notes, take, ...out } as DesignSpec;
}

/** Validates input from the app. Returns a clean spec or an error code. */
export function parseAnySpec(b: unknown): { kind: "model" | "set" | "design"; spec: ModelSpec | SetSpec | DesignSpec } | string {
  const x = (b || {}) as Record<string, unknown>;
  if (x.kind === "design") { const s = parseDesignSpec(x); return typeof s === "string" ? s : { kind: "design", spec: s }; }
  if (x.kind === "set") { const s = parseSetSpec(x); return typeof s === "string" ? s : { kind: "set", spec: s }; }
  const s = parseSpec(x); return typeof s === "string" ? s : { kind: "model", spec: s };
}
function parseSetSpec(x: Record<string, unknown>): SetSpec | string {
  const name = typeof x.name === "string" ? x.name.trim().replace(/[<>]/g, "").slice(0, 40) : "";
  if (!name) return "missing_name";
  if (typeof x.style !== "string" || !STYLES[x.style]) return "bad_style";
  const out: Record<string, string> = {};
  for (const [k, list] of Object.entries(SET_CHOICES)) {
    const v = x[k];
    if (typeof v !== "string" || !(list as readonly string[]).includes(v)) return "bad_" + k;
    out[k] = v;
  }
  const brandColours = palette(x.brandColours, x.brandColour);
  const brandColour = brandColours[0] ?? null;
  const notes = typeof x.notes === "string" ? x.notes.replace(/\s+/g, " ").trim().slice(0, 300) : "";
  return { name, style: x.style, brandColour, brandColours, notes, ...out } as SetSpec;
}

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
  const brandColours = palette(x.brandColours, x.brandColour);
  const brandColour = brandColours[0] ?? null;
  const outfitColour = typeof x.outfitColour === "string" && COLOURS.includes(x.outfitColour) ? x.outfitColour : "Ivory";
  const notes = typeof x.notes === "string" ? x.notes.replace(/\s+/g, " ").trim().slice(0, 300) : "";
  if (/look(s)? like|lookalike|celebrity|actress|actor|resembl/i.test(notes)) return "no_real_people";
  return { name, style: x.style, brandColour, brandColours, outfitColour, notes, ...out } as ModelSpec;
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
    `Model: ${s.gender.toLowerCase()} of ${s.ethnicity} ethnicity and natural features, age ${s.age}, ${s.skin.toLowerCase()} skin tone with natural, true-to-life skin texture, ${s.face.toLowerCase()} face shape.`,
    `Hair: ${s.hair.toLowerCase()}, ${s.hairColour.toLowerCase()}. ${man ? "Grooming" : "Makeup"}: ${s.makeup.toLowerCase()}. Expression: ${s.expression.toLowerCase()}.`,
    `Wardrobe: ${s.outfit.toLowerCase()} in ${colour}, ${s.neckline.toLowerCase()} neckline. Plain fabric near the neck and hands, no busy prints or embroidery that would fight with jewellery.`,
    ...(extra(s).length ? [`Supporting brand colours ${extra(s).join(", ")}: use them only as subtle accents, such as a trim, a dupatta edge or a soft tint in the backdrop, never on the skin.`] : []),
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
  return `${STYLES[s.style].label} model of ${s.ethnicity} ethnicity, ${s.hair.toLowerCase()}, ${s.makeup.toLowerCase()} ${s.gender === "Man" ? "grooming" : "makeup"}, ${s.outfit.toLowerCase()}`;
}

/** Generates the casting options in parallel. Refunds if none come back. */
export async function runModelBuild(id: string, cost: number) {
  const m = await store.getModel(id);
  if (!m || m.status !== "creating") return;
  const provider = getProvider();
  const spec = m.spec as ModelSpec;
  const images: InImage[] = [];
  const inputKey = (m.spec as DesignSpec).inputKey;
  if (m.kind === "design" && inputKey) images.push({ mime: inputKey.endsWith(".png") ? "image/png" : "image/jpeg", data: await store.getFile("inputs", inputKey) });
  const promptFor = (n: number) => m.kind === "set" ? setPrompt(m.spec as SetSpec, n) : m.kind === "design" ? designPrompt(m.spec as DesignSpec, n) : modelPrompt(spec, n);
  const results = await Promise.allSettled(
    Array.from({ length: MODEL_OPTIONS }, (_, n) =>
      provider.generate({ prompt: promptFor(n), images, ratio: m.kind === "design" ? "1:1" : "3:4", res: "1K" }),
    ),
  );
  const keys: string[] = [];
  for (const [n, r] of results.entries()) {
    if (r.status !== "fulfilled") { console.error(`model ${id} option ${n} failed`, r.reason); continue; }
    const ext = r.value.mime.includes("png") ? "png" : r.value.mime.includes("webp") ? "webp" : "jpg";
    const key = `${m.user_id}/${m.kind === "set" ? "sets" : m.kind === "design" ? "designs" : "models"}/${id}/option-${n + 1}.${ext}`;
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
    id: m.id, kind: m.kind || "model", name: m.name, status: m.status, spec: m.spec, created_at: m.created_at,
    options: urls, chosen: m.chosen, portrait: m.chosen != null && urls[m.chosen] ? urls[m.chosen] : null,
    error: m.status === "failed" ? "generation_failed" : null,
  };
}
