// Server-side configuration. Everything here is read from environment variables.
const env = (k: string) => (process.env[k] || "").trim();

export const config = {
  appUrl: env("APP_URL") || "http://localhost:3000",
  supabaseUrl: env("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseAnon: env("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  supabaseService: env("SUPABASE_SERVICE_ROLE_KEY"),
  provider: (env("IMAGE_PROVIDER") || "mock") as "mock" | "gemini" | "fal" | "openai",
  gemini: {
    key: env("GEMINI_API_KEY"),
    model: env("GEMINI_IMAGE_MODEL") || "gemini-3-pro-image",
    qaModel: env("GEMINI_QA_MODEL") || "gemini-3.8-flash",
  },
  // Quality check: how many tries before giving up and returning the best one.
  qaMaxAttempts: Math.max(1, Math.min(4, Number(env("QA_MAX_ATTEMPTS")) || 3)),
  // Real-pixel product shots need a background-removal model (fal.ai BiRefNet).
  realPixels: env("REAL_PIXELS") !== "off",
  fal: { key: env("FAL_KEY"), model: env("FAL_MODEL") || "fal-ai/flux-pro/kontext" },
  openai: { key: env("OPENAI_API_KEY"), model: env("OPENAI_IMAGE_MODEL") || "gpt-image-2" },
  razorpay: {
    keyId: env("RAZORPAY_KEY_ID"),
    keySecret: env("RAZORPAY_KEY_SECRET"),
    webhookSecret: env("RAZORPAY_WEBHOOK_SECRET"),
  },
};

/** Local mode: no Supabase configured. Uses a JSON file and a built-in test user. */
export const localMode = !config.supabaseUrl || !config.supabaseService;
/** Payments run for real only when Razorpay keys are set. */
export const paymentsLive = !!(config.razorpay.keyId && config.razorpay.keySecret);
