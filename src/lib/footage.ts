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
    memo = JSON.parse(raw) as FootageClip[];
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

/** How well one clip answers one scene sentence. */
function score(clip: FootageClip, q: string[]): number {
  if (!q.length) return 0;
  const hay = new Set(tokens(`${clip.name} ${clip.description} ${clip.category.replace(/-/g, " ")}`));
  let hits = 0;
  for (const w of q) if (hay.has(w)) hits += 1.4;
  // partial credit for stems, which catches "city"/"cities", "build"/"buildings"
  for (const w of q) {
    if (w.length < 5) continue;
    const stem = w.slice(0, Math.max(4, w.length - 2));
    if (hay.has(stem)) hits += 0.7;
  }
  const density = hits / Math.sqrt(hay.size || 1);
  return hits + density;
}

/**
 * Pick `count` clips for a run of scene sentences: every scene gets its own
 * best match, and the same clip is never used twice in one video.
 */
export async function pickFootage(scenes: string[], count: number): Promise<FootageClip[]> {
  const all = await catalogue();
  if (!all.length) return [];
  const used = new Set<string>();
  const out: FootageClip[] = [];
  const queries = scenes.length ? scenes : ["cinematic b-roll"];

  for (let i = 0; i < count; i++) {
    const q = tokens(queries[i % queries.length] || "");
    const ranked = all
      .filter((c) => !used.has(c.id))
      .map((c) => ({ c, s: score(c, q) }))
      .sort((a, b) => b.s - a.s);
    const best = ranked[0];
    // nothing relevant for this scene: fall back to the least-used category
    // rather than repeating a clip that is already on screen
    const pick = best && best.s > 0 ? best.c : all.filter((c) => !used.has(c.id))[Math.floor(Math.random() * (all.length - used.size))];
    if (!pick) break;
    used.add(pick.id);
    out.push(pick);
  }
  return out;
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

/** Clips for a whole video, cached and copied into the job's work dir. */
export async function footageFor(
  scenes: string[],
  count: number,
  workDir: string,
): Promise<{ path: string; clip: FootageClip }[]> {
  const picked = await pickFootage(scenes, count);
  const out: { path: string; clip: FootageClip }[] = [];
  for (let i = 0; i < picked.length; i++) {
    const src = await ensureClip(picked[i]);
    if (!src) continue;
    const dest = path.join(workDir, `clip-${String(i).padStart(2, "0")}.mp4`);
    await fs.copyFile(src, dest);
    out.push({ path: dest, clip: picked[i] });
  }
  return out;
}
