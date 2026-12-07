// Who is signed in. Production uses Supabase Auth (cookies set by @supabase/ssr).
// Local mode uses a single built-in test user, turned on by a cookie.
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { config, localMode } from "./config";
import { store, Profile } from "./store";

export const LOCAL_COOKIE = "pv1_local";
export type User = { id: string; email: string | null; phone: string | null; name: string | null };

export async function supabaseServer() {
  const jar = await cookies();
  return createServerClient(config.supabaseUrl, config.supabaseAnon, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => list.forEach(({ name, value, options }) => jar.set(name, value, options)),
    },
  });
}

export async function getUser(): Promise<User | null> {
  if (localMode) {
    const jar = await cookies();
    const v = jar.get(LOCAL_COOKIE)?.value;
    if (!v) return null;
    return { id: "local-dev", email: v.includes("@") ? v : null, phone: v.startsWith("+") ? v : null, name: "Local tester" };
  }
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  const u = data.user;
  if (!u) return null;
  const meta = (u.user_metadata || {}) as Record<string, string>;
  return { id: u.id, email: u.email ?? null, phone: u.phone ?? null, name: meta.full_name || meta.name || null };
}

/** Signed-in user plus their profile row, or null. */
export async function requireUser(): Promise<{ user: User; profile: Profile } | null> {
  const user = await getUser();
  if (!user) return null;
  const profile = await store.ensureProfile(user.id, { name: user.name, email: user.email, phone: user.phone });
  return { user, profile };
}
