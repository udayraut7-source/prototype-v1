// One photoshoot, end to end:
//   generate -> quality check -> retry with the inspector's notes -> (product) real pixels -> check again.
// Used by the app's job runner and by the test script, so both behave the same.
import { config } from "./config";
import { getProvider } from "./providers";
import type { InImage } from "./providers/types";
import { checkShot, feedback, QAResult } from "./qa";
import { cutout, placeReal } from "./composite";
import { planShot, planToPrompt, planToChecklist, ShotPlan } from "./plan";

export type Attempt = { score: number; pass: boolean; checked: boolean; issues: QAResult["issues"]; secs: number };
export type ProduceResult = {
  image: InImage;          // the photo to deliver
  aiImage: InImage;        // best AI-only version (before real pixels)
  model: string;
  qa: QAResult;            // check of the delivered photo
  attempts: Attempt[];
  realPixels: { used: boolean; reason?: string };
  plan: ShotPlan | null;
};

export async function produce(opts: {
  prompt: string; images: InImage[]; ratio: string; res: "1K" | "2K" | "4K";
  kind: "model" | "product"; piece: string; provider?: string; realPixels?: boolean;
  maxAttempts?: number; log?: (s: string) => void; scene?: string;
  seed?: number; // brand kit or saved look seed; each retry moves it by one so retries still differ
  plan?: ShotPlan | null; // reuse a plan made earlier for the same piece
}): Promise<ProduceResult> {
  const log = opts.log || (() => {});
  const provider = getProvider((opts.provider as never) || undefined);
  const ref = opts.images[0];
  const max = opts.maxAttempts ?? config.qaMaxAttempts;
  const attempts: Attempt[] = [];
  let best: { img: InImage; model: string; qa: QAResult } | null = null;
  let extra = "";

  // 1. Plan: a vision model studies the real piece first.
  let plan: ShotPlan | null = null;
  if (opts.plan !== undefined) plan = opts.plan;
  else try { plan = await planShot(ref, opts.kind, opts.scene); } catch (e) { log(`plan failed: ${e instanceof Error ? e.message : e}`); }
  if (plan) log(`plan: ${plan.type}${plan.size_mm ? `, about ${plan.size_mm.width}x${plan.size_mm.height} mm` : ""}`);
  const basePrompt = opts.prompt + (plan ? planToPrompt(plan, opts.kind) : "");
  const checklist = plan ? planToChecklist(plan) : "";

  for (let i = 0; i < max; i++) {
    const t0 = Date.now();
    const out = await provider.generate({ prompt: basePrompt + extra, images: opts.images, ratio: opts.ratio, res: opts.res, seed: opts.seed != null ? opts.seed + i : undefined });
    const img = { mime: out.mime, data: out.data };
    let qa: QAResult;
    try { qa = await checkShot(ref, img, opts.kind, opts.piece, checklist); }
    catch (e) { log(`quality check failed: ${e instanceof Error ? e.message : e}`); qa = { checked: false, pass: true, score: 0, issues: [], angleMatches: false, box: null }; }
    attempts.push({ score: qa.score, pass: qa.pass, checked: qa.checked, issues: qa.issues, secs: (Date.now() - t0) / 1000 });
    log(qa.checked ? `attempt ${i + 1}: score ${qa.score}${qa.sub ? ` (accuracy ${qa.sub.accuracy}, realism ${qa.sub.realism}, physics ${qa.sub.physics})` : ""}${qa.pass ? " ✓" : " ✗ " + qa.issues.filter((x) => x.severity === "critical").map((x) => x.type).join(", ")}` : `attempt ${i + 1}: not checked`);
    if (!best || qa.score > best.qa.score || (qa.pass && !best.qa.pass)) best = { img, model: out.model, qa };
    if (qa.pass) break;
    extra = feedback(qa);
  }
  const chosen = best!;
  const result: ProduceResult = { image: chosen.img, aiImage: chosen.img, model: chosen.model, qa: chosen.qa, attempts, realPixels: { used: false }, plan };

  // Real pixels: product shots only, and only when the AI kept the same viewing angle.
  const wantReal = opts.realPixels ?? (config.realPixels && opts.kind === "product");
  if (wantReal) {
    if (!config.fal.key) result.realPixels.reason = "no_cutout_key";
    else if (!chosen.qa.checked || !chosen.qa.box) result.realPixels.reason = "piece_not_located";
    else if (!chosen.qa.angleMatches) result.realPixels.reason = "angle_differs";
    else {
      try {
        const cut = await cutout(ref);
        const placed = await placeReal(chosen.img, cut, chosen.qa.box);
        if (!placed.ok) result.realPixels.reason = placed.reason;
        else {
          const qa2 = await checkShot(ref, placed.image, opts.kind, opts.piece, checklist).catch(() => null);
          // Keep the real-pixel version unless the inspector finds it clearly worse (e.g. a visible seam).
          if (qa2 && qa2.checked && qa2.score + 1 < chosen.qa.score) result.realPixels.reason = `looked_worse (${qa2.score} vs ${chosen.qa.score})`;
          else { result.image = placed.image; result.realPixels.used = true; if (qa2) result.qa = qa2; }
        }
      } catch (e) {
        result.realPixels.reason = e instanceof Error ? e.message : String(e);
      }
    }
    log(result.realPixels.used ? "real pixels: used" : `real pixels: skipped (${result.realPixels.reason})`);
  }
  return result;
}
