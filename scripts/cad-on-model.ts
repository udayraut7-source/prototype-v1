/**
 * Put the ring from a CAD render on a model, using the app's own "on model" prompt.
 * Starts from the real render made by `npm run cad:shoot` (no new render, so no extra cost for that step).
 *
 *   npm run cad:model -- cad-shoot/sapphire-halo-ring__18k-yellow-gold__render.jpg
 *   npm run cad:model -- --model m5 --metal "18K yellow gold" cad-shoot/<render>.jpg
 *
 * Needs GEMINI_API_KEY. Result goes next to the render in cad-shoot/.
 */
import { promises as fs } from "fs";
import path from "path";
import { produce } from "../lib/pipeline";
import { buildPrompt } from "../lib/prompt";

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf("--" + k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const modelImg = opt("model", "m5");
const metal = opt("metal", "18K yellow gold");
const provider = opt("provider", "gemini");
const res = opt("res", "2K") as "1K" | "2K" | "4K";
const file = args.find((a) => !a.startsWith("--"));
if (!file) { console.log("Give the render. Example: npm run cad:model -- cad-shoot/sapphire-halo-ring__18k-yellow-gold__render.jpg"); process.exit(1); }

async function main() {
  const mime = file!.endsWith(".png") ? "image/png" : "image/jpeg";
  const piece = { mime, data: await fs.readFile(file!) };
  const model = { mime: "image/jpeg", data: await fs.readFile(path.join(process.cwd(), "public/img", modelImg + ".jpg")) };
  const prompt = buildPrompt({
    mode: "model", category: "Rings", modelTag: "Editorial", hasModelPhoto: true, frame: "close", ratio: "4:5", res,
    light: "softbox", grade: "cinema",
    brief: `Luxury fine-jewellery campaign close-up. The model wears this exact ${metal} ring on her ring finger, hand raised gracefully near her face so the oval sapphire and diamond halo face the camera. Real ${metal} colour, crisp sparkle on the stones, natural nails, soft skin texture.`,
  });
  console.log(`On model (${modelImg}) · ${metal}`);
  const r = await produce({ prompt, images: [piece, model], ratio: "4:5", res, kind: "model", piece: "ring", provider, log: (m) => console.log("   ", m) });
  const out = file!.replace(/__render\.(jpg|png)$/, "") + `__on-model.${r.image.mime.includes("png") ? "png" : "jpg"}`;
  await fs.writeFile(out, r.image.data);
  console.log(`\nquality score ${r.qa.score}${r.qa.pass ? " (pass)" : ""} after ${r.attempts.length} attempt(s)\nSaved ${out}`);
}
main();
