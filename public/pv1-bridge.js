/* Prototype v1 bridge: connects the approved app UI to the real backend.
   The UI calls PV1.click() first for every tap, PV1.start() when generating,
   and PV1.boot() once at start-up. */
(function () {
  const A = () => window.PV1APP;
  const api = async (url, opts = {}) => {
    const r = await fetch(url, {
      method: opts.method || (opts.body ? "POST" : "GET"),
      headers: opts.body ? { "content-type": "application/json" } : {},
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      credentials: "same-origin",
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || "request_failed"); e.status = r.status; throw e; }
    return j;
  };
  const ERR = {
    insufficient_credits: "Not enough credits. Top up first",
    missing_name: "Give your model a name",
    no_real_people: "We can't create lookalikes of real people. Describe the look instead",
    too_many_models: "You have reached the limit of 30 brand models. Delete one first",
    model_not_ready: "That model isn't ready yet",
    missing_prompt: "Describe your piece in a few words",
    missing_design_image: "Add your sketch, photo or doodle first",
    image_too_large: "That photo is too large. Try a smaller one",
    missing_jewellery_photo: "Add a photo of your jewellery first",
    not_signed_in: "Please sign in again",
    payments_not_configured: "Payments are not set up yet",
    bad_custom_amount: "Custom pack must be between ₹50,000 and ₹20,00,000",
  };
  const msg = (e) => ERR[e && e.message] || "Something went wrong. Please try again";

  let flags = {};
  let phone = "";

  /* ---------- account ---------- */
  async function loadMe() {
    const me = await api("/api/me");
    flags = me;
    const S = A().S;
    if (me.user) {
      S.user = { name: me.user.name || "Jeweller", email: me.user.email || me.user.phone || "" };
      S.role = me.user.role || S.role;
      S.credits = me.credits;
      loadGallery();
      loadModels();
    } else {
      S.user = null;
    }
    return me;
  }
  async function loadGallery() {
    try {
      const { jobs } = await api("/api/jobs");
      const S = A().S;
      S.gallery = jobs.filter((j) => j.status === "done" && j.output).map(toItem);
      if (["gallery", "dashboard"].includes(document.body.dataset.r)) A().render();
    } catch (e) { /* gallery stays empty */ }
  }
  async function loadModels() {
    try {
      const { models } = await api("/api/models");
      A().S.models = models;
      if (["models", "profile", "studio"].includes(document.body.dataset.r)) A().render();
    } catch (e) { /* none yet */ }
  }
  function toItem(j) {
    const o = j.options || {}, ui = o.ui || {};
    return { ...ui, id: j.id, mode: j.mode, res: o.res || "2K", ratio: o.ratio || "3:4", up: 1, cat: o.category,
      output: j.output, upload: ui.upload || j.piece, light: o.light, grade: o.grade, frame: o.frame, pose: o.pose, pieces: o.pieces,
      brand: o.brand, brands: o.brands, brandUse: o.brandUse, brief: o.brief, metal: o.metal, stone: o.stone, out: o.cadOut || "product" };
  }

  function otpSheet() {
    A().openSheet(`<h2>Enter OTP</h2><p class="mut" style="margin:6px 0 14px">Sent to +91 ${phone.slice(0, 5)} ${phone.slice(5)}.${flags.localMode ? " Local test mode: any 6 digits work." : ""}</p>
      <input type="tel" maxlength="6" inputmode="numeric" autocomplete="one-time-code" id="code" placeholder="••••••" style="font-size:24px;letter-spacing:10px;text-align:center">
      <button class="btn pri full" style="margin-top:14px" id="vf">Verify</button>`);
    setTimeout(() => { const c = document.getElementById("code"); if (c) { c.focus(); c.oninput = () => (c.value = c.value.replace(/\D/g, "")); } }, 50);
  }

  /* ---------- payments ---------- */
  function loadCheckout() {
    if (window.Razorpay) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = res; s.onerror = () => rej(new Error("checkout_load_failed"));
      document.head.appendChild(s);
    });
  }
  function paid(r, packName, amountPaise) {
    const a = A(), S = a.S;
    S.credits = r.credits;
    S.tx.unshift({ d: new Date().toLocaleDateString("en-IN"), n: packName, c: r.added, a: Math.round(amountPaise / 100) });
    a.openSheet(`<div style="text-align:center;padding:20px 0"><div style="width:80px;height:80px;border-radius:50%;background:var(--ok);color:#fff;font-size:40px;display:grid;place-items:center;margin:0 auto 16px">✓</div><h2>Payment successful</h2><p class="mut" style="margin:8px 0 18px">${r.added} credits added. Balance: ${S.credits} credits.</p><button class="btn pri full" ${S.cat ? "data-back" : 'data-go="dashboard"'}>${S.cat ? "Back to studio" : "Start creating"}</button></div>`);
    a.render();
  }
  async function pay(btn, packName) {
    const a = A(), S = a.S;
    btn.disabled = true; const label = btn.textContent; btn.textContent = "Processing…";
    try {
      const o = await api("/api/payments/order", { body: { pack: packName, credits: packName === "Custom" ? S.custom : undefined } });
      if (o.simulated) {
        const r = await api("/api/payments/verify", { body: { razorpay_order_id: o.orderId } });
        return paid(r, packName, o.amount);
      }
      await loadCheckout();
      const rz = new window.Razorpay({
        key: o.keyId, order_id: o.orderId, amount: o.amount, currency: o.currency,
        name: "Prototype v1", description: `${o.credits} credits`, prefill: o.prefill,
        theme: { color: "#0F3D33" },
        handler: async (resp) => {
          try { paid(await api("/api/payments/verify", { body: resp }), packName, o.amount); }
          catch (e) { a.toast("Payment received. Credits will appear in a minute"); setTimeout(loadMe, 5000); }
        },
        modal: { ondismiss: () => { btn.disabled = false; btn.textContent = label; } },
      });
      rz.on("payment.failed", () => a.toast("Payment failed. No money was taken"));
      rz.open();
    } catch (e) {
      a.toast(msg(e)); btn.disabled = false; btn.textContent = label;
    }
  }

  /* ---------- generation ---------- */
  // Library images are sent by path (the server reads them). Uploads are resized to JPEG in the browser.
  function toJpeg(src, max = 2048) {
    if (!src) return Promise.resolve(null);
    if (/^img\/[a-z0-9_]+\.jpg$/i.test(src)) return Promise.resolve(src);
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
        const c = document.createElement("canvas");
        c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
        const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
        x.drawImage(im, 0, 0, c.width, c.height);
        res(c.toDataURL("image/jpeg", 0.9));
      };
      im.onerror = () => rej(new Error("bad_image"));
      im.src = src;
    });
  }
  function payload() {
    const a = A(), S = a.S;
    const onModel = S.mode === "model" || (S.mode === "cad" && S.cadOut === "model");
    const p = S.pick || {};
    let second = null;
    if (p.bm || p.bs) second = null; // the server loads the saved brand model or set
    else if (p.set) second = a.SETOK && a.SETOK[p.id] ? "img/" + p.id + ".jpg" : null; // library set: its photo, or the server describes it
    else if (p.id === "own" || p.bg === "custom") second = S.own;
    else if (onModel && /^m\d+$/.test(p.id || "")) second = "img/" + a.MPH[+p.id.slice(1)] + ".jpg";
    else if (p.ph) second = "img/" + p.ph + ".jpg";
    const scene = S.scene || (S.mode === "model" && !(p.id === "own" && S.ownMode === "keep") ? a.autoScene(S) : null);
    const mix = !!(a.isMix && a.isMix());
    const lite = (x) => x && { id: x.id, name: x.name, tag: x.tag, bg: x.bg, ph: x.ph, d: x.d };
    return {
      mode: S.mode, res: S.res, effort: S.effort, ratio: S.ratio,
      lookId: /^[0-9a-f-]{36}$/i.test(S.lookId || "") ? S.lookId : undefined,
      modelId: (S.mode === "cad" && S.designId) || p.bm || p.bs || undefined,
      images: { piece: S.mode === "cad" && S.designId ? null : mix ? S.mixUp[S.mix[0]] : S.upload, extra: mix ? S.mix.slice(1).map((i) => S.mixUp[i]) : undefined, second, ref: S.ref },
      options: { category: mix ? a.CATS[S.mix[0]][0] : a.catName(), pieces: mix ? a.mixList().map((c) => c[0]) : undefined, pose: a.poseNow ? a.poseNow() : S.pose, setId: p.set ? p.id : undefined, modelName: p.name, modelTag: p.tag, ownMode: S.ownMode, setName: p.name,
        scene: scene && { name: scene.name, d: scene.d }, light: S.light, grade: S.grade, frame: S.frame,
        brand: S.brand, brands: S.brands || (S.brand ? [S.brand] : []), brandUse: S.brandUse, brief: S.brief, refUse: S.refUse,
        cadOut: S.cadOut, metal: S.metal, stone: S.stone, finish: S.finish,
        enh: !!S.enh && S.mode !== "cad", eo: S.eo },
      ui: { pick: lite(p), scene: lite(scene), auto: !S.scene, ownMode: S.ownMode, refUse: S.refUse, metal: S.metal, stone: S.stone },
    };
  }
  function start() {
    const st = { done: false, output: null, error: null, jobId: null };
    (async () => {
      try {
        const b = payload();
        const [piece, second, ref, ...extra] = await Promise.all([toJpeg(b.images.piece), toJpeg(b.images.second), toJpeg(b.images.ref), ...(b.images.extra || []).map((x) => toJpeg(x))]);
        b.images = { piece, second, ref, extra: extra.length ? extra : undefined };
        const r = await api("/api/generate", { body: b });
        st.jobId = r.job.id; A().S.credits = r.credits;
        for (;;) {
          await new Promise((res) => setTimeout(res, 2000));
          const j = await api("/api/jobs/" + st.jobId);
          if (j.job.status === "done") { st.output = j.job.output; A().S.credits = j.credits; st.done = true; return; }
          if (j.job.status === "failed") { A().S.credits = j.credits; st.error = "generation_failed"; return; }
        }
      } catch (e) { st.error = e.message || "failed"; }
    })();
    return st;
  }
  function failed(st) {
    const a = A();
    a.toast(st.error === "generation_failed" ? "That photo didn't work out. Your credits were refunded" : msg({ message: st.error }));
    loadMe().then(() => a.setStep(3));
  }

  /* ---------- brand models ---------- */
  const SET_KEYS = ["kind", "name", "style", "brandColour", "brandColours", "notes", "surface", "surfaceColour", "display", "props", "backdrop", "light", "angle"];
  const SPEC_KEYS = ["kind", "name", "style", "brandColour", "brandColours", "outfitColour", "notes", "gender", "ethnicity", "age", "skin", "face", "hair", "hairColour", "makeup", "expression", "outfit", "neckline", "nails", "madeFor"];
  async function buildModel() {
    const a = A(), S = a.S, m = S.mb;
    if (!m.name.trim()) { a.toast("Give your model a name"); return; }
    const spec = {}; (m.kind === "set" ? SET_KEYS : SPEC_KEYS).forEach((k) => (spec[k] = m[k]));
    try {
      const r = await api("/api/models", { body: spec });
      S.credits = r.credits; m.id = r.model.id; m.phase = "gen"; a.render();
      for (;;) {
        await new Promise((res) => setTimeout(res, 2500));
        const j = await api("/api/models/" + m.id);
        S.credits = j.credits;
        if (j.model.status === "ready") { m.options = j.model.options; m.chosen = null; m.phase = "pick"; break; }
        if (j.model.status === "failed") { m.phase = "edit"; a.toast("That didn't work out. Your credits were refunded"); break; }
      }
      loadModels();
      if (S.mb === m && ["modelbuilder", "setbuilder"].includes(document.body.dataset.r)) a.render();
    } catch (e) {
      if (e.message === "insufficient_credits") return a.openSheet(`<h2>Not enough credits</h2><p class="mut" style="margin:6px 0 14px">Creating this needs ${a.MB || 15} credits. You have ${S.credits}.</p><button class="btn gld full" id="tp">Top up credits</button>`);
      m.phase = "edit"; a.toast(msg(e)); a.render();
    }
  }
  async function saveModel(btn) {
    const a = A(), m = a.S.mb;
    btn.disabled = true;
    try {
      const r = await api("/api/models/" + m.id, { method: "PATCH", body: { chosen: m.chosen, name: m.name } });
      a.mbSaved(r.model);
    } catch (e) { btn.disabled = false; a.toast(msg(e)); }
  }

  /* ---------- new designs ---------- */
  async function buildDesign() {
    const a = A(), S = a.S, d = S.ds;
    if (!d.name.trim()) { a.toast("Give your design a name"); return; }
    try {
      const image = d.source === "prompt" ? null : await toJpeg(d.input, 1600);
      const r = await api("/api/models", { body: { kind: "design", name: d.name, style: d.style, source: d.source, category: d.cat, metal: d.metal, stone: d.stone, detail: d.detail, take: d.take, prompt: d.prompt, notes: d.notes, image } });
      S.credits = r.credits; d.id = r.model.id; d.phase = "gen"; a.render();
      for (;;) {
        await new Promise((res) => setTimeout(res, 2500));
        const j = await api("/api/models/" + d.id);
        S.credits = j.credits;
        if (j.model.status === "ready") { d.options = j.model.options; d.chosen = null; d.phase = "pick"; break; }
        if (j.model.status === "failed") { d.phase = "edit"; a.toast("That didn't work out. Your credits were refunded"); break; }
      }
      loadModels();
      if (S.ds === d && document.body.dataset.r === "design") a.render();
    } catch (e) {
      if (e.message === "insufficient_credits") return a.openSheet(`<h2>Not enough credits</h2><p class="mut" style="margin:6px 0 14px">Creating designs needs ${a.MB} credits. You have ${S.credits}.</p><button class="btn gld full" id="tp">Top up credits</button>`);
      d.phase = "edit"; a.toast(msg(e)); a.render();
    }
  }
  async function saveDesign(btn) {
    const a = A(), S = a.S, d = S.ds;
    btn.disabled = true;
    try {
      const r = await api("/api/models/" + d.id, { method: "PATCH", body: { chosen: d.chosen, name: d.name } });
      S.models = [r.model, ...(S.models || []).filter((x) => x.id !== r.model.id)];
      d.phase = "saved"; a.toast(d.name + " saved to your designs"); a.render();
    } catch (e) { btn.disabled = false; a.toast(msg(e)); }
  }

  /* ---------- taps ---------- */
  function click(t, d) {
    const a = A();
    if (t.id === "g") { location.href = "/api/auth/google"; return true; }
    if (t.id === "otp") {
      const v = (document.getElementById("ph") || {}).value || "";
      if (!/^[6-9]\d{9}$/.test(v)) { a.toast("Enter a valid 10 digit mobile number"); return true; }
      phone = v;
      api("/api/auth/otp", { body: { phone } }).then(otpSheet, (e) => a.toast(msg(e)));
      return true;
    }
    if (t.id === "vf") {
      const code = (document.getElementById("code") || {}).value || "";
      if (!/^\d{6}$/.test(code)) { a.toast("Enter the 6 digit code"); return true; }
      t.disabled = true;
      api("/api/auth/verify", { body: { phone, code } })
        .then(loadMe)
        .then((me) => { a.closeSheet(); a.toast("Signed in"); a.goRep(me.user && me.user.role ? "dashboard" : "onboarding"); })
        .catch(() => { t.disabled = false; a.toast("Wrong code. Try again"); });
      return true;
    }
    if (t.id === "cont") { api("/api/me", { method: "PATCH", body: { role: a.S.role } }).catch(() => {}); return false; }
    if (t.id === "out") { api("/api/auth/logout", { body: {} }).catch(() => {}); return false; }
    if (d.pay) { pay(t, d.pay); return true; }
    if (t.id === "mbgo") { buildModel(); return true; }
    if (t.id === "mbsave") { saveModel(t); return true; }
    if (t.id === "dsgo") { buildDesign(); return true; }
    if (t.id === "dssave") { saveDesign(t); return true; }
    if (d.mbdel) { api("/api/models/" + d.mbdel, { method: "DELETE" }).catch(() => a.toast("Could not delete. Try again")); return false; }
    // Not built on the server yet: keep the UI honest instead of spending fake credits.
    if (d.up || t.id === "fxgo" || t.id === "fhgo") { a.closeSheet(); a.toast("Coming soon"); return true; }
    return false;
  }

  /* ---------- brand kit and saved looks ---------- */
  const isId = (x) => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x);
  async function loadKit() {
    const S = A().S;
    try {
      const [k, l] = await Promise.all([api("/api/brand-kit"), api("/api/looks")]);
      S.kit = Object.assign({}, S.kit, k.kit, { ref: null });
      S.looks = (l.looks || []).map((x) => ({ id: x.id, name: x.name, settings: x.settings, refJobId: x.ref_job_id }));
    } catch (e) { /* keep the local kit */ }
  }
  function saveKit() {
    const S = A().S, k = Object.assign({}, S.kit); delete k.ref;
    if (!isId(k.refJobId)) k.refJobId = null;
    api("/api/brand-kit", { method: "PUT", body: { kit: k } })
      .then((r) => { S.kit = Object.assign({}, S.kit, r.kit, { ref: S.kit.ref }); })
      .catch(() => A().toast("Could not save your brand kit. Try again"));
  }
  function saveLook(l) {
    const S = A().S;
    api("/api/looks", { body: { name: l.name, settings: l.settings, refJobId: isId(l.refJobId) ? l.refJobId : null } })
      .then((r) => { if (S.lookId === l.id) S.lookId = r.look.id; l.id = r.look.id; })
      .catch(() => A().toast("Could not save the look. Try again"));
  }
  function delLook(id) { if (isId(id)) api("/api/looks/" + id, { method: "DELETE" }).catch(() => {}); }

  async function boot() {
    try { await loadMe(); } catch (e) { /* offline: show signed-out app */ }
    if (A().S.user) await loadKit();
    const S = A().S, h = location.hash.slice(1);
    if (S.user && (!h || h === "login" || h === "home")) A().goRep(S.role ? "dashboard" : "onboarding");
    else A().render();
  }

  window.PV1 = { click, start, failed, boot, reload: loadMe, saveKit, saveLook, delLook };
})();
