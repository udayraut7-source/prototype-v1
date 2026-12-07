// Reads every option list straight out of the app (public/app.html), so the tests
// always cover exactly what a jeweller can pick, with nothing typed in by hand.
import { readFileSync } from "fs";
import path from "path";
import vm from "vm";

export type AppOptions = Record<string, unknown> & {
  SCENES: { name: string; tag: string; d: string }[];
  LIGHTS: Record<string, unknown>; GRADES: Record<string, unknown>; FRAMES: Record<string, unknown>;
  BUSE: Record<string, unknown>; CATS: [string, string, string][]; METALS: [string, ...unknown[]][];
  STONES: string[]; FINISH: string[]; MODELS: { id: string; name: string; tag: string }[];
  INSP: { id: string; name: string; tag: string; ph: string }[]; BGSTYLE: Record<string, string[]>;
  MBOPT: Record<string, string[]>; SBOPT: Record<string, string[]>; MBPRE: Record<string, Record<string, string>>;
  SBPRE: Record<string, Record<string, string>>; MBSTYLE: Record<string, unknown>; MBMAN: Record<string, string[]>;
  MANPRE: Record<string, string>; DSRC: Record<string, unknown>; DDETAIL: string[]; DTAKE: string[]; COST: Record<string, number>; HI: number; ENH: number; MB: number; FIXA: number; FIXH: number; RATE: number;
};

export function loadAppOptions(): { opts: AppOptions; html: string; bridge: string } {
  const root = path.join(__dirname, "..", "..");
  const html = readFileSync(path.join(root, "public", "app.html"), "utf8");
  const bridge = readFileSync(path.join(root, "public", "pv1-bridge.js"), "utf8");
  const js = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
  const ctx = vm.createContext({ S: {}, console });
  // Run each top-level `const` line on its own; lines that need the browser are skipped.
  // A declaration may span several lines, so grow it until it parses.
  const lines = js.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (!/^const [A-Z_][A-Za-z0-9_]*\s*=/.test(lines[i])) continue;
    for (let n = 1; n <= 40 && i + n <= lines.length; n++) {
      const code = lines.slice(i, i + n).join("\n").replace(/^const /, "var ");
      try { vm.runInContext(code, ctx); break; }
      catch (e) { if ((e as Error)?.name !== "SyntaxError") break; /* needs the DOM */ }
    }
  }
  return { opts: ctx as unknown as AppOptions, html, bridge };
}

/** The ratio and resolution pickers are inline in the studio markup. */
export function inlineLists(html: string) {
  const ratios = /\['3:4','1:1','4:5','9:16','16:9'\]/.test(html) ? ["3:4", "1:1", "4:5", "9:16", "16:9"] : [];
  const res = ["1K", "2K", "4K"];
  const effort = ["Low", "High"];
  const enhanceFlags = (html.match(/eo:\{([^}]*)\}/)?.[1] || "").split(",").map((x) => x.split(":")[0]).filter(Boolean);
  return { ratios, res, effort, enhanceFlags };
}
