// Vision planner: looks at the real piece BEFORE generation and writes a precise shot plan.
// Gives the image model exact facts (stones, metal, size, how it attaches, which way it faces)
// and gives the quality inspector a checklist to verify against.
import { config } from "./config";
import type { InImage } from "./providers/types";

export type ShotPlan = {
  type: string;                 // e.g. "drop earring", "cocktail ring"
  description: string;          // one precise sentence of the design
  metal: string;
  stones: { kind: string; cut: string; colour: string; count: string; position: string }[];
  size_mm: { width: number; height: number } | null; // estimated real size
  attachment: string;           // hook, post, clasp, shank...
  viewing_angle: string;        // how the reference photo shows it
  must_keep: string[];          // details that make this piece unique
  placement_on_model: string;   // where and how a model wears it, at what scale
  placement_product: string;    // how to display it physically in a product shot
  risks: string[];              // what an AI is likely to get wrong for this piece
};

function instructions(kind: "model" | "product", scene: string) {
  return `You are a senior jewellery photographer and gemologist planning a ${kind === "model" ? "photo of a model wearing this piece" : "product photo of this piece"}${scene ? ` in this scene: ${scene}` : ""}.
Study the image of the real piece very carefully and reply with JSON only:
{
 "type": "precise type, e.g. 'polki drop earring with emerald top'",
 "description": "one precise sentence describing the design so it can be recognised",
 "metal": "metal colour and finish",
 "stones": [{"kind": "", "cut": "", "colour": "", "count": "exact number or 'about N'", "position": ""}],
 "size_mm": {"width": 0, "height": 0},
 "attachment": "how it attaches or is worn (hook, post, clasp, shank, chain...)",
 "viewing_angle": "how the reference photo shows it (front, three-quarter top view, side...)",
 "must_keep": ["details that make this exact piece recognisable"],
 "placement_on_model": "exactly where and how it sits on a person, facing which way, at what real size relative to the ear/finger/neck/wrist",
 "placement_product": "how a jeweller would physically display it so nothing floats (stand, holder, bust, lying flat) and what surface suits it",
 "risks": ["what an AI image generator is likely to get wrong with this piece"]
}`;
}

function parseJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t); } catch { /* fall through */ }
  const m = t.match(/\{[\s\S]*\}/);
  if (m) return JSON.parse(m[0]);
  throw new Error("plan_bad_json");
}

export async function planShot(piece: InImage, kind: "model" | "product", scene = ""): Promise<ShotPlan | null> {
  const key = config.gemini.key;
  if (!key) return null;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.gemini.qaModel)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [
        { inline_data: { mime_type: piece.mime, data: piece.data.toString("base64") } },
        { text: instructions(kind, scene) },
      ] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0 },
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`plan_${res.status}: ${j?.error?.message || "request failed"}`);
  const text = (j?.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || "").join("");
  const p = parseJson(text) as Partial<ShotPlan>;
  const str = (v: unknown, n = 300) => String(v ?? "").slice(0, n);
  const arr = (v: unknown) => (Array.isArray(v) ? v.slice(0, 8).map((x) => str(x, 160)) : []);
  return {
    type: str(p.type, 80), description: str(p.description), metal: str(p.metal, 80),
    stones: Array.isArray(p.stones) ? p.stones.slice(0, 8).map((s) => ({ kind: str(s?.kind, 40), cut: str(s?.cut, 40), colour: str(s?.colour, 40), count: str(s?.count, 20), position: str(s?.position, 80) })) : [],
    size_mm: p.size_mm && Number(p.size_mm.width) > 0 && Number(p.size_mm.height) > 0 ? { width: Number(p.size_mm.width), height: Number(p.size_mm.height) } : null,
    attachment: str(p.attachment, 120), viewing_angle: str(p.viewing_angle, 120),
    must_keep: arr(p.must_keep), placement_on_model: str(p.placement_on_model), placement_product: str(p.placement_product),
    risks: arr(p.risks),
  };
}

/** Facts and placement from the plan, added to the image prompt. */
export function planToPrompt(p: ShotPlan, kind: "model" | "product"): string {
  const L = [
    "",
    "Exact facts about this piece (from a jeweller's inspection of the photo). Follow them precisely:",
    `- Type: ${p.type}. ${p.description}`,
    `- Metal: ${p.metal}.`,
    ...p.stones.map((s) => `- Stones: ${s.count} ${s.colour} ${s.cut} ${s.kind}${s.position ? `, ${s.position}` : ""}.`),
    p.size_mm ? `- Real size: about ${p.size_mm.width} x ${p.size_mm.height} mm. Show it at this true size.` : "",
    `- Attaches by: ${p.attachment}.`,
    p.must_keep.length ? `- Must keep: ${p.must_keep.join("; ")}.` : "",
    kind === "model" ? `- Placement on the model: ${p.placement_on_model}` : `- Display: ${p.placement_product}`,
    p.risks.length ? `- Avoid these common mistakes: ${p.risks.join("; ")}.` : "",
  ];
  return L.filter(Boolean).join("\n");
}

/** The same facts as a checklist for the quality inspector. */
export function planToChecklist(p: ShotPlan): string {
  return [
    `Known facts about the real piece to verify: ${p.type}; ${p.description}; metal ${p.metal};`,
    ...p.stones.map((s) => `${s.count} ${s.colour} ${s.cut} ${s.kind} (${s.position})`),
    p.size_mm ? `real size about ${p.size_mm.width}x${p.size_mm.height} mm` : "",
    p.must_keep.length ? `must keep: ${p.must_keep.join("; ")}` : "",
  ].filter(Boolean).join("\n");
}
