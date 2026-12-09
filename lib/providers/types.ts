export type InImage = { mime: string; data: Buffer };
export type GenRequest = { prompt: string; images: InImage[]; ratio: string; res: "1K" | "2K" | "4K"; seed?: number };
export type GenResult = { mime: string; data: Buffer; model: string };
export interface Provider { name: string; generate(r: GenRequest): Promise<GenResult> }
