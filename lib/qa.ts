// Automatic quality check. A vision model compares the AI photo with the real piece
// and lists concrete problems. Critical problems trigger a retry.
import { config } from "./config";
import type { InImage } from "./providers/types";

export const ISSUE_TYPES = [
  "design_changed", "stones_changed", "metal_colour", "scale_or_proportion", "orientation",
  "floating_or_impossible_placement", "impossible_reflection", "extra_jewellery",
  "worn_incorrectly", "anatomy", "artifacts",
] as const;

export type Issue = { type: string; severity: "critical" | "minor"; detail: string };
export type QAResult = {
  checked: boolean;          // false when no QA model is configured
  pass: boolean;
  score: number;             // 0-10, weighted towards accuracy
  sub?: { accuracy: number; realism: number; physics: number };
  issues: Issue[];
  angleMatches: boolean;     // same viewpoint as the reference photo
  box: [number, number, number, number] | null; // jewellery in the AI photo, [ymin,xmin,ymax,xmax] 0-1000
  model?: string;
};

const SKIPPED: QAResult = { checked: false, pass: true, score: 0, issues: [], angleMatches: false, box: null };

function instructions(kind: "model" | "product", piece: string) {
  return `You are a strict quality inspector for luxury jewellery photos.
Image 1 is the REAL ${piece} (the reference). Image 2 is an AI-generated ${kind === "model" ? "photo of a model wearing it" : "product photo of it"}.
Image 2 must show exactly the same piece, in a scene that could exist in real life. Inspect carefully and report every problem.

Check:
- design_changed: overall shape, outline, motifs or construction differ from image 1.
- stones_changed: stone count, cut, colour, size or arrangement differ.
- metal_colour: metal colour or finish differs (yellow / rose / white gold, enamel).
- scale_or_proportion: piece is thinner, smaller, bigger or simplified compared with its real proportions, or wrong size for a human body.
- orientation: piece is rotated, mirrored or shown from a different angle than image 1${kind === "model" ? " in a way that is not natural for wearing it" : ""}.
- floating_or_impossible_placement: piece floats, is stuck flat on a surface it could not hang from, or hangs from nothing.
- impossible_reflection: a mirror reflection on a non-glossy surface such as velvet, silk, suede or fabric.
- extra_jewellery: any jewellery in image 2 that is not the reference piece.
- worn_incorrectly: (model shots) worn in the wrong place or impossibly.
- anatomy: (model shots) wrong fingers, hands, ears, neck or face.
- artifacts: garbled details, melted metal, smudges, text or watermarks.

Severity: "critical" if a jeweller would reject the photo; "minor" if it is acceptable for sale.
Give three separate integer scores from 0 to 10. Use the full range and be strict: 10 is rare, 7 means "a picky jeweller would accept it", 5 means "clearly wrong".
- accuracy: how exactly image 2 matches the real piece (design, stones, count, metal, proportions).
- realism: skin, light, materials and scene look like a real photograph.
- physics: placement, scale, contact, shadows and reflections are physically possible.
Also give the bounding box of the reference piece in image 2 as [ymin, xmin, ymax, xmax] normalised to 0-1000, and whether image 2 shows the piece from the same viewing angle as image 1.

Reply with JSON only, exactly this shape:
{"accuracy": 0, "realism": 0, "physics": 0, "issues": [{"type": "one of ${ISSUE_TYPES.join("|")}", "severity": "critical|minor", "detail": "short, specific"}], "angle_matches_reference": true, "jewellery_box": [0, 0, 0, 0]}`;
}

function parseJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t); } catch { /* fall through */ }
  const m = t.match(/\{[\s\S]*\}/);
  if (m) return JSON.parse(m[0]);
  throw new Error("qa_bad_json");
}

export async function checkShot(reference: InImage, shot: InImage, kind: "model" | "product", piece: string, checklist = ""): Promise<QAResult> {
  const key = config.gemini.key;
  if (!key) return SKIPPED;
  const model = config.gemini.qaModel;
  const body = {
    contents: [{
      role: "user",
      parts: [
        { text: "Image 1 (reference, the real piece):" },
        { inline_data: { mime_type: reference.mime, data: reference.data.toString("base64") } },
        { text: "Image 2 (AI photo to inspect):" },
        { inline_data: { mime_type: shot.mime, data: shot.data.toString("base64") } },
        { text: instructions(kind, piece) + (checklist ? `\n\n${checklist}` : "") },
      ],
    }],
    generationConfig: { responseMimeType: "application/json", temperature: 0 },
  };
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`qa_${res.status}: ${j?.error?.message || "request failed"}`);
  const text = (j?.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || "").join("");
  const r = parseJson(text) as { accuracy?: number; realism?: number; physics?: number; score?: number; issues?: Issue[]; angle_matches_reference?: boolean; jewellery_box?: number[] };

  const issues = (Array.isArray(r.issues) ? r.issues : [])
    .filter((i) => i && typeof i.detail === "string")
    .map((i) => ({ type: String(i.type || "artifacts"), severity: i.severity === "critical" ? "critical" : "minor", detail: i.detail.slice(0, 200) }) as Issue);
  const clamp = (n: unknown) => Math.max(0, Math.min(10, Number(n) || 0));
  const accuracy = clamp(r.accuracy ?? r.score), realism = clamp(r.realism ?? r.score), physics = clamp(r.physics ?? r.score);
  // Accuracy matters most; a photo is only as good as its weakest part.
  const score = Math.round(Math.min(0.5 * accuracy + 0.25 * realism + 0.25 * physics, Math.min(accuracy, physics) + 1) * 10) / 10;
  const b = r.jewellery_box;
  const box = Array.isArray(b) && b.length === 4 && b.every((n) => Number.isFinite(n)) && b[2] > b[0] && b[3] > b[1]
    ? (b.map((n) => Math.max(0, Math.min(1000, n))) as [number, number, number, number]) : null;
  return {
    checked: true,
    pass: accuracy >= 7 && physics >= 7 && realism >= 6 && !issues.some((i) => i.severity === "critical"),
    score, sub: { accuracy, realism, physics }, issues, angleMatches: !!r.angle_matches_reference, box, model,
  };
}

/** Turns a failed check into extra instructions for the next attempt. */
export function feedback(qa: QAResult): string {
  const list = qa.issues.filter((i) => i.severity === "critical").concat(qa.issues.filter((i) => i.severity === "minor")).slice(0, 5);
  if (!list.length) return "";
  return `\nA previous attempt was rejected by our quality inspector for these problems. Fix every one of them:\n${list.map((i) => `- ${i.detail}`).join("\n")}`;
}
