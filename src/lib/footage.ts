import fs from "node:fs/promises";
import path from "node:path";
import { PATHS } from "./config";

/**
 * Real stock footage, with no API key and no cost.
 *
 * Mixkit publishes its whole free library as JSON-LD on category pages, so we
 * crawl it once (`npm run footage:catalogue`) into data/footage-catalogue.json
 * and match scenes against that catalogue locally. Clips are fetched on demand
 * at 1080p and cached under public/footage/clips, so a given clip is downloaded
 * once per machine no matter how many videos use it.
 *
 * Licence: Mixkit Free License — free for commercial use, no attribution
 * required, may be used in monetised videos. See https://mixkit.co/license/
 */

export type Shot = {
  /** The words being spoken while this shot is on screen. */
  text: string;
  start: number;
  end: number;
};

export type FootageClip = {
  id: string;
  name: string;
  description: string;
  url: string;
  category: string;
};

const CATALOGUE = path.join(PATHS.data, "footage-catalogue.json");
const CACHE = path.join(PATHS.root, "public", "footage", "clips");
const UA = "Mozilla/5.0 (compatible; FacelessStudio/1.0)";

let memo: FootageClip[] | null = null;

export async function catalogue(): Promise<FootageClip[]> {
  if (memo) return memo;
  const raw = await fs.readFile(CATALOGUE, "utf8").catch(() => "[]");
  try {
    memo = (JSON.parse(raw) as FootageClip[]).map((c) => ({
      ...c,
      // a handful of crawled rows carry trailing JSON fragments in the title
      name: c.name.replace(/".*$/, "").trim(),
      description: c.description.replace(/".*$/, "").trim(),
    }));
  } catch {
    memo = [];
  }
  return memo;
}

const STOP = new Set(
  "a an the and or of to in on for with that this it is are was were be been being you your we our they their his her its as at by from not but if then than so very more most much many into over under about after before while what which who whom whose how why when where all any both each few other some such only own same too can will just should now".split(
    " ",
  ),
);

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

/**
 * Cuts the narration into shots, so the picture changes with the script rather
 * than on a fixed timer: a shot runs for at most `maxShot` seconds, and always
 * breaks on a sentence boundary when the sentence is short enough to be one
 * shot. Each shot carries the words spoken over it, which is what the footage
 * is matched against.
 */
export function planShots(
  words: { w: string; start: number; end: number }[],
  durationSec: number,
  maxShot = 2.6,
): Shot[] {
  const spoken = words.filter((w) => w.w.trim());
  if (!spoken.length) return [];
  const total = Math.max(spoken[spoken.length - 1].end, durationSec || 0);
  const shots: Shot[] = [];
  let buf: typeof spoken = [];
  let start = 0;

  const flush = (end: number) => {
    if (!buf.length) return;
    shots.push({ text: buf.map((w) => w.w).join(" "), start, end });
    buf = [];
    start = end;
  };

  for (let i = 0; i < spoken.length; i++) {
    const w = spoken[i];
    if (!buf.length) start = Math.max(0, w.start - 0.05);
    buf.push(w);
    const span = w.end - start;
    const sentenceEnd = /[.!?…]$/.test(w.w) || /[,;:]$/.test(w.w);
    const next = spoken[i + 1];
    const gap = next ? next.start - w.end : 1;
    if ((sentenceEnd && span >= 1.0) || span >= maxShot || gap > 0.45) {
      flush(Math.min(w.end + 0.08, total));
    }
  }
  if (buf.length) flush(total);

  // nothing left dangling: close the last shot on the end of the video
  if (shots.length && shots[shots.length - 1].end < total) shots[shots.length - 1].end = total;
  return shots.filter((s) => s.end - s.start > 0.5);
}

type Index = {
  idf: Map<string, number>;
  name: Map<string, Set<string>>;
  desc: Map<string, Set<string>>;
  cat: Map<string, Set<string>>;
};

let index: Index | null = null;

function buildIndex(all: FootageClip[]): Index {
  const df = new Map<string, number>();
  const idx: Index = { idf: df, name: new Map(), desc: new Map(), cat: new Map() };
  for (const c of all) {
    const n = new Set(tokens(c.name));
    const d = new Set(tokens(c.description));
    const g = new Set(tokens(c.category.replace(/-/g, " ")));
    idx.name.set(c.id, n);
    idx.desc.set(c.id, d);
    idx.cat.set(c.id, g);
    for (const w of new Set([...n, ...d, ...g])) df.set(w, (df.get(w) || 0) + 1);
  }
  const total = Math.max(1, all.length);
  for (const [w, n] of df) df.set(w, Math.log(1 + total / n));
  return idx;
}

async function getIndex(): Promise<Index> {
  if (!index) index = buildIndex(await catalogue());
  return index;
}

/**
 * Relevance of one clip to one line of script.
 *
 * Words are weighted by how rare they are across the whole catalogue, so
 * "office tower" outranks "street" or "sun", which appear in hundreds of clips.
 * A hit in a clip's title counts three times a hit in its description, because
 * the title is what the clip is actually about.
 */
function relevance(idx: Index, clip: FootageClip, q: string[]): number {
  if (!q.length) return 0;
  const n = idx.name.get(clip.id) || new Set<string>();
  const d = idx.desc.get(clip.id) || new Set<string>();
  const g = idx.cat.get(clip.id) || new Set<string>();
  let s = 0;
  for (const w of q) {
    const idf = idx.idf.get(w) || 1;
    if (n.has(w)) s += idf * 3;
    else if (g.has(w)) s += idf * 1.8;
    else if (d.has(w)) s += idf;
  }
  return s / Math.sqrt(q.length);
}

/**
 * The clips that plausibly belong to this video at all: the strongest matches
 * for the topic. Scenes are then chosen inside that pool, which is what stops a
 * video about a city at night from cutting to a dog in a park.
 */
async function topicPool(topic: string, size = 80): Promise<FootageClip[]> {
  const all = await catalogue();
  const idx = await getIndex();
  const q = tokens(topic);
  if (!q.length) return all;
  return all
    .map((c) => ({ c, s: relevance(idx, c, q) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, Math.max(24, size))
    .filter((x) => x.s > 0)
    .map((x) => x.c);
}

async function already(file: string): Promise<boolean> {
  const st = await fs.stat(file).catch(() => null);
  return !!st && st.size > 100_000;
}

/** Downloads a clip once, then reuses the cached file for every later video. */
export async function ensureClip(clip: FootageClip): Promise<string | null> {
  await fs.mkdir(CACHE, { recursive: true });
  const dest = path.join(CACHE, `${clip.id}.mp4`);
  if (await already(dest)) return dest;
  try {
    const res = await fetch(clip.url, { headers: { "user-agent": UA } });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength < 100_000) return null;
    const tmp = `${dest}.part`;
    await fs.writeFile(tmp, buf);
    await fs.rename(tmp, dest);
    return dest;
  } catch {
    return null;
  }
}

/** One cached clip per shot, copied into the job's work dir. */
export async function footageForShots(
  shots: Shot[],
  workDir: string,
  topic = "",
): Promise<{ path: string; clip: FootageClip; shot: Shot }[]> {
  const pool = await topicPool(topic);
  const all = pool.length >= 12 ? pool : await catalogue();
  const idx = await getIndex();
  const used = new Set<string>();
  const out: { path: string; clip: FootageClip; shot: Shot }[] = [];
  let lastCategory = "";

  for (let i = 0; i < shots.length; i++) {
    const q = tokens(shots[i].text);
    const ranked = all
      .filter((c) => !used.has(c.id))
      .map((c) => ({ c, s: relevance(idx, c, q) - (c.category === lastCategory ? 0.4 : 0) }))
      .sort((a, b) => b.s - a.s);

    let placed = false;
    for (const r of ranked.slice(0, 25)) {
      used.add(r.c.id);
      const src = await ensureClip(r.c);
      if (!src) continue;
      const dest = path.join(workDir, `clip-${String(i).padStart(2, "0")}.mp4`);
      await fs.copyFile(src, dest);
      out.push({ path: dest, clip: r.c, shot: shots[i] });
      lastCategory = r.c.category;
      placed = true;
      break;
    }
    if (!placed) return [];
  }
  return out;
}

/** Kept for the CLI and older call sites: N shots spread over `durationSec`. */
export async function footageFor(scenes: string[], count: number, workDir: string) {
  const step = 1 / Math.max(1, count);
  const shots: Shot[] = scenes.slice(0, count).map((text, i) => ({ text, start: i * step * 100, end: (i + 1) * step * 100 }));
  return footageForShots(shots, workDir);
}
