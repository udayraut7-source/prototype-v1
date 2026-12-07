import { NextRequest } from "next/server";
import { localMode } from "@/lib/config";
import { supabaseServer } from "@/lib/auth";
import { ok, fail } from "@/lib/http";

// Sends an SMS code to an Indian mobile number.
export async function POST(req: NextRequest) {
  const { phone } = await req.json().catch(() => ({}));
  if (!/^[6-9]\d{9}$/.test(String(phone || ""))) return fail("bad_phone");
  if (localMode) return ok({ sent: true, local: true, length: 6 });
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithOtp({ phone: "+91" + phone });
  if (error) return fail(error.message, 502);
  return ok({ sent: true, length: 6 });
}
