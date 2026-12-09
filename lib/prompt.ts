// Turns the choices the jeweller made in the app into one clear instruction for the image model.
// The first rule is always: do not change the jewellery.

export const LIGHTS: Record<string, string> = {
  softbox: "even, flattering studio softbox light",
  daylight: "soft natural window daylight",
  golden: "warm golden-hour sunlight with a gentle sun flare",
  rim: "rim lighting that makes the edges glow",
  candle: "warm, intimate festive candle glow",
  lowkey: "dramatic low-key light with deep shadows",
  neon: "cool night-city light with blue and magenta accents",
};
export const GRADES: Record<string, string> = {
  natural: "natural, true-to-life colour",
  cinema: "cinematic colour grade with gentle vignette",
  warm: "warm film colour grade",
  cool: "cool editorial colour grade",
  matte: "soft matte colour grade",
  rich: "rich, saturated jewel tones",
  mono: "elegant black and white",
};
export const FRAMES: Record<string, string> = {
  close: "close-up framing on the jewellery",
  portrait: "portrait framing from the shoulders up",
  half: "half-body framing",
};
/** How the model poses. "auto" lets the AI choose the pose that shows the jewellery best. */
export const POSES: Record<string, string> = {
  straight: "facing the camera straight on, calm and poised",
  three: "a three-quarter turn of the head and shoulders toward the camera",
  shoulder: "looking back over the shoulder",
  candid: "a candid, natural moment with a soft smile",
  seated: "seated, leaning slightly forward, relaxed",
  profile: "a clean side profile, head turned so the ear and earring face the camera",
  hair: "tucking the hair behind one ear so the earring is fully visible",
  earlobe: "fingertips lightly touching the earlobe, next to the earring",
  chinup: "chin lifted and head tilted slightly, showing the jawline and ear",
  lookdown: "eyes softly lowered, head tilted so the earring hangs freely",
  collar: "fingertips lightly touching the collarbone, beside the necklace",
  lookaway: "looking away from the camera with the neck lengthened",
  chest: "one hand resting softly on the chest, just below the necklace",
  backneck: "both hands raised behind the neck as if fastening the clasp, elbows out",
  bareshoulder: "upright posture with an open neckline and bare shoulders",
  face: "one hand resting gently near the chin or cheek, ring facing the camera",
  chinrest: "chin resting on the back of the hand, ring facing the camera",
  crossed: "hands crossed softly at the wrist in front of the body, ring facing the camera",
  handhair: "fingers running through the hair, ring clearly visible",
  handonly: "a hand-only close-up with fingers relaxed and slightly spread, ring facing the camera",
  wristup: "forearm raised with the wrist turned toward the camera",
  clasped: "hands softly clasped near the chest, wrists visible",
  armacross: "one arm resting across the body, wrist facing the camera",
  handshoulder: "one hand resting on the opposite shoulder, wrist facing the camera",
  hip: "one hand on the hip with the wrist turned outward",
  stack: "both wrists held together in front of the body, bangles stacked and facing the camera",
  cuff: "adjusting the sleeve cuff so the watch is fully visible",
  mixwaist: "a waist-up pose with one hand near the collarbone, so the neck, ears and wrist are all visible",
  mixface: "a waist-up pose with one hand raised near the face, showing the ear, neck, fingers and wrist together",
  mixthree: "a three-quarter waist-up turn with the hands relaxed in front, every piece facing the camera",
  mixseated: "seated, wide framing, hands resting together in the lap, every piece visible",
  mixhair: "a waist-up pose tucking the hair behind one ear, so the earring, necklace and wrist all show",
};

export const BRAND_USE: Record<string, string> = {
  accent: "use it for accents and props such as ribbons, flowers, fabric or the jewellery box",
  bg: "use it as the main backdrop or set colour",
  light: "add it as a soft coloured glow in the lighting",
};
const REF_USE: Record<string, string> = {
  pose: "pose", styling: "outfit and styling", env: "environment", light: "lighting",
  mood: "colour mood", bg: "background", props: "props", angle: "camera angle",
};

