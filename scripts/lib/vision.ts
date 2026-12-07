// Asks the vision model a yes/no question about one or more images.
import { config } from "../../lib/config";
import type { InImage } from "../../lib/providers/types";

export type Verdict = { yes: boolean; reason: string; checked: boolean };

export async function ask(images: { label: string; img: InImage }[], question: string): Promise<Verdict> {
  const key = config.gemini.key;
  if (!key) return { yes: false, reason: "GEMINI_API_KEY missing, cannot check", checked: false };
  const parts: unknown[] = [];
  for (const { label, img } of images) {
    parts.push({ text: label });
    parts.push({ inline_data: { mime_type: img.mime, data: img.data.toString("base64") } });
  }
  parts.push({ text: `You are a strict photo inspector for a jewellery brand. Answer only from what you can see.
Question: ${question}
Reply as JSON: {"answer": "yes" or "no", "reason": "one short sentence"}. Say "no" when unsure.` });
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.gemini.qaModel)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseMimeType: "application/json", temperature: 0 } }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`vision_${res.status}: ${j?.error?.message || "request failed"}`);
  const text = (j?.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || "").join("");
  try {
    const r = JSON.parse(text.replace(/^```(json)?|```$/g, "").trim());
    return { yes: String(r.answer).toLowerCase() === "yes", reason: String(r.reason || "").slice(0, 200), checked: true };
  } catch {
    return { yes: false, reason: "could not read the answer: " + text.slice(0, 100), checked: true };
  }
}
