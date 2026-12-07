// Single source of truth for prices. The browser shows these, but the server decides.
export const RATE_INR = 10; // ₹ per credit
export const GST = 0.18;
export const FREE_CREDITS = 10;
export const COST = { "1K": 7, "2K": 10, "4K": 16 } as const;
export const HIGH_EFFORT = 3;
/** Brand model builder: 4 casting options in one go. */
export const MODEL_BUILD_COST = 15;
export const MODEL_OPTIONS = 4;
/** Price list, kept in one place so the app and the server agree. */
export const EXTRAS = { upscale2x: 4, fixAI: 7, fixHuman: 12, enhance: 3 } as const;
export const CUSTOM_MIN = 5000; // credits (₹50,000)
export const CUSTOM_MAX = 200000;

export type Res = keyof typeof COST;
export const PACKS: Record<string, number> = {
  Trial: 25,
  Starter: 100,
  Studio: 300,
  Pro: 800,
  Business: 2000,
};

export function jobCost(res: string, effort: string, enhance = false): number {
  const base = COST[res as Res];
  if (!base) throw new Error("bad_resolution");
  return base + (effort === "High" ? HIGH_EFFORT : 0) + (enhance ? EXTRAS.enhance : 0);
}

/** Returns credits and price in paise (incl. GST) for a pack, or throws. */
export function packPrice(pack: string, customCredits?: number) {
  let credits: number;
  if (pack === "Custom") {
    credits = Math.floor(Number(customCredits));
    if (!Number.isFinite(credits) || credits < CUSTOM_MIN || credits > CUSTOM_MAX) throw new Error("bad_custom_amount");
  } else {
    credits = PACKS[pack];
    if (!credits) throw new Error("bad_pack");
  }
  const base = credits * RATE_INR * 100;
  const gst = Math.round(base * GST);
  return { credits, basePaise: base, gstPaise: gst, totalPaise: base + gst };
}
