import { NextResponse } from "next/server";

export const ok = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
export const unauthorized = () => fail("not_signed_in", 401);

/** Parses a data: URL into bytes. Rejects non-images and files over maxMB. */
export function parseDataUrl(u: unknown, maxMB = 12): { mime: string; data: Buffer } | null {
  if (typeof u !== "string") return null;
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(u);
  if (!m) return null;
  const data = Buffer.from(m[2], "base64");
  if (data.length > maxMB * 1024 * 1024) throw new Error("image_too_large");
  return { mime: m[1], data };
}
