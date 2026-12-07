import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { store } from "@/lib/store";
import { jobView } from "@/lib/jobs";
import { ok, fail, unauthorized } from "@/lib/http";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  if (!me) return unauthorized();
  const { id } = await ctx.params;
  const job = await store.getJob(id);
  if (!job || job.user_id !== me.user.id) return fail("not_found", 404);
  const profile = await store.getProfile(me.user.id);
  return ok({ job: await jobView(job), credits: profile?.credits ?? 0 });
}
