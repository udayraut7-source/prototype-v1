// Google Gemini image model (generateContent with image output).
import type { Provider, GenRequest } from "./types";

const RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];

export function gemini(key: string, model: string): Provider {
  return {
    name: "gemini",
    async generate(r: GenRequest) {
      const body = {
        contents: [{
          role: "user",
          parts: [
            ...r.images.map((i) => ({ inline_data: { mime_type: i.mime, data: i.data.toString("base64") } })),
            { text: r.prompt },
          ],
        }],
        generationConfig: {
          responseModalities: ["IMAGE"],
          imageConfig: { aspectRatio: RATIOS.includes(r.ratio) ? r.ratio : "3:4", imageSize: r.res },
          ...(r.seed != null ? { seed: r.seed } : {}),
        },
      };
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`gemini_${res.status}: ${j?.error?.message || "request failed"}`);
      const parts = j?.candidates?.[0]?.content?.parts || [];
      const img = parts.find((p: { inlineData?: unknown; inline_data?: unknown }) => p.inlineData || p.inline_data);
      const d = img?.inlineData || img?.inline_data;
      if (!d?.data) throw new Error("gemini_no_image: " + (j?.candidates?.[0]?.finishReason || "empty"));
      return { mime: d.mimeType || d.mime_type || "image/png", data: Buffer.from(d.data, "base64"), model };
    },
  };
}
