import { NextResponse } from "next/server";
import { localMode } from "@/lib/config";
import { LOCAL_COOKIE, supabaseServer } from "@/lib/auth";

export async function POST() {
  if (!localMode) {
    const sb = await supabaseServer();
    await sb.auth.signOut();
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(LOCAL_COOKIE);
  return res;
}
