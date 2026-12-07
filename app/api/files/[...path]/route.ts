import { NextRequest, NextResponse } from "next/server";
import { localMode } from "@/lib/config";
import { requireUser } from "@/lib/auth";
import { store, Bucket } from "@/lib/store";

// Local mode only: serves saved images to their owner. In production, Supabase signed links are used.
export async function GET(_req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  if (!localMode) return new NextResponse("Not found", { status: 404 });
  const me = await requireUser();
  const { path: parts } = await ctx.params;
  const [bucket, ...rest] = parts;
  if (!me || !["inputs", "outputs"].includes(bucket) || rest[0] !== me.user.id || rest.some((p) => p.includes(".."))) {
    return new NextResponse("Not found", { status: 404 });
  }
  try {
    const data = await store.getFile(bucket as Bucket, rest.join("/"));
    const name = rest[rest.length - 1];
    const type = name.endsWith(".png") ? "image/png" : name.endsWith(".webp") ? "image/webp" : "image/jpeg";
    return new NextResponse(new Uint8Array(data), { headers: { "content-type": type, "cache-control": "private, max-age=3600" } });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
