/**
 * Model comparison: run the same jewellery photos through each image model and
 * build a side-by-side page, so you can pick the model that keeps the piece most accurate.
 *
 *   npm run compare -- photos/ring.jpg photos/necklace.jpg
 *   npm run compare -- --providers gemini,fal --scene model --res 2K photos/*.jpg
 *
 * Needs the API keys in .env.local. Results go to compare-out/index.html.
 */
import { promises as fs } from "fs";
import path from "path";
import { getProvider } from "../lib/providers";
import { buildPrompt, GenOptions } from "../lib/prompt";

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf("--" + k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const providers = opt("providers", "gemini,fal,openai").split(",").map((s) => s.trim()).filter(Boolean);
const scene = opt("scene", "product") as "product" | "model";
const res = opt("res", "2K") as "1K" | "2K" | "4K";
const ratio = opt("ratio", "3:4");
const files = args.filter((a) => !a.startsWith("--"));
if (!files.length) { console.log("Give at least one jewellery photo. Example: npm run compare -- photos/ring.jpg"); process.exit(1); }

const OUT = path.join(process.cwd(), "compare-out");
const mime = (f: string) => (f.endsWith(".png") ? "image/png" : f.endsWith(".webp") ? "image/webp" : "image/jpeg");

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const model = scene === "model" ? await fs.readFile(path.join(process.cwd(), "public/img/m2.jpg")) : null;
  const rows: { file: string; cells: { provider: string; out?: string; secs: number; err?: string }[] }[] = [];

  for (const f of files) {
    const data = await fs.readFile(f);
    const base = path.basename(f).replace(/\.[^.]+$/, "");
    await fs.copyFile(f, path.join(OUT, `${base}__input${path.extname(f)}`));
    const o: GenOptions = {
      mode: scene, category: base, ratio, res, light: "softbox", grade: "natural", frame: "portrait",
      setName: "white marble slab", hasModelPhoto: !!model,
    };
    const prompt = buildPrompt(o);
    const images = [{ mime: mime(f), data }, ...(model ? [{ mime: "image/jpeg", data: model }] : [])];
    const row = { file: `${base}__input${path.extname(f)}`, cells: [] as { provider: string; out?: string; secs: number; err?: string }[] };

    for (const name of providers) {
      const t0 = Date.now();
      process.stdout.write(`${base} → ${name} … `);
      try {
        const p = getProvider(name as never);
        const r = await p.generate({ prompt, images, ratio, res });
        const out = `${base}__${name}.${r.mime.includes("png") ? "png" : "jpg"}`;
        await fs.writeFile(path.join(OUT, out), r.data);
        const secs = (Date.now() - t0) / 1000;
        row.cells.push({ provider: `${name} (${r.model})`, out, secs });
        console.log(`done in ${secs.toFixed(1)}s`);
      } catch (e) {
        const secs = (Date.now() - t0) / 1000;
        row.cells.push({ provider: name, secs, err: e instanceof Error ? e.message : String(e) });
        console.log("failed:", e instanceof Error ? e.message : e);
      }
    }
    rows.push(row);
  }

  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const html = `<!doctype html><meta charset="utf-8"><title>Model comparison</title>
<style>body{font:14px system-ui;margin:24px;background:#f6f3ec}table{border-collapse:collapse}td,th{padding:8px;vertical-align:top;text-align:left}
img{width:280px;border-radius:10px;display:block;background:#fff}.e{color:#b00;width:280px}.m{color:#555;font-size:12px;margin-top:4px}</style>
<h1>Model comparison · ${scene} shot · ${res} · ${ratio}</h1>
<p>Check each result for: same shape, same stones and stone count, same metal colour, no extra or missing details, realistic placement.</p>
<table><tr><th>Your photo</th>${providers.map((p) => `<th>${esc(p)}</th>`).join("")}</tr>
${rows.map((r) => `<tr><td><img src="${esc(r.file)}"></td>${r.cells.map((c) => `<td>${c.out ? `<img src="${esc(c.out)}">` : `<div class="e">${esc(c.err || "")}</div>`}<div class="m">${esc(c.provider)} · ${c.secs.toFixed(1)}s</div></td>`).join("")}</tr>`).join("\n")}
</table>`;
  await fs.writeFile(path.join(OUT, "index.html"), html);
  console.log(`\nOpen ${path.join(OUT, "index.html")} to compare.`);
}
main();
