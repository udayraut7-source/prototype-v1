// Data access. Two backends with the same interface:
//  - Supabase (production): Postgres tables + private storage buckets.
//  - Local (no keys): a JSON file in .data/ and image files on disk.
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import { config, localMode } from "./config";
import { FREE_CREDITS } from "./pricing";

export type Profile = { id: string; name: string | null; email: string | null; phone: string | null; role: string | null; credits: number };
export type Job = {
  id: string; user_id: string; mode: string; status: "queued" | "running" | "done" | "failed";
  options: Record<string, unknown>; cost: number; provider: string | null; prompt: string | null;
  inputs: string[]; output_path: string | null; error: string | null; created_at: string; finished_at: string | null;
};
export type Payment = {
  id: string; user_id: string; pack: string; credits: number; amount_paise: number; gst_paise: number;
  razorpay_order_id: string | null; razorpay_payment_id: string | null; status: "created" | "paid" | "failed"; created_at: string;
};
export type BrandModel = {
  id: string; user_id: string; kind: "model" | "set" | "design"; name: string; status: "creating" | "ready" | "failed";
  spec: Record<string, unknown>; options: string[]; chosen: number | null; error: string | null; created_at: string;
};
export type SavedLook = { id: string; user_id: string; name: string; settings: Record<string, unknown>; seed: number; ref_job_id: string | null; created_at: string };
export type Bucket = "inputs" | "outputs";

export interface Store {
  ensureProfile(id: string, seed: Partial<Profile>): Promise<Profile>;
  getProfile(id: string): Promise<Profile | null>;
  updateProfile(id: string, patch: Partial<Pick<Profile, "name" | "role">>): Promise<void>;
  spendCredits(id: string, amount: number, reason: string, ref: string | null): Promise<number>;
  addCredits(id: string, amount: number, reason: string, ref: string | null): Promise<number>;
  createJob(j: Omit<Job, "created_at" | "finished_at" | "output_path" | "error" | "status">): Promise<Job>;
  updateJob(id: string, patch: Partial<Job>): Promise<void>;
  getJob(id: string): Promise<Job | null>;
  listJobs(userId: string, limit: number): Promise<Job[]>;
  createPayment(p: Omit<Payment, "id" | "created_at" | "status" | "razorpay_payment_id">): Promise<Payment>;
  getPaymentByOrder(orderId: string): Promise<Payment | null>;
  /** Marks paid exactly once and adds credits. Returns new balance, or null if already paid. */
  completePayment(orderId: string, paymentId: string): Promise<number | null>;
  createModel(m: Pick<BrandModel, "id" | "user_id" | "kind" | "name" | "spec">): Promise<BrandModel>;
  updateModel(id: string, patch: Partial<BrandModel>): Promise<void>;
  getModel(id: string): Promise<BrandModel | null>;
  listModels(userId: string): Promise<BrandModel[]>;
  deleteModel(id: string): Promise<void>;
  getKit(userId: string): Promise<Record<string, unknown> | null>;
  saveKit(userId: string, kit: Record<string, unknown>): Promise<void>;
  createLook(l: Omit<SavedLook, "created_at">): Promise<SavedLook>;
  getLook(id: string): Promise<SavedLook | null>;
  listLooks(userId: string): Promise<SavedLook[]>;
  deleteLook(id: string): Promise<void>;
  putFile(bucket: Bucket, key: string, data: Buffer, contentType: string): Promise<void>;
  getFile(bucket: Bucket, key: string): Promise<Buffer>;
  fileUrl(bucket: Bucket, key: string): Promise<string>;
}

