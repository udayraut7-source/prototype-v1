// OpenAI image edits endpoint (multipart upload).
import type { Provider, GenRequest } from "./types";

const size = (ratio: string) => {
  const [w, h] = ratio.split(":").map(Number);
  if (!w || !h || Math.abs(w / h - 1) < 0.1) return "1024x1024";
  return w > h ? "1536x1024" : "1024x1536";
};

export function openai(key: string, model: string): Provider {
  return {
    name: "openai",
    async generate(r: GenRequest) {
      const fd = new FormData();
      fd.append("model", model);
      fd.append("prompt", r.prompt);
      fd.append("size", size(r.ratio));
      fd.append("quality", r.res === "1K" ? "medium" : "high");
      r.images.forEach((i, n) => fd.append("image[]", new Blob([new Uint8Array(i.data)], { type: i.mime }), `in${n}.${i.mime.split("/")[1]}`));
      // Edits need at least one image; a text-only request goes to generations.
      const text = !r.images.length;
      const res = await fetch(`https://api.openai.com/v1/images/${text ? "generations" : "edits"}`, {
        method: "POST",
        headers: text ? { authorization: `Bearer ${key}`, "content-type": "application/json" } : { authorization: `Bearer ${key}` },
        body: text ? JSON.stringify({ model, prompt: r.prompt, size: size(r.ratio), quality: r.res === "1K" ? "medium" : "high" }) : fd,
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`openai_${res.status}: ${j?.error?.message || "request failed"}`);
      const b64 = j?.data?.[0]?.b64_json;
      if (!b64) throw new Error("openai_no_image");
      return { mime: "image/png", data: Buffer.from(b64, "base64"), model };
    },
  };
}
