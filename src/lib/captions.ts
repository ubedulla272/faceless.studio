import { CAPTION_MAP, type CaptionStyle } from "./presets";
import type { Word } from "./tts";

export type CaptionOptions = {
  styleKey: string;
  accentHex?: string;
  textHex?: string;
  maxWords?: number;
  fontScale?: number;
  /** Overrides the preset font — needed for non-Latin scripts. */
  font?: string;
};

/** #RRGGBB -> ASS &HAABBGGRR (alpha 00 = opaque) */
export function assColor(hex: string, alpha = "00") {
  const h = hex.replace("#", "");
  const r = h.slice(0, 2);
  const g = h.slice(2, 4);
  const b = h.slice(4, 6);
  return `&H${alpha}${b}${g}${r}`.toUpperCase();
}

const ts = (s: number) => {
  const t = Math.max(0, s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = Math.floor(t % 60);
  const cs = Math.floor((t - Math.floor(t)) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
};

const esc = (s: string) => s.replace(/\\/g, "/").replace(/\{/g, "(").replace(/\}/g, ")");

function chunkWords(words: Word[], maxWords: number): Word[][] {
  const out: Word[][] = [];
  let cur: Word[] = [];
  for (const w of words) {
    cur.push(w);
    const endsSentence = /[.!?…]$/.test(w.w);
    const long = cur.map((x) => x.w).join(" ").length >= 19;
    if (cur.length >= maxWords || endsSentence || long) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Greedy line wrap over word indices, max `perLine` chars per line. */
function layoutLines(tokens: string[], perLine = 17): number[][] {
  const lines: number[][] = [];
  let line: number[] = [];
  let len = 0;
  tokens.forEach((tok, i) => {
    const add = (len ? 1 : 0) + tok.length;
    if (len + add > perLine && line.length) {
      lines.push(line);
      line = [i];
      len = tok.length;
    } else {
      line.push(i);
      len += add;
    }
  });
  if (line.length) lines.push(line);
  if (lines.length > 2) {
    // collapse to two lines so captions never overflow the 1080x1920 frame
    const merged = lines.flat();
    const half = Math.ceil(merged.length / 2);
    return [merged.slice(0, half), merged.slice(half)];
  }
  return lines;
}

function renderChunk(tokens: string[], highlight: number, style: CaptionStyle, perLine = 17): string {
  return layoutLines(tokens, perLine)
    .map((line) =>
      line
        .map((idx) => {
          if (idx !== highlight) return tokens[idx];
          return `{\\c${style.accent}\\fscx104\\fscy104}${tokens[idx]}{\\c${style.color}\\fscx100\\fscy100}`;
        })
        .join(" "),
    )
    .join("\\N");
}

export function buildAss(words: Word[], opts: CaptionOptions, durationSec: number): string {
  const base: CaptionStyle = CAPTION_MAP[opts.styleKey] || CAPTION_MAP["bold-yellow"];
  const style: CaptionStyle = {
    ...base,
    font: opts.font || base.font,
    color: opts.textHex ? assColor(opts.textHex) : base.color,
    accent: opts.accentHex ? assColor(opts.accentHex) : base.accent,
    size: Math.round(base.size * (opts.fontScale ?? 1)),
  };
  const maxWords = opts.maxWords ?? 3;
  const perLine = maxWords >= 4 ? 22 : 17;

  const punch = opts.styleKey === "punch";
  const alignment = style.position === "center" ? 5 : 2;
  const marginV = style.position === "center" ? 0 : style.position === "lower-third" ? 620 : punch ? 470 : 380;
  const borderStyle = style.boxed ? 3 : 1;
  const back = style.boxed ? "&H99000000" : "&HA0000000";

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,${style.font},${style.size},${style.color},${style.color},${style.outlineColor},${back},-1,0,0,0,100,100,${style.boxed ? 0 : 0.6},0,${borderStyle},${opts.fontScale ? Math.max(1, Math.round(style.outline * opts.fontScale)) : style.outline},${style.shadow},${alignment},80,80,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  // Devanagari and other Indic scripts have no case; keep the authored form.
  const upper = style.uppercase && /^[\x00-\x7F\s]*$/.test(words.map((w) => w.w).join(" "));
  const chunks = chunkWords(
    words.filter((w) => w.w.trim()),
    maxWords,
  );
  const lines: string[] = [];

  chunks.forEach((chunk, ci) => {
    if (!chunk.length) return;
    const chunkStart = Math.max(0, chunk[0].start - 0.04);
    const nextChunk = chunks[ci + 1];
    const chunkEnd = Math.min(
      durationSec + 0.4,
      nextChunk?.[0]?.start ? nextChunk[0].start - 0.02 : chunk[chunk.length - 1].end + 0.45,
    );
    const tokens = chunk.map((w) => esc(upper ? w.w.toUpperCase() : w.w));

    chunk.forEach((w, wi) => {
      const start = wi === 0 ? chunkStart : Math.max(chunkStart, w.start - 0.03);
      const end = wi === chunk.length - 1 ? chunkEnd : Math.min(chunkEnd, chunk[wi + 1].start - 0.03);
      if (end <= start) return;
      const intro = wi === 0 ? (punch ? "{\\fad(50,0)\\fscx118\\fscy118\\t(0,110,\\fscx100\\fscy100)}" : "{\\fad(90,0)}") : punch ? "{\\fscx97\\fscy97\\t(0,70,\\fscx100\\fscy100)}" : "";
      lines.push(`Dialogue: 0,${ts(start)},${ts(end)},Cap,,0,0,0,,${intro}${renderChunk(tokens, wi, style, perLine)}`);
    });
  });

  return header + lines.join("\n") + "\n";
}

export function plainPreview(words: Word[], opts: CaptionOptions): { text: string; start: number; end: number }[] {
  const maxWords = opts.maxWords ?? 3;
  return chunkWords(words, maxWords).map((c) => ({
    text: c.map((w) => w.w).join(" "),
    start: c[0].start,
    end: c[c.length - 1].end,
  }));
}

/* --------------------------------------------------------------- slideshow */

export type SlideCaption = { text: string; subtext?: string; start: number; end: number };

export function buildSlideAss(slides: SlideCaption[], styleKey: string, total: number): string {
  const base = CAPTION_MAP[styleKey] || CAPTION_MAP["bold-yellow"];
  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Head,${base.font},88,${base.color},${base.color},&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,5,3,5,80,80,0,1
Style: Sub,${base.font},44,&H00E8E8E8,&H00E8E8E8,&H00000000,&H80000000,0,0,0,0,100,100,1,0,1,3,1,5,90,90,0,1
Style: Kicker,${base.font},38,${base.accent},${base.accent},&H00000000,&H80000000,-1,0,0,0,100,100,4,0,1,2,0,2,80,80,150,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const lines: string[] = [];
  slides.forEach((s, i) => {
    const t = esc(s.text);
    lines.push(`Dialogue: 0,${ts(s.start)},${ts(s.end)},Head,,0,0,0,,{\\an5\\pos(540,720)\\q1\\fad(220,160)\\fscx104\\fscy104\\t(0,260,\\fscx100\\fscy100)}${t}`);
    if (s.subtext) {
      lines.push(`Dialogue: 0,${ts(s.start + 0.12)},${ts(s.end)},Sub,,0,0,0,,{\\an5\\pos(540,1010)\\fad(260,160)}${esc(s.subtext)}`);
    }
    lines.push(`Dialogue: 1,${ts(s.start)},${ts(s.end)},Kicker,,0,0,0,,{\\an2\\pos(540,1800)\\fad(200,0)}PART ${i + 1}/${String(slides.length).padStart(2, "0")}`);
  });
  // progress bar as a 4px accent line at the very bottom
  const pct = (a: number, b: number) => ({ x1: 0, x2: 1080 * (b / total) });
  slides.forEach((s) => {
    const { x2 } = pct(s.start, s.end);
    lines.push(
      `Dialogue: 2,${ts(s.start)},${ts(s.end)},Kicker,,0,0,0,,{\\p1\\an7\\pos(0,1908)\\c${base.accent}\\alpha&H60&}m 0 0 l ${Math.round(x2)} 0 l ${Math.round(x2)} 12 l 0 12{\\p0}`,
    );
  });
  return header + lines.join("\n") + "\n";
}