export type GenOptions = {
  mode: "model" | "product" | "cad";
  category?: string;            // e.g. "Necklaces"
  modelName?: string;           // library model name, or "own"
  modelTag?: string;
  ownMode?: "keep" | "place";
  modelLook?: string;           // brand model from the model builder
  setName?: string;             // product set name
  setLook?: string;             // brand set from the set builder
  scene?: { name: string; d?: string } | null;
  light?: string; grade?: string; frame?: string; pose?: string;
  pieces?: string[];
  house?: string;               // brand kit house style, the same words on every shoot            // mix and match: every category worn together, in image order
  ratio?: string; res?: string;
  brand?: string | null; brands?: string[]; brandUse?: string;
  brief?: string;
  refUse?: Record<string, number>;
  cadOut?: "product" | "model"; metal?: string; stone?: string; finish?: string;
  hasRef?: boolean; hasModelPhoto?: boolean; hasSetPhoto?: boolean;
  enh?: boolean; eo?: Record<string, number>;   // Enhance toggle and its individual fixes
};

/** Each Enhance option in the app, as an instruction. */
export const ENHANCE: Record<string, string> = {
  skin: "Retouch skin gently: even tone and texture while keeping natural pores. Never retouch the jewellery.",
  light: "Match the light on the model and jewellery to the scene's light direction, colour and softness.",
  dof: "Use a shallow depth of field: background softly blurred, the jewellery tack sharp.",
  sparkle: "Bring out the stones' natural sparkle and fire, without adding fake stars, flares or extra stones.",
  shadow: "Add a soft, realistic contact shadow, and a subtle reflection only if the surface is glossy.",
  dust: "Remove dust, lint, fingerprints and small scratches from the piece and the set.",
  polish: "Show clean, freshly polished metal with crisp highlights, without changing the metal colour.",
};

/** How a piece is displayed in a product shot, the way a jeweller would really place it. */
function display(piece: string): string {
  const p = piece.toLowerCase();
  if (/watch/.test(p)) return "wrapped around a watch pillow or standing on a watch stand, dial facing the camera";
  if (/ring/.test(p) && !/earring/.test(p)) return "standing upright in a ring holder or ring slot, or resting on its band on the surface";
  if (/earring|jhumka|stud/.test(p)) return "hanging from an earring stand or display bar by its hook or post, or lying flat on the surface; never pinned to the front of a neck bust";
  if (/choker|necklace|haar/.test(p)) return "worn on a neck bust or laid in a natural curve on the surface";
  if (/pendant/.test(p)) return "hanging on a fine chain from a neck bust or display stand, or lying flat on the surface";
  if (/bangle|bracelet|kada/.test(p)) return "standing on its edge or around a bangle stand, or lying flat on the surface";
  return "resting naturally on the surface";
}

/** Where a piece is worn, so the model wears it correctly. */
function placement(piece: string): string {
  const p = piece.toLowerCase();
  if (/watch/.test(p)) return "worn on the model's wrist, buckled to fit, with the dial facing the camera";
  if (/ring/.test(p) && !/earring/.test(p)) return "worn on the model's finger, with the hand raised gracefully near the face or chin so the ring is clearly visible";
  if (/earring|jhumka|stud/.test(p)) return "worn on the model's ear, with the hair tucked back so the earring is fully visible";
  if (/choker/.test(p)) return "worn snug around the model's neck";
  if (/necklace|pendant|haar|mangalsutra/.test(p)) return "worn around the model's neck, resting naturally on the collarbone";
  if (/bangle|bracelet|kada/.test(p)) return "worn on the model's wrist, with the arm posed so the piece is clearly visible";
  return "worn naturally where this piece is meant to be worn";
}

