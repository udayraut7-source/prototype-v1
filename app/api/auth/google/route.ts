import { NextResponse } from "next/server";
import { config, localMode } from "@/lib/config";
import { LOCAL_COOKIE, supabaseServer } from "@/lib/auth";

export async function GET() {
  if (localMode) {
    const res = NextResponse.redirect(new URL("/#dashboard", config.appUrl));
    res.cookies.set(LOCAL_COOKIE, "dev@local", { httpOnly: true, sameSite: "lax", path: "/" });
    return res;
  }
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${config.appUrl}/api/auth/callback` },
  });
  if (error || !data.url) return NextResponse.redirect(new URL("/#login", config.appUrl));
  return NextResponse.redirect(data.url);
}
