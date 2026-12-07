// No AI. Returns the first input image after a short wait, so the whole flow can be tested for free.
import { promises as fs } from "fs";
import path from "path";
import type { Provider } from "./types";
export const mock: Provider = {
  name: "mock",
  async generate(r) {
    await new Promise((res) => setTimeout(res, 2500));
    const img = r.images[0];
    if (!img) {
      // Text-only request (e.g. a model casting portrait): return one of the library model photos.
      const sets = ["p_velvet", "p_shadow", "p_noir", "s_choc", "s_emerald", "s_pearl"];
      const name = /product-photography set/.test(r.prompt) ? sets[Math.floor(Math.random() * sets.length)] : `m${Math.floor(Math.random() * 9)}`;
      return { mime: "image/jpeg", data: await fs.readFile(path.join(process.cwd(), "public", "img", `${name}.jpg`)), model: "mock" };
    }
    return { mime: img.mime, data: img.data, model: "mock" };
  },
};
