import { NextRequest, NextResponse } from "next/server";
import { config } from "@/lib/config";
import { supabaseServer } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  if (code) {
    const sb = await supabaseServer();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/#dashboard", config.appUrl));
  }
  return NextResponse.redirect(new URL("/#login", config.appUrl));
}
