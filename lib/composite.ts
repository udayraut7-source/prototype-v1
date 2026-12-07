// Real-pixel product shots: cut the real piece out of the jeweller's photo and place it
// exactly where the AI drew its version, so stones and design are never redrawn.
import sharp from "sharp";
import { config } from "./config";
import type { InImage } from "./providers/types";

export type CompositeResult = { ok: true; image: InImage } | { ok: false; reason: string };

/** Background removal with BiRefNet on fal.ai. Returns a tightly trimmed RGBA PNG. */
export async function cutout(img: InImage): Promise<Buffer> {
  if (!config.fal.key) throw new Error("FAL_KEY missing");
  const res = await fetch("https://fal.run/fal-ai/birefnet/v2", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Key ${config.fal.key}` },
    body: JSON.stringify({
      image_url: `data:${img.mime};base64,${img.data.toString("base64")}`,
      model: "General Use (Heavy)",
      operating_resolution: "2048x2048",
      output_format: "png",
      refine_foreground: true,
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j?.image?.url) throw new Error(`cutout_${res.status}: ${j?.detail?.[0]?.msg || j?.detail || "failed"}`);
  const png = Buffer.from(await (await fetch(j.image.url)).arrayBuffer());
  return trimAlpha(png);
}

/** Crops away fully transparent borders. */
export async function trimAlpha(png: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * c + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) throw new Error("cutout_empty");
  return sharp(png).extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }).png().toBuffer();
}

const mean = async (buf: Buffer, region?: { left: number; top: number; width: number; height: number }) => {
  let s = sharp(buf);
  if (region) s = s.extract(region);
  const st = await s.removeAlpha().stats();
  return st.channels.slice(0, 3).map((ch) => ch.mean);
};

/**
 * Places the cut-out over the AI shot inside `box` ([ymin,xmin,ymax,xmax], 0-1000).
 * Refuses when the shapes clearly don't match, rather than producing a bad photo.
 */
export async function placeReal(shot: InImage, cut: Buffer, box: [number, number, number, number]): Promise<CompositeResult> {
  const meta = await sharp(shot.data).metadata();
  const W = meta.width!, H = meta.height!;
  const [ymin, xmin, ymax, xmax] = box;
  const bx = Math.round((xmin / 1000) * W), by = Math.round((ymin / 1000) * H);
  const bw = Math.round(((xmax - xmin) / 1000) * W), bh = Math.round(((ymax - ymin) / 1000) * H);
  if (bw < 40 || bh < 40) return { ok: false, reason: "piece_too_small_in_shot" };

  const cm = await sharp(cut).metadata();
  const cw = cm.width!, ch = cm.height!;
  const arShot = bw / bh, arCut = cw / ch;
  if (Math.abs(Math.log(arShot / arCut)) > Math.log(1.18)) return { ok: false, reason: "shape_mismatch" };

  // Cover the AI's piece completely: scale to the larger ratio, plus a small margin.
  const scale = Math.max(bw / cw, bh / ch) * 1.03;
  const tw = Math.max(1, Math.round(cw * scale)), th = Math.max(1, Math.round(ch * scale));
  const left = Math.round(bx + bw / 2 - tw / 2), top = Math.round(by + bh / 2 - th / 2);

  // Light match: nudge only the brightness towards the AI scene. Never shift colour,
  // so diamonds stay white and gold stays the jeweller's real gold.
  const region = { left: Math.max(0, bx), top: Math.max(0, by), width: Math.min(bw, W - Math.max(0, bx)), height: Math.min(bh, H - Math.max(0, by)) };
  const [target, source] = await Promise.all([mean(shot.data, region), mean(cut)]);
  const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const k = Math.max(0.9, Math.min(1.1, lum(target) / Math.max(1, lum(source))));

  const piece = await sharp(cut)
    .resize(tw, th)
    .linear([k, k, k, 1], [0, 0, 0, 0])
    .png()
    .toBuffer();

  // Clip to the canvas if the piece runs off an edge.
  const cropL = Math.max(0, -left), cropT = Math.max(0, -top);
  const visW = Math.min(tw - cropL, W - Math.max(0, left)), visH = Math.min(th - cropT, H - Math.max(0, top));
  if (visW < 20 || visH < 20) return { ok: false, reason: "piece_off_canvas" };
  const visible = await sharp(piece).extract({ left: cropL, top: cropT, width: visW, height: visH }).png().toBuffer();

  const out = await sharp(shot.data)
    .composite([{ input: visible, left: Math.max(0, left), top: Math.max(0, top) }])
    .jpeg({ quality: 93 })
    .toBuffer();
  return { ok: true, image: { mime: "image/jpeg", data: out } };
}
