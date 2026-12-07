import { requireUser } from "@/lib/auth";
import { store } from "@/lib/store";
import { jobView } from "@/lib/jobs";
import { ok, unauthorized } from "@/lib/http";

// The jeweller's gallery: latest photoshoots first.
export async function GET() {
  const me = await requireUser();
  if (!me) return unauthorized();
  const jobs = await store.listJobs(me.user.id, 100);
  return ok({ jobs: await Promise.all(jobs.map(jobView)) });
}
