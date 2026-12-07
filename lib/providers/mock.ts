// No AI. Returns the first input image after a short wait, so the whole flow can be tested for free.
import type { Provider } from "./types";
export const mock: Provider = {
  name: "mock",
  async generate(r) {
    await new Promise((res) => setTimeout(res, 2500));
    const img = r.images[0];
    if (!img) throw new Error("no_input_image");
    return { mime: img.mime, data: img.data, model: "mock" };
  },
};