/** "Watches" -> "watch", "Necklaces" -> "necklace". */
/** Brand palette: up to 4 valid hex colours, main colour first, no repeats. */
export function palette(list?: unknown, main?: unknown): string[] {
  const raw = [main, ...(Array.isArray(list) ? list : [])];
  const out: string[] = [];
  for (const c of raw) if (typeof c === "string" && /^#?[0-9A-F]{6}$/i.test(c)) { const h = ("#" + c.replace("#", "")).toUpperCase(); if (!out.includes(h)) out.push(h); }
  return out.slice(0, 4);
}

/** Mix and match: 2 to 4 clean category names, only on a model shot. */
export function pieceList(list?: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list.filter((x) => typeof x === "string" && x.trim()).map((x) => String(x).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 40)).slice(0, 4);
}

export const singular = (s: string) => s.toLowerCase().trim().replace(/(ch|sh|x)es$/, "$1").replace(/s$/, "");

const clean = (s: unknown, n = 400) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").slice(0, n).trim();

export function buildPrompt(o: GenOptions): string {
  const piece = singular(clean(o.category || "jewellery piece", 40));
  const L: string[] = [];
  const isModel = o.mode === "model" || (o.mode === "cad" && o.cadOut === "model");
  const mix = o.mode === "model" ? pieceList(o.pieces).map(singular) : [];
  const multi = mix.length > 1;

  if (o.mode === "cad") {
    L.push(`Render the attached CAD design of a ${piece} as a real, photorealistic jewellery photo.`);
    L.push(`Material: ${clean(o.metal || "18K yellow gold", 40)}. Stones: ${clean(o.stone || "diamond", 40)}. Finish: ${clean(o.finish || "high polish", 40)}.`);
    L.push("Keep the exact geometry, proportions, stone count and setting style of the CAD. Do not add or remove design elements.");
  } else if (multi) {
    L.push(`The first ${mix.length} images are real jewellery pieces, worn together as one look: ${mix.map((p, i) => `image ${i + 1} is ${/^[aeiou]/.test(p) ? "an" : "a"} ${p}`).join(", ")}. Keep every piece exactly unchanged: same shape, metal colour, stones, stone count, engraving and proportions. Do not redesign, simplify or merge them.`);
  } else {
    L.push(`The first image is a real ${piece}. Keep this exact piece unchanged: same shape, metal colour, stones, stone count, engraving and proportions. Do not redesign or simplify it.`);
  }

  if (isModel) {
    if (o.hasModelPhoto && o.ownMode === "keep") L.push("Place the jewellery on the person in the model photo, keeping their background and setting.");
    else if (o.hasModelPhoto && o.modelLook) L.push(`The model photo is the brand's own model (${clean(o.modelLook, 160)}). Keep their face, identity, skin tone, hair, makeup and outfit exactly the same, and place the jewellery naturally on them.`);
    else if (o.hasModelPhoto) L.push(`Place the jewellery naturally on the person in the model photo${o.modelTag ? ` (${clean(o.modelTag, 30).toLowerCase()} style)` : ""}. Keep the model's face and identity the same.`);
    else L.push("Show the jewellery worn naturally by an elegant Indian model.");
    if (multi) {
      L.push(`Placement: ${mix.map((p) => `the ${p} ${placement(p)}`).join("; ")}. Each piece must sit correctly for its type, at true scale, with realistic contact shadows on skin, and all of them must be clearly visible in the same frame.`);
      L.push("Remove any other jewellery the model is already wearing in the model photo, so only these pieces are in the shot.");
      L.push("Use a wider framing than a single-piece shot (about waist-up) so every piece is in frame at once, while each stays large and sharp enough to see its stones.");
    } else {
      L.push(`Placement: ${placement(piece)}. It must sit correctly for its type, at true scale, with realistic contact shadows on skin.`);
      L.push("Remove any jewellery the model is already wearing in the model photo, so this piece is the only jewellery in the shot.");
    }
    L.push("Keep the piece's real proportions: do not make the band thinner, the stones smaller or the design simpler to fit the pose. It should be large and sharp enough that every stone is clearly visible.");
    if (o.frame && FRAMES[o.frame]) L.push(`Camera: ${FRAMES[o.frame]}.`);
    if (o.pose && POSES[o.pose] && o.ownMode !== "keep") L.push(`Pose: ${POSES[o.pose]}. The pose must never hide or cover the jewellery.`);
  } else {
    if (!o.hasSetPhoto && o.setLook) L.push(`Build this product set around the piece: ${clean(o.setLook, 320)}. Place the piece on the display if that display suits a ${piece}; otherwise rest it naturally on the surface. It is the hero product.`);
    else L.push(o.hasSetPhoto && o.setLook ? `The set photo is the brand's own set (${clean(o.setLook, 160)}). Keep that set exactly. Place the piece on its empty display spot if that display suits a ${piece}; otherwise rest it naturally on the set's surface. It is the hero product.` : o.hasSetPhoto ? "Use the set photo as the backdrop and styling, and place the piece in it as the hero product." : `Product shot on a ${clean(o.setName || "premium studio set", 60).toLowerCase()}.`);
    L.push(`Display: ${display(piece)}. The piece must physically rest on or hang from something real, never float in mid-air or stick flat onto a surface it could not hang from.`);
    L.push("Shadows and reflections must match the surface: a soft contact shadow where the piece touches it; a reflection ONLY on glossy surfaces such as glass, polished stone or water. Velvet, silk, suede, linen and other fabrics never show a reflection.");
    L.push("Keep the piece sharp and centred.");
    L.push("Keep the same camera angle and viewpoint as the jewellery photo. Do not rotate the piece or invent sides that are not visible.");
    L.push("Frame it as a hero product: the jewellery should fill about 60 to 70 percent of the image height.");
  }

  if (o.scene && !(o.ownMode === "keep")) L.push(`Scene: ${clean(o.scene.name, 60)}${o.scene.d ? `, ${clean(o.scene.d, 120)}` : ""}.`);
  if (o.light && LIGHTS[o.light]) L.push(`Lighting: ${LIGHTS[o.light]}.`);
  if (o.grade && GRADES[o.grade]) L.push(`Colour: ${GRADES[o.grade]}.`);

  {
    const pal = palette(o.brands, o.brand);
    if (pal.length === 1) L.push(`Brand colour ${pal[0]}: ${BRAND_USE[o.brandUse || "accent"] || BRAND_USE.accent}. Never recolour the jewellery itself.`);
    else if (pal.length > 1) L.push(`Brand colours: main ${pal[0]}, supporting ${pal.slice(1).join(", ")}. Use the main colour as follows: ${BRAND_USE[o.brandUse || "accent"] || BRAND_USE.accent}. Use the supporting colours only in small touches, such as props, fabric or accents. Never recolour the jewellery itself.`);
  }

  if (o.hasRef) {
    const use = Object.entries(o.refUse || {}).filter(([, v]) => v).map(([k]) => REF_USE[k]).filter(Boolean);
    L.push(`The last image is a style reference. Copy only its ${use.length ? use.join(", ") : "overall mood"}. Do not copy any jewellery or people from it.`);
  }
  if (o.enh && o.mode !== "cad") {
    const on = Object.keys(ENHANCE).filter((k) => o.eo?.[k]);
    if (on.length) L.push("Enhance: " + on.map((k) => ENHANCE[k]).join(" "));
  }
  if (o.house) L.push(`Brand house style, the same on every photo for this brand so the catalogue looks like one shoot: ${clean(o.house, 500)}`);
  if (o.brief) L.push(`Client brief (takes priority over the settings above, but never over keeping the jewellery unchanged): "${clean(o.brief, 500)}"`);

  L.push(`Aspect ratio ${clean(o.ratio || "3:4", 6)}. High-end Indian jewellery e-commerce photography, crisp detail on metal and stones, no text, no watermark, no logo.`);
  return L.join("\n");
}
