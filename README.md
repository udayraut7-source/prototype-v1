# Prototype v1 — working app

The approved Prototype v1 screens, now connected to a real backend:
sign-in, credits, AI photo generation, gallery and Razorpay payments.

## What works

| Feature | How it works |
|---|---|
| Sign in | Google, or Indian mobile number with a 6-digit SMS code (Supabase Auth) |
| Credits | Stored in the database. Every change is written to a ledger. 10 free credits on sign-up |
| Generate | Server checks the price, takes credits, sends photos and settings to the image AI, saves the result |
| Failed photo | Credits are refunded automatically |
| Gallery | Real saved photos, kept between visits |
| Buy credits | Razorpay Checkout. Credits added once, after the payment signature is checked. A webhook is the backup |
| Brand colour, brief, reference, lighting, filter, camera, size | All turned into one instruction for the AI (`lib/prompt.ts`) |
| Vision planner | Before generating, a vision AI studies the real piece (type, stones and count, metal, real size in mm, how it attaches, viewing angle) and plans how a model wears it or how it is displayed. The facts go into the image prompt and become the quality checklist (`lib/plan.ts`) |
| Quality check | Every photo is checked by a second AI against the real piece (design, stones, metal, scale, angle, floating pieces, fake reflections, extra jewellery, hands). Failed photos are retried with the inspector's notes, up to 3 tries (`lib/qa.ts`, `lib/pipeline.ts`) |
| Real-pixel product shots | Your real piece is cut out of your photo (fal.ai BiRefNet) and placed exactly where the AI drew it, so stones are never redrawn. Used only when the AI kept the same viewing angle (`lib/composite.ts`) |
| Upscale, AI fix, human retouch | Show "Coming soon" for now (next milestone) |

## Run it on your computer (no accounts needed)

You need Node.js 20 or newer.

```bash
npm install
npm run build
npm start
```

Open http://localhost:3000. With no settings it runs in **local mode**: a test user,
a local database file (`.data/`), a pretend image AI that returns your own photo,
and pretend payments. Good for clicking through the whole flow.

## Go live: step by step

1. **Supabase** (login, database, storage) — create a project at supabase.com.
   - SQL Editor → paste and run `supabase/migrations/001_init.sql`.
   - Authentication → Providers → turn on **Google** (needs a Google Cloud OAuth client) and **Phone** (needs an SMS provider such as Twilio or MSG91).
   - Authentication → URL configuration → add `https://YOUR-DOMAIN/api/auth/callback`.
   - Copy the project URL, anon key and service role key into `.env.local`.
2. **Image AI** — get a key for at least one: Google Gemini (aistudio.google.com), fal.ai, or OpenAI.
   Set `IMAGE_PROVIDER` to the one you choose. Check the model names in `.env.example` against the provider's current docs.
3. **Pick the best model first** — put 5 to 10 real jewellery photos in a folder and run
   `npm run compare -- --providers gemini,fal,openai photos/*.jpg`
   then open `compare-out/index.html`. Choose the model that keeps the piece most accurate.
4. **Razorpay** — use **test keys** first. Settings → API keys → copy Key ID and Secret.
   Settings → Webhooks → add `https://YOUR-DOMAIN/api/payments/webhook` with events
   `payment.captured` and `order.paid`, and copy the webhook secret.
5. **Deploy** — push this folder to a private GitHub repo and import it on vercel.com.
   Add every value from `.env.local` under Project → Settings → Environment Variables,
   with `APP_URL` set to your live address.
6. Test a full purchase with Razorpay test cards, then switch to live keys.

Never put the service role key, Razorpay secret or AI keys anywhere in the browser code.
They are only read on the server.

## Where things are

```
public/app.html          the Prototype v1 UI (same screens you approved)
public/pv1-bridge.js     connects the UI to the server (sign-in, generate, pay, gallery)
app/api/...              server endpoints
  auth/                  Google and phone sign-in
  generate/              start a photoshoot (checks and takes credits)
  jobs/                  photoshoot status and gallery
  payments/              Razorpay order, verify and webhook
  me/                    profile and credit balance
lib/prompt.ts            turns app choices into the AI instruction
lib/providers/           Gemini, fal (FLUX Kontext), OpenAI, and mock
lib/pricing.ts           credit prices and packs (the server's word is final)
lib/store.ts             database and file storage (Supabase, or local files)
supabase/migrations/     database tables, credit functions, security rules
scripts/compare-models.ts  side-by-side model test
```

## Prices (from the prototype)

1K = 5 credits, 2K = 7, 4K = 12, high effort +2. 1 credit = ₹10, plus 18% GST.
Packs: Trial 25, Starter 100, Studio 300, Pro 800, Business 2000. Custom pack ₹50,000 to ₹20,00,000.
Change them in `lib/pricing.ts` (and the matching numbers in `public/app.html`).

## Before launch

- Get rights for every model face and sample photo in `public/img`. Several came from a third-party source.
- Add terms of service, privacy policy and a refund policy (Razorpay requires them).
- Add usage limits per user, and a spending cap on your AI provider account.

## Testing every option

Two scripts check every option in the app. They read the option lists straight from `public/app.html`, so any new option is tested automatically.

1. **Option audit (free, about 2 seconds):** `npm run test:options`
   For every option (prices, sizes, categories, scenes, lights, colour grades, framing, brand colour, library models and sets, own model, reference photo, CAD metals/stones/finishes, Enhance, brand model builder, brand set builder) it checks that the app sends it, the server accepts and prices it the same, and the exact instruction reaches the AI. Must show 100%. Report: `test-report/options.md`.

2. **Live option test (uses your Gemini key, costs money):** `npm run test:live`
   Lists the groups. Then run one, e.g. `npm run test:live -- --group lights --yes`, or everything with `--group all --yes`. Each option makes a real photo through the same pipeline as the app, then a vision model checks the option is visibly applied and the jewellery is still accurate. Add `--repeat 3` to measure consistency. Report with every photo: `test-report/live/index.html`.
