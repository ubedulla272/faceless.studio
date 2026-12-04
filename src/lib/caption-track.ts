import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { PATHS } from "./config";
import { CAPTION_MAP } from "./presets";
import type { Word } from "./tts";

const run = promisify(execFile);

/**
 * Some scripts (Devanagari, Bengali, Tamil, Arabic, Thai...) render unshaped
 * through libass on this FFmpeg build — conjuncts break into dotted circles.
 * For those languages the captions are rasterised by Pillow (which uses
 * Raqm/HarfBuzz) into a transparent QuickTime clip that the render overlays.
 */
export function needsCaptionTrack(language: string): boolean {
  return /^(hi|bn|ta|te|mr|gu|kn|ml|pa|ar|th|ur)/i.test(language);
}

const FONTS: Record<string, string> = {
  hi: "Noto Sans Devanagari",
  mr: "Noto Sans Devanagari",
  bn: "Noto Sans Bengali",
  ta: "Noto Sans Tamil",
  te: "Noto Sans Telugu",
  gu: "Noto Sans Gujarati",
  kn: "Noto Sans Kannada",
  ml: "Noto Sans Malayalam",
  pa: "Noto Sans Gurmukhi",
  ar: "Noto Sans Arabic",
  ur: "Noto Sans Arabic",
  th: "Noto Sans Thai",
};

/** ASS colour (&HAABBGGRR) -> #RRGGBB */
export function assColorToHex(ass: string): string {
  const m = /&H([0-9A-Fa-f]{2})?([0-9A-Fa-f]{6})/.exec(ass);
  if (!m) return "#FFFFFF";
  const bgr = m[2];
  const b = bgr.slice(0, 2);
  const g = bgr.slice(2, 4);
  const r = bgr.slice(4, 6);
  return `#${r}${g}${b}`.toUpperCase();
}

export async function buildCaptionTrack(opts: {
  workDir: string;
  words: Word[];
  durationSec: number;
  styleKey: string;
  language: string;
  accentHex?: string;
  textHex?: string;
  fontScale?: number;
  outName?: string;
  fps?: number;
}): Promise<string> {
  const style = CAPTION_MAP[opts.styleKey] || CAPTION_MAP["bold-yellow"];
  const lang = opts.language.split("-")[0].toLowerCase();
  const font = FONTS[lang] || "Noto Sans";
  const size = Math.round(style.size * (opts.fontScale ?? 1) * 0.92);
  const out = opts.outName || "captions.mov";

  const wordsFile = path.join(opts.workDir, "caption-words.json");
  await fs.writeFile(wordsFile, JSON.stringify({ words: opts.words }), "utf8");

  await run(
    process.env.PYTHON_BIN || "python3",
    [
      path.join(PATHS.root, "scripts", "caption_track.py"),
      "--words", wordsFile,
      "--out", path.join(opts.workDir, out),
      "--duration", String(opts.durationSec),
      "--fps", String(opts.fps || 24),
      "--font", font,
      "--size", String(size),
      "--accent", opts.accentHex || assColorToHex(style.accent),
      "--color", opts.textHex || assColorToHex(style.color),
      "--stroke", String(Math.max(2, Math.round(style.outline * 0.8))),
      "--max-words", "3",
      "--position", style.position === "center" ? "center" : "bottom",
    ],
    { timeout: 300_000, maxBuffer: 1024 * 1024 * 8 },
  );
  return out;
}
