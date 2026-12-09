// FLUX Kontext on fal.ai. Single-image and multi-image endpoints.
import type { Provider, GenRequest } from "./types";

const RATIOS = ["21:9", "16:9", "4:3", "3:2", "1:1", "2:3", "3:4", "9:16", "9:21"];
const nearest = (r: string) => (RATIOS.includes(r) ? r : r === "4:5" ? "3:4" : "1:1");

export function fal(key: string, model: string): Provider {
  return {
    name: "fal",
    async generate(r: GenRequest) {
      const urls = r.images.map((i) => `data:${i.mime};base64,${i.data.toString("base64")}`);
      const multi = urls.length > 1;
      const base = model.replace(/\/multi$/, "");
      // No input image: use Kontext's text-to-image endpoint.
      const endpoint = !urls.length ? `${base}/text-to-image` : multi ? `${base}/multi` : base;
      const body: Record<string, unknown> = {
        prompt: r.prompt,
        aspect_ratio: nearest(r.ratio),
        num_images: 1,
        output_format: "png",
        safety_tolerance: "2",
        ...(r.seed != null ? { seed: r.seed } : {}),
      };
      if (multi) body.image_urls = urls; else if (urls.length) body.image_url = urls[0];
      const res = await fetch(`https://fal.run/${endpoint}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Key ${key}` },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`fal_${res.status}: ${j?.detail?.[0]?.msg || j?.detail || "request failed"}`);
      const url = j?.images?.[0]?.url;
      if (!url) throw new Error("fal_no_image");
      const img = await fetch(url);
      if (!img.ok) throw new Error("fal_download_failed");
      return { mime: img.headers.get("content-type") || "image/png", data: Buffer.from(await img.arrayBuffer()), model: endpoint };
    },
  };
}
