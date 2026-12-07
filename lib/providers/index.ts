import { config } from "../config";
import type { Provider } from "./types";
import { mock } from "./mock";
import { gemini } from "./gemini";
import { fal } from "./fal";
import { openai } from "./openai";

export function getProvider(name = config.provider): Provider {
  switch (name) {
    case "gemini":
      if (!config.gemini.key) throw new Error("GEMINI_API_KEY missing");
      return gemini(config.gemini.key, config.gemini.model);
    case "fal":
      if (!config.fal.key) throw new Error("FAL_KEY missing");
      return fal(config.fal.key, config.fal.model);
    case "openai":
      if (!config.openai.key) throw new Error("OPENAI_API_KEY missing");
      return openai(config.openai.key, config.openai.model);
    default:
      return mock;
  }
}
export type { Provider };