/* ------------------------------ Supabase ------------------------------ */
class SupabaseStore implements Store {
  db: SupabaseClient;
  constructor() {
    this.db = createClient(config.supabaseUrl, config.supabaseService, { auth: { persistSession: false } });
  }
  private must<T>(r: { data: T; error: { message: string } | null }): T {
    if (r.error) throw new Error(r.error.message);
    return r.data;
  }
  async ensureProfile(id: string, seed: Partial<Profile>) {
    // The sign-up trigger creates the profile; this is a fallback.
    const p = await this.getProfile(id);
    if (p) return p;
    this.must(await this.db.from("profiles").insert({ id, name: seed.name ?? null, email: seed.email ?? null, phone: seed.phone ?? null, credits: 0 }));
    await this.addCredits(id, FREE_CREDITS, "welcome", null);
    return (await this.getProfile(id))!;
  }
  async getProfile(id: string) {
    return this.must(await this.db.from("profiles").select("*").eq("id", id).maybeSingle()) as Profile | null;
  }
  async updateProfile(id: string, patch: Partial<Pick<Profile, "name" | "role">>) {
    this.must(await this.db.from("profiles").update(patch).eq("id", id));
  }
  async spendCredits(id: string, amount: number, reason: string, ref: string | null) {
    const r = await this.db.rpc("spend_credits", { p_user: id, p_amount: amount, p_reason: reason, p_ref: ref });
    if (r.error) throw new Error(r.error.message.includes("insufficient_credits") ? "insufficient_credits" : r.error.message);
    return r.data as number;
  }
  async addCredits(id: string, amount: number, reason: string, ref: string | null) {
    return this.must(await this.db.rpc("add_credits", { p_user: id, p_amount: amount, p_reason: reason, p_ref: ref })) as number;
  }
  async createJob(j: Parameters<Store["createJob"]>[0]) {
    return this.must(await this.db.from("jobs").insert(j).select("*").single()) as Job;
  }
  async updateJob(id: string, patch: Partial<Job>) {
    this.must(await this.db.from("jobs").update(patch).eq("id", id));
  }
  async getJob(id: string) {
    return this.must(await this.db.from("jobs").select("*").eq("id", id).maybeSingle()) as Job | null;
  }
  async listJobs(userId: string, limit: number) {
    return this.must(await this.db.from("jobs").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(limit)) as Job[];
  }
  async createPayment(p: Parameters<Store["createPayment"]>[0]) {
    return this.must(await this.db.from("payments").insert(p).select("*").single()) as Payment;
  }
  async getPaymentByOrder(orderId: string) {
    return this.must(await this.db.from("payments").select("*").eq("razorpay_order_id", orderId).maybeSingle()) as Payment | null;
  }
  async completePayment(orderId: string, paymentId: string) {
    return this.must(await this.db.rpc("complete_payment", { p_order: orderId, p_payment: paymentId })) as number | null;
  }
  async createModel(m: Parameters<Store["createModel"]>[0]) {
    return this.must(await this.db.from("brand_models").insert({ ...m, status: "creating", options: [] }).select("*").single()) as BrandModel;
  }
  async updateModel(id: string, patch: Partial<BrandModel>) {
    this.must(await this.db.from("brand_models").update(patch).eq("id", id));
  }
  async getModel(id: string) {
    return this.must(await this.db.from("brand_models").select("*").eq("id", id).maybeSingle()) as BrandModel | null;
  }
  async listModels(userId: string) {
    return this.must(await this.db.from("brand_models").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(50)) as BrandModel[];
  }
  async deleteModel(id: string) {
    this.must(await this.db.from("brand_models").delete().eq("id", id));
  }
  async getKit(userId: string) {
    const r = this.must(await this.db.from("brand_kits").select("kit").eq("user_id", userId).maybeSingle()) as { kit: Record<string, unknown> } | null;
    return r?.kit ?? null;
  }
  async saveKit(userId: string, kit: Record<string, unknown>) {
    this.must(await this.db.from("brand_kits").upsert({ user_id: userId, kit, updated_at: new Date().toISOString() }));
  }
  async createLook(l: Omit<SavedLook, "created_at">) {
    return this.must(await this.db.from("saved_looks").insert(l).select("*").single()) as SavedLook;
  }
  async getLook(id: string) {
    return this.must(await this.db.from("saved_looks").select("*").eq("id", id).maybeSingle()) as SavedLook | null;
  }
  async listLooks(userId: string) {
    return this.must(await this.db.from("saved_looks").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(50)) as SavedLook[];
  }
  async deleteLook(id: string) {
    this.must(await this.db.from("saved_looks").delete().eq("id", id));
  }
  async putFile(bucket: Bucket, key: string, data: Buffer, contentType: string) {
    this.must(await this.db.storage.from(bucket).upload(key, data, { contentType, upsert: true }));
  }
  async getFile(bucket: Bucket, key: string) {
    const blob = this.must(await this.db.storage.from(bucket).download(key)) as Blob;
    return Buffer.from(await blob.arrayBuffer());
  }
  async fileUrl(bucket: Bucket, key: string) {
    const r = this.must(await this.db.storage.from(bucket).createSignedUrl(key, 60 * 60)) as { signedUrl: string };
    return r.signedUrl;
  }
}

