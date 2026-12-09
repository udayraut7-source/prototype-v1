/**
 * Makes a real photo for every set in the product-shot set library (lib/sets.ts), replacing the dummy art.
 * Each photo is an EMPTY set (no jewellery), built with the same prompt as the brand set builder.
 *
 *   npm run sets:generate                 (all sets missing a photo)
 *   npm run sets:generate -- ls03 ls10    (only these sets, even if they have a photo)
 *   npm run sets:generate -- --provider fal
 *
 * Needs GEMINI_API_KEY (Codespaces secret or .env.local). Photos are saved as public/img/<id>.jpg,
 * and a contact sheet as sets-preview.html. The app picks them up automatically.
 */
import { promises as fs } from "fs";
import path from "path";
import sharp from "sharp";
import { getProvider } from "../lib/providers";
import { setPrompt, SetSpec } from "../lib/modelBuilder";
import { SET_LIBRARY } from "../lib/sets";

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf("--" + k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const provider = getProvider(opt("provider", "gemini") as never);
const only = args.filter((a) => !a.startsWith("--"));
const IMG = path.join(process.cwd(), "public", "img");
const exists = (f: string) => fs.access(f).then(() => true, () => false);

async function main() {
  const todo = [];
  for (const s of SET_LIBRARY) if (only.length ? only.includes(s.id) : !(await exists(path.join(IMG, s.id + ".jpg")))) todo.push(s);
  console.log(`${todo.length} sets to make with ${provider.name}`);
  for (const s of todo) {
    const spec = { ...s, brandColour: null, brandColours: [], notes: "" } as unknown as SetSpec;
    try {
      const out = await provider.generate({ prompt: setPrompt(spec, 0), images: [], ratio: "3:4", res: "1K" });
      await sharp(out.data).resize({ width: 1200, withoutEnlargement: true }).jpeg({ quality: 86 }).toFile(path.join(IMG, s.id + ".jpg"));
      console.log(`✓ ${s.id} ${s.name}`);
    } catch (e) { console.log(`✗ ${s.id} ${s.name}: ${e instanceof Error ? e.message : e}`); }
  }
  const cards = await Promise.all(SET_LIBRARY.map(async (s) => `<figure><img src="public/img/${s.id}.jpg" alt=""><figcaption>${s.id} · ${s.name}${(await exists(path.join(IMG, s.id + ".jpg"))) ? "" : " (missing)"}</figcaption></figure>`));
  await fs.writeFile("sets-preview.html", `<!doctype html><meta charset="utf-8"><title>Set library</title><style>body{font:14px system-ui;margin:20px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}img{width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:10px;background:#eee}</style>${cards.join("")}`);
  console.log("Done. Open sets-preview.html, then commit public/img/ls*.jpg");
}
main();
