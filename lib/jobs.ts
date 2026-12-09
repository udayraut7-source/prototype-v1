// The generation pipeline: load inputs, call the image model, save the result, refund on failure.
import { store, Job } from "./store";
import { produce } from "./pipeline";
import { singular } from "./prompt";
import type { InImage } from "./providers/types";

const TIMEOUT_MS = 4.5 * 60 * 1000; // up to 3 attempts plus checks

export async function runJob(id: string) {
  const job = await store.getJob(id);
  if (!job || job.status !== "queued") return;
  await store.updateJob(id, { status: "running" });
  try {
    const images: InImage[] = [];
    for (const key of job.inputs) {
      const data = await store.getFile("inputs", key);
      images.push({ mime: key.endsWith(".png") ? "image/png" : key.endsWith(".webp") ? "image/webp" : "image/jpeg", data });
    }
    const o = job.options as { ratio?: string; res?: "1K" | "2K" | "4K"; category?: string; cadOut?: string; pieces?: string[]; seed?: number };
    const onModel = job.mode === "model" || (job.mode === "cad" && o.cadOut === "model");
    const run = produce({
      prompt: job.prompt || "", images, ratio: o.ratio || "3:4", res: o.res || "2K",
      kind: onModel ? "model" : "product",
      piece: singular(o.category || "jewellery piece"),
      provider: job.provider || undefined,
      seed: typeof o.seed === "number" ? o.seed : undefined,
      // A CAD drawing is not a photo, so its pixels must never be pasted in.
      // Mix and match wears several pieces, so pasting one piece's pixels back would miss the others.
      realPixels: job.mode === "cad" || (o.pieces?.length ?? 0) > 1 ? false : undefined,
      scene: (job.options as { scene?: { name?: string; d?: string } }).scene?.name || "",
      log: (m) => console.log(`job ${id}: ${m}`),
    });
    const r = await Promise.race([run, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), TIMEOUT_MS))]);
    const out = r.image;
    await store.updateJob(id, {
      options: { ...job.options, qa: { score: r.qa.score, pass: r.qa.pass, checked: r.qa.checked, issues: r.qa.issues, attempts: r.attempts.length, realPixels: r.realPixels }, plan: r.plan },
    });
    const ext = out.mime.includes("png") ? "png" : out.mime.includes("webp") ? "webp" : "jpg";
    const key = `${job.user_id}/${job.id}.${ext}`;
    await store.putFile("outputs", key, out.data, out.mime);
    await store.updateJob(id, { status: "done", output_path: key, finished_at: new Date().toISOString() });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("job failed", id, msg);
    await store.updateJob(id, { status: "failed", error: msg.slice(0, 500), finished_at: new Date().toISOString() });
    // The jeweller never pays for a failed photo.
    await store.addCredits(job.user_id, job.cost, "refund", job.id).catch((err) => console.error("refund failed", id, err));
  }
}

/** Public view of a job for the app (no internal paths). */
export async function jobView(j: Job) {
  return {
    id: j.id,
    mode: j.mode,
    status: j.status,
    cost: j.cost,
    options: j.options,
    error: j.status === "failed" ? "generation_failed" : null,
    output: j.output_path ? await store.fileUrl("outputs", j.output_path) : null,
    piece: j.inputs[0] ? await store.fileUrl("inputs", j.inputs[0]) : null,
    created_at: j.created_at,
  };
}
