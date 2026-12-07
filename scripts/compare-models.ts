/**
 * Model comparison: run your jewellery photos through the image AI and build a
 * side-by-side page, so you can check that the piece stays accurate.
 *
 *   npm run compare -- test-photos/*                       (plain product shot)
 *   npm run compare -- --preset cinematic test-photos/*    (on a real model + cinematic product scene)
 *   npm run compare -- --providers gemini,fal test-photos/*
 *   npm run compare -- --qa off test-photos/*              (raw AI, no quality check or retries)
 *
 * With a GEMINI_API_KEY every shot is quality-checked and retried (up to 3 tries).
 * With a FAL_KEY product shots also get a "real pixels" version: your actual piece placed in the AI scene.
 *
 * Needs the API keys in .env.local or as Codespaces secrets. Results go to compare-out/index.html.
 */
import { promises as fs } from "fs";
import path from "path";
import { produce } from "../lib/pipeline";
import { planShot, ShotPlan } from "../lib/plan";
import { buildPrompt, GenOptions } from "../lib/prompt";

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf("--" + k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const providers = opt("providers", "gemini").split(",").map((s) => s.trim()).filter(Boolean);
const preset = opt("preset", "basic") as "basic" | "cinematic";
const res = opt("res", "2K") as "1K" | "2K" | "4K";
const qaOn = opt("qa", "on") !== "off";
const files = args.filter((a) => !a.startsWith("--"));
if (!files.length) { console.log("Give at least one jewellery photo. Example: npm run compare -- test-photos/*"); process.exit(1); }

const OUT = path.join(process.cwd(), preset === "cinematic" ? "compare-cinematic" : "compare-out");
const mime = (f: string) => (f.endsWith(".png") ? "image/png" : f.endsWith(".webp") ? "image/webp" : "image/jpeg");
const IMG = (n: string) => fs.readFile(path.join(process.cwd(), "public/img", n + ".jpg"));

// Category from the file name, e.g. "03-pearl-flower-pendant" -> "pendant".
function category(base: string) {
  const b = base.toLowerCase();
  for (const c of ["earring", "choker", "necklace", "pendant", "bangle", "bracelet", "ring"]) if (b.includes(c)) return c;
  return "jewellery piece";
}

type Variant = { label: string; opts: GenOptions; second?: string; ratio: string };
function variants(cat: string): Variant[] {
  if (preset === "basic") {
    return [{ label: "Product · marble", ratio: "3:4", opts: { mode: "product", setName: "white marble slab", light: "softbox", grade: "natural" } }];
  }
  const onHand = cat === "ring" || cat === "bangle" || cat === "bracelet";
  return [
    {
      label: "On model · Royal haveli, golden hour",
      second: "m2",
      ratio: "3:4",
      opts: {
        mode: "model", modelTag: "Bridal", frame: onHand ? "close" : cat === "earring" ? "close" : "portrait",
        scene: { name: "Royal haveli", d: "carved sandstone arches, silk drapes, warm heritage interior" },
        light: "golden", grade: "cinema",
        brief: "Luxury Indian bridal campaign. Elegant model in a deep maroon silk saree, soft bokeh background, editorial magazine quality.",
      },
    },
    {
      label: "On model · Evening gala",
      second: "m5",
      ratio: "4:5",
      opts: {
        mode: "model", modelTag: "Editorial", frame: onHand ? "close" : "portrait",
        scene: { name: "Evening gala", d: "black-tie event, city lights bokeh behind" },
        light: "rim", grade: "cinema",
        brief: "High-fashion editorial. Model in a black evening gown, confident pose, cinematic depth of field.",
      },
    },
    {
      label: "Product · Velvet noir, dramatic",
      ratio: "4:5",
      opts: {
        mode: "product", setName: "deep emerald velvet jewellery stand",
        scene: { name: "Studio noir", d: "dark seamless backdrop, single spotlight" },
        light: "lowkey", grade: "rich",
        brief: "Luxury catalogue hero shot with a soft spotlight and gentle sparkle on the stones.",
      },
    },
  ];
}

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  type Cell = { sub?: { accuracy: number; realism: number; physics: number }; plan?: string; label: string; out?: string; aiOut?: string; secs: number; err?: string; score?: number; pass?: boolean; checked?: boolean; tries?: number; issues?: string[]; real?: string };
  const rows: { file: string; name: string; cells: Cell[] }[] = [];
  const all = files.length * variants("x").length * providers.length;
  let n = 0;

  for (const f of files) {
    const data = await fs.readFile(f);
    const base = path.basename(f).replace(/\.[^.]+$/, "");
    const cat = category(base);
    await fs.copyFile(f, path.join(OUT, `${base}__input${path.extname(f)}`));
    // One plan per piece (it describes the piece itself), reused for every scene.
    let plan: ShotPlan | null = null;
    if (qaOn) { try { plan = await planShot({ mime: mime(f), data }, "product"); } catch (e) { console.log("plan failed:", e instanceof Error ? e.message : e); } }
    const row = { file: `${base}__input${path.extname(f)}`, name: base, cells: [] as Cell[] };

    for (const v of variants(cat)) {
      const second = v.second ? await IMG(v.second) : null;
      const prompt = buildPrompt({ ...v.opts, category: cat, ratio: v.ratio, res, hasModelPhoto: !!second });
      const images = [{ mime: mime(f), data }, ...(second ? [{ mime: "image/jpeg", data: second }] : [])];
      for (const name of providers) {
        n++;
        const t0 = Date.now();
        const tag = v.label.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
        process.stdout.write(`[${n}/${all}] ${base} · ${v.label} · ${name} … `);
        try {
          const r = await produce({
            prompt, images, ratio: v.ratio, res, kind: v.opts.mode === "model" ? "model" : "product", piece: cat,
            provider: name, plan: qaOn ? plan : null, maxAttempts: qaOn ? undefined : 1, scene: v.opts.scene ? `${v.opts.scene.name}, ${v.opts.scene.d || ""}` : v.opts.setName, realPixels: qaOn ? undefined : false,
            log: (m) => process.stdout.write(`\n      ${m}`),
          });
          const ext = (m: string) => (m.includes("png") ? "png" : "jpg");
          const out = `${base}__${tag}__${name}.${ext(r.image.mime)}`;
          await fs.writeFile(path.join(OUT, out), r.image.data);
          let aiOut: string | undefined;
          if (r.realPixels.used) { aiOut = `${base}__${tag}__${name}__ai.${ext(r.aiImage.mime)}`; await fs.writeFile(path.join(OUT, aiOut), r.aiImage.data); }
          const secs = (Date.now() - t0) / 1000;
          row.cells.push({
            plan: r.plan ? `${r.plan.type}${r.plan.size_mm ? ` · about ${r.plan.size_mm.width}x${r.plan.size_mm.height} mm` : ""}` : undefined,
            label: `${v.label} · ${r.model}`, out, aiOut, secs, score: r.qa.score, sub: r.qa.sub, pass: r.qa.pass, checked: r.qa.checked, tries: r.attempts.length,
            issues: r.qa.issues.map((i) => `${i.severity === "critical" ? "✗" : "·"} ${i.detail}`),
            real: r.realPixels.used ? "real pixels used" : r.realPixels.reason ? `real pixels skipped: ${r.realPixels.reason}` : undefined,
          });
          console.log(`\n      done in ${secs.toFixed(1)}s`);
        } catch (e) {
          const secs = (Date.now() - t0) / 1000;
          row.cells.push({ label: `${v.label} · ${name}`, secs, err: e instanceof Error ? e.message : String(e) });
          console.log("failed:", e instanceof Error ? e.message : e);
        }
      }
    }
    rows.push(row);
  }

  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const html = `<!doctype html><meta charset="utf-8"><title>Jewellery AI test · ${preset}</title>
<style>body{font:14px system-ui;margin:24px;background:#f6f3ec}table{border-collapse:collapse}td,th{padding:8px;vertical-align:top;text-align:left}
img{width:300px;border-radius:10px;display:block;background:#fff}.e{color:#b00;width:300px}.m{color:#555;font-size:12px;margin-top:4px;width:300px}.ok{color:#1a7f37}.bad{color:#b00}ul{margin:4px 0;padding-left:16px}</style>
<h1>Jewellery AI test · ${preset} · ${res}</h1>
<p>Check each result for: same shape, same stones and stone count, same metal colour, no extra or missing details, worn correctly and at true size.</p>
<table>${rows.map((r) => `<tr><td><img src="${esc(r.file)}"><div class="m">Your photo · ${esc(r.name)}</div></td>${r.cells.map((c) => `<td>${c.out ? `<img src="${esc(c.out)}">` : `<div class="e">${esc(c.err || "")}</div>`}<div class="m">${esc(c.label)} · ${c.secs.toFixed(1)}s${c.checked ? `<br><b class="${c.pass ? "ok" : "bad"}">Quality ${c.score}/10 ${c.pass ? "passed" : "failed"}</b>${c.sub ? ` (accuracy ${c.sub.accuracy}, realism ${c.sub.realism}, physics ${c.sub.physics})` : ""} after ${c.tries} ${c.tries === 1 ? "try" : "tries"}` : ""}${c.plan ? `<br>Plan: ${esc(c.plan)}` : ""}${c.real ? `<br>${esc(c.real)}` : ""}${(c.issues || []).length ? `<ul>${c.issues!.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : ""}${c.aiOut ? `<br><a href="${esc(c.aiOut)}">AI-only version</a>` : ""}</div></td>`).join("")}</tr>`).join("\n")}
</table>`;
  await fs.writeFile(path.join(OUT, "index.html"), html);
  console.log(`\nOpen ${path.join(OUT, "index.html")} to compare.`);
}
main();