/* ------------------------------- Local -------------------------------- */
type LocalDB = { profiles: Profile[]; ledger: unknown[]; jobs: Job[]; payments: Payment[]; models?: BrandModel[]; kits?: Record<string, Record<string, unknown>>; looks?: SavedLook[] };
const DATA_DIR = path.join(process.cwd(), ".data");
const DB_FILE = path.join(DATA_DIR, "db.json");

class LocalStore implements Store {
  private lock: Promise<unknown> = Promise.resolve();
  private async tx<T>(fn: (db: LocalDB) => T | Promise<T>): Promise<T> {
    // Serialise writes so credit changes cannot race.
    const run = this.lock.then(async () => {
      await fs.mkdir(DATA_DIR, { recursive: true });
      let db: LocalDB;
      try { db = JSON.parse(await fs.readFile(DB_FILE, "utf8")); } catch { db = { profiles: [], ledger: [], jobs: [], payments: [] }; }
      const out = await fn(db);
      await fs.writeFile(DB_FILE + ".tmp", JSON.stringify(db, null, 1));
      await fs.rename(DB_FILE + ".tmp", DB_FILE);
      return out;
    });
    this.lock = run.catch(() => undefined);
    return run;
  }
  private now() { return new Date().toISOString(); }
  async ensureProfile(id: string, seed: Partial<Profile>) {
    return this.tx((db) => {
      let p = db.profiles.find((x) => x.id === id);
      if (!p) {
        p = { id, name: seed.name ?? "Jeweller", email: seed.email ?? null, phone: seed.phone ?? null, role: null, credits: FREE_CREDITS };
        db.profiles.push(p);
        db.ledger.push({ user_id: id, delta: FREE_CREDITS, balance: FREE_CREDITS, reason: "welcome", ref: null, created_at: this.now() });
      }
      return { ...p };
    });
  }
  async getProfile(id: string) {
    return this.tx((db) => { const p = db.profiles.find((x) => x.id === id); return p ? { ...p } : null; });
  }
  async updateProfile(id: string, patch: Partial<Pick<Profile, "name" | "role">>) {
    await this.tx((db) => { const p = db.profiles.find((x) => x.id === id); if (p) Object.assign(p, patch); });
  }
  async spendCredits(id: string, amount: number, reason: string, ref: string | null) {
    return this.tx((db) => {
      const p = db.profiles.find((x) => x.id === id);
      if (!p || p.credits < amount) throw new Error("insufficient_credits");
      p.credits -= amount;
      db.ledger.push({ user_id: id, delta: -amount, balance: p.credits, reason, ref, created_at: this.now() });
      return p.credits;
    });
  }
  async addCredits(id: string, amount: number, reason: string, ref: string | null) {
    return this.tx((db) => {
      const p = db.profiles.find((x) => x.id === id);
      if (!p) throw new Error("no_profile");
      p.credits += amount;
      db.ledger.push({ user_id: id, delta: amount, balance: p.credits, reason, ref, created_at: this.now() });
      return p.credits;
    });
  }
  async createJob(j: Parameters<Store["createJob"]>[0]) {
    return this.tx((db) => {
      const job: Job = { ...j, status: "queued", output_path: null, error: null, created_at: this.now(), finished_at: null };
      db.jobs.push(job);
      return { ...job };
    });
  }
  async updateJob(id: string, patch: Partial<Job>) {
    await this.tx((db) => { const j = db.jobs.find((x) => x.id === id); if (j) Object.assign(j, patch); });
  }
  async getJob(id: string) {
    return this.tx((db) => { const j = db.jobs.find((x) => x.id === id); return j ? { ...j } : null; });
  }
  async listJobs(userId: string, limit: number) {
    return this.tx((db) => db.jobs.filter((j) => j.user_id === userId).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit));
  }
  async createPayment(p: Parameters<Store["createPayment"]>[0]) {
    return this.tx((db) => {
      const pay: Payment = { ...p, id: crypto.randomUUID(), status: "created", razorpay_payment_id: null, created_at: this.now() };
      db.payments.push(pay);
      return { ...pay };
    });
  }
  async getPaymentByOrder(orderId: string) {
    return this.tx((db) => { const p = db.payments.find((x) => x.razorpay_order_id === orderId); return p ? { ...p } : null; });
  }
  async completePayment(orderId: string, paymentId: string) {
    return this.tx((db) => {
      const pay = db.payments.find((x) => x.razorpay_order_id === orderId);
      if (!pay || pay.status === "paid") return null;
      pay.status = "paid"; pay.razorpay_payment_id = paymentId;
      const p = db.profiles.find((x) => x.id === pay.user_id)!;
      p.credits += pay.credits;
      db.ledger.push({ user_id: p.id, delta: pay.credits, balance: p.credits, reason: "purchase", ref: pay.id, created_at: this.now() });
      return p.credits;
    });
  }
  async createModel(m: Parameters<Store["createModel"]>[0]) {
    return this.tx((db) => {
      const row: BrandModel = { ...m, status: "creating", options: [], chosen: null, error: null, created_at: this.now() };
      (db.models ??= []).push(row);
      return { ...row };
    });
  }
  async updateModel(id: string, patch: Partial<BrandModel>) {
    await this.tx((db) => { const r = (db.models ?? []).find((x) => x.id === id); if (r) Object.assign(r, patch); });
  }
  async getModel(id: string) {
    return this.tx((db) => { const r = (db.models ?? []).find((x) => x.id === id); return r ? { ...r } : null; });
  }
  async listModels(userId: string) {
    return this.tx((db) => (db.models ?? []).filter((x) => x.user_id === userId).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 50));
  }
  async deleteModel(id: string) {
    await this.tx((db) => { db.models = (db.models ?? []).filter((x) => x.id !== id); });
  }
  async getKit(userId: string) {
    return this.tx((db) => (db.kits ?? {})[userId] ?? null);
  }
  async saveKit(userId: string, kit: Record<string, unknown>) {
    await this.tx((db) => { (db.kits ??= {})[userId] = kit; });
  }
  async createLook(l: Omit<SavedLook, "created_at">) {
    return this.tx((db) => { const row = { ...l, created_at: this.now() }; (db.looks ??= []).push(row); return { ...row }; });
  }
  async getLook(id: string) {
    return this.tx((db) => { const r = (db.looks ?? []).find((x) => x.id === id); return r ? { ...r } : null; });
  }
  async listLooks(userId: string) {
    return this.tx((db) => (db.looks ?? []).filter((x) => x.user_id === userId).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 50));
  }
  async deleteLook(id: string) {
    await this.tx((db) => { db.looks = (db.looks ?? []).filter((x) => x.id !== id); });
  }
  private filePath(bucket: Bucket, key: string) {
    const safe = key.replace(/\.\./g, "").replace(/^\/+/, "");
    return path.join(DATA_DIR, "files", bucket, safe);
  }
  async putFile(bucket: Bucket, key: string, data: Buffer) {
    const f = this.filePath(bucket, key);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, data);
  }
  async getFile(bucket: Bucket, key: string) {
    return fs.readFile(this.filePath(bucket, key));
  }
  async fileUrl(bucket: Bucket, key: string) {
    return `/api/files/${bucket}/${key}`;
  }
}

const g = globalThis as unknown as { __pv1store?: Store };
export const store: Store = g.__pv1store ?? (g.__pv1store = localMode ? new LocalStore() : new SupabaseStore());
