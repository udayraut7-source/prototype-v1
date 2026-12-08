/**
 * CAD to photo, exactly like the app's "Product shot from CAD" feature:
 *   1. Render the CAD as a real, photorealistic ring (same prompt the app uses for CAD mode).
 *   2. Take that render into a product shoot on red velvet (same prompt the app uses for product shots,
 *      with the app's "Maroon velvet" set photo).
 *
 *   npm run cad:shoot -- test-photos/cad/sapphire-halo-ring.jpg
 *   npm run cad:shoot -- --provider fal test-photos/cad/sapphire-halo-ring.jpg
 *   npm run cad:shoot -- --metal "18K yellow gold" test-photos/cad/sapphire-halo-ring.jpg
 *
 * Needs GEMINI_API_KEY (Codespaces secret or .env.local). Results go to cad-shoot/index.html.
 */
import { promises as fs } from "fs";
import path from "path";
import { produce } from "../lib/pipeline";
import { buildPrompt } from "../lib/prompt";

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf("--" + k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const metals = opt("metal", "18K white gold,18K yellow gold").split(",").map((s) => s.trim()).filter(Boolean);
const stone = opt("stone", "oval blue sapphire centre stone with a halo of round brilliant diamonds");
const res = opt("res", "2K") as "1K" | "2K" | "4K";
const provider = opt("provider", "gemini");
const file = args.find((a) => !a.startsWith("--"));
if (!file) { console.log("Give the CAD image. Example: npm run cad:shoot -- test-photos/cad/sapphire-halo-ring.jpg"); process.exit(1); }

const OUT = path.join(process.cwd(), "cad-shoot");
const mime = (f: string) => (f.endsWith(".png") ? "image/png" : f.endsWith(".webp") ? "image/webp" : "image/jpeg");
const ext = (m: string) => (m.includes("png") ? "png" : "jpg");
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const cad = { mime: mime(file!), data: await fs.readFile(file!) };
  const base = path.basename(file!).replace(/\.[^.]+$/, "");
  await fs.writeFile(path.join(OUT, `${base}__cad${path.extname(file!)}`), cad.data);
  const velvet = { mime: "image/jpeg", data: await fs.readFile(path.join(process.cwd(), "public/img/p_velvet.jpg")) };
  const rows: { metal: string; render?: string; shoot?: string; notes: string[] }[] = [];

  for (const metal of metals) {
    const row = { metal, notes: [] as string[] } as (typeof rows)[number];
    const log = (m: string) => { console.log("   ", m); row.notes.push(m); };
    try {
      // 1. CAD -> real ring. The CAD's green is wax colour, not metal, so no plan or retries against it.
      console.log(`[${metal}] 1/2 photoreal render from CAD`);
      const p1 = buildPrompt({
        mode: "cad", category: "Rings", cadOut: "product", metal, stone, finish: "High polish", ratio: "1:1", res,
        setName: "seamless light grey studio sweep", light: "softbox", grade: "natural",
        brief: "Same three-quarter camera angle as the CAD view. The green in the CAD is only the CAD material colour: the metal must be real " + metal + ". The blue centre is a real faceted sapphire and the light-blue halo stones are real white diamonds with true sparkle. Real prong tips, gallery and split shank exactly as drawn. It must look like a real photographed ring, not a 3D render.",
      });
      const r1 = await produce({ prompt: p1, images: [cad], ratio: "1:1", res, kind: "product", piece: "ring", provider, plan: null, maxAttempts: 1, realPixels: false, log });
      row.render = `${base}__${slug(metal)}__render.${ext(r1.image.mime)}`;
      await fs.writeFile(path.join(OUT, row.render), r1.image.data);

      // 2. Render -> product shoot on red velvet, with the full plan, quality check and retries.
      console.log(`[${metal}] 2/2 product shoot on red velvet`);
      const p2 = buildPrompt({
        mode: "product", category: "Rings", hasSetPhoto: true, ratio: "4:5", res,
        scene: { name: "Red velvet", d: "rich deep-red crushed velvet with soft folds" }, light: "softbox", grade: "cinema",
        brief: "Luxury catalogue hero shot. The ring stands upright, slightly angled, resting in a soft fold of red velvet. Gentle spotlight, natural contact shadow on the velvet, crisp sparkle on the sapphire and diamonds.",
      });
      const r2 = await produce({ prompt: p2, images: [r1.image, velvet], ratio: "4:5", res, kind: "product", piece: "ring", provider, scene: "Red velvet, deep-red crushed velvet", log });
      row.shoot = `${base}__${slug(metal)}__red-velvet.${ext(r2.image.mime)}`;
      await fs.writeFile(path.join(OUT, row.shoot), r2.image.data);
      log(`quality score ${r2.qa.score}${r2.qa.pass ? " (pass)" : ""} after ${r2.attempts.length} attempt(s)`);
    } catch (e) {
      log(`failed: ${e instanceof Error ? e.message : e}`);
    }
    rows.push(row);
  }

  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const img = (f?: string) => (f ? `<img src="${f}">` : "<p>failed</p>");
  await fs.writeFile(path.join(OUT, "index.html"), `<!doctype html><meta charset="utf-8"><title>CAD to photo</title>
<style>body{font:14px system-ui;margin:24px;background:#f6f3ec}td{padding:8px;vertical-align:top}img{width:340px;border-radius:12px;display:block}small{color:#666;white-space:pre-line}</style>
<h1>CAD to photo · ${esc(base)}</h1><table><tr><th>CAD</th><th>Real render</th><th>Red velvet shoot</th></tr>
${rows.map((r) => `<tr><td>${img(`${base}__cad${path.extname(file!)}`)}</td><td><b>${esc(r.metal)}</b>${img(r.render)}</td><td>${img(r.shoot)}<small>${esc(r.notes.join("\n"))}</small></td></tr>`).join("")}</table>`);
  console.log(`\nDone. Open cad-shoot/index.html`);
}
main();
