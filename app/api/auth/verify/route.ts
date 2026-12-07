import { NextRequest, NextResponse } from "next/server";
import { localMode } from "@/lib/config";
import { LOCAL_COOKIE, supabaseServer } from "@/lib/auth";
import { ok, fail } from "@/lib/http";

export async function POST(req: NextRequest) {
  const { phone, code } = await req.json().catch(() => ({}));
  if (!/^[6-9]\d{9}$/.test(String(phone || "")) || !/^\d{4,8}$/.test(String(code || ""))) return fail("bad_code");
  if (localMode) {
    const res = NextResponse.json({ ok: true });
    res.cookies.set(LOCAL_COOKIE, "+91" + phone, { httpOnly: true, sameSite: "lax", path: "/" });
    return res;
  }
  const sb = await supabaseServer();
  const { error } = await sb.auth.verifyOtp({ phone: "+91" + phone, token: String(code), type: "sms" });
  if (error) return fail("wrong_code", 401);
  return ok({ ok: true });
}
