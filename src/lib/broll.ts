import fs from "node:fs/promises";
import path from "node:path";
import { PATHS } from "./config";

export type BrollImage = { path: string; source: string; query: string; credit?: string };

/** Bundled, procedurally generated CC0 plates — one folder per visual style. */
async function bundled(style: string, count: number, workDir: string, seed: number, offset = 0): Promise<BrollImage[]> {
  let dir = path.join(PATHS.broll, style);
  const exists = await fs.stat(dir).then(() => true).catch(() => false);
  if (!exists) dir = path.join(PATHS.broll, "cinematic");
  const files = (await fs.readdir(dir)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
  if (!files.length) throw new Error("No bundled B-roll found. Run `npm run assets`.");

  // deterministic shuffle so a video's B-roll is stable across re-renders
  const ordered = files.map((f, i) => ({ f, k: ((i + 1) * 2654435761 + seed * 40503) % 1000003 })).sort((a, b) => a.k - b.k);
  const out: BrollImage[] = [];
  for (let i = 0; i < count; i++) {
    const file = ordered[i % ordered.length].f;
    const src = path.join(dir, file);
    const dest = path.join(workDir, `broll-${String(offset + i).padStart(2, "0")}.jpg`);
    // fresh copy per job: the renderer may grade/crop them independently
    await fs.copyFile(src, dest);
    out.push({ path: dest, source: "bundled-cc0", query: "abstract background" });
  }
  return out;
}

async function download(url: string, dest: string): Promise<boolean> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": "FacelessStudio/1.0" } });
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 12_000) return false;
    await fs.writeFile(dest, buf);
    return true;
  } catch {
    return false;
  }
}

async function pexels(queries: string[], count: number, workDir: string): Promise<BrollImage[]> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return [];
  const out: BrollImage[] = [];
  const seen = new Set<string>();
  for (const q of queries) {
    if (out.length >= count) break;
    try {
      const res = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&orientation=portrait&per_page=4&size=large`,
        { headers: { Authorization: key }, cache: "no-store" },
      );
      if (!res.ok) continue;
      const data = (await res.json()) as { photos?: { id: number; src: { portrait: string; large2x: string }; photographer: string }[] };
      for (const p of data.photos || []) {
        if (out.length >= count) break;
        if (seen.has(String(p.id))) continue;
        const url = p.src.portrait || p.src.large2x;
        if (!url) continue;
        const dest = path.join(workDir, `broll-${String(out.length).padStart(2, "0")}.jpg`);
        if (await download(url, dest)) {
          seen.add(String(p.id));
          out.push({ path: dest, source: "pexels", query: q, credit: `Photo by ${p.photographer} on Pexels` });
        }
      }
    } catch (e) {
      console.warn("[broll] pexels failed", (e as Error).message);
    }
  }
  return out;
}

async function pixabay(queries: string[], count: number, workDir: string): Promise<BrollImage[]> {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) return [];
  const out: BrollImage[] = [];
  for (const q of queries) {
    if (out.length >= count) break;
    try {
      const res = await fetch(
        `https://pixabay.com/api/?key=${key}&q=${encodeURIComponent(q)}&image_type=photo&orientation=vertical&per_page=4&safesearch=true`,
        { cache: "no-store" },
      );
      if (!res.ok) continue;
      const data = (await res.json()) as { hits?: { id: number; largeImageURL: string; webformatURL: string; user: string }[] };
      for (const p of data.hits || []) {
        if (out.length >= count) break;
        const dest = path.join(workDir, `broll-${String(out.length).padStart(2, "0")}.jpg`);
        if (await download(p.largeImageURL || p.webformatURL, dest)) {
          out.push({ path: dest, source: "pixabay", query: q, credit: `Image by ${p.user} on Pixabay` });
        }
      }
    } catch (e) {
      console.warn("[broll] pixabay failed", (e as Error).message);
    }
  }
  return out;
}

/**
 * Resolves the B-roll set for a video. Keyed providers are tried first and the
 * bundled CC0 pack backfills anything missing, so the pipeline never fails on
 * stock footage.
 */
export async function collectBroll(opts: {
  style: string;
  queries: string[];
  count: number;
  workDir: string;
  seed?: number;
}): Promise<{ images: BrollImage[]; provider: string; fallbackUsed: boolean }> {
  const { style, queries, count, workDir, seed = 1 } = opts;
  const uniq = [...new Set(queries.map((q) => q.trim()).filter(Boolean))];
  const queriesToUse = uniq.length ? uniq : ["abstract background"];

  let images: BrollImage[] = [];
  let provider = "bundled";
  if (process.env.PEXELS_API_KEY) {
    images = await pexels(queriesToUse, count, workDir);
    provider = "pexels";
  }
  if (images.length < count && process.env.PIXABAY_API_KEY) {
    const more = await pixabay(queriesToUse, count - images.length, workDir);
    if (more.length) {
      provider = images.length ? "pexels+pixabay" : "pixabay";
      images = images.concat(more);
    }
  }
  const fallbackUsed = images.length < count;
  if (fallbackUsed) {
    const start = images.length;
    const extra = await bundled(style, count - start, workDir, seed, start);
    images = images.concat(extra);
    if (start > 0) provider = `${provider}+bundled`;
  }
  return { images, provider, fallbackUsed };
}

/** Single image for a slideshow slide: stock search if keyed, else a plate. */
export async function oneImage(opts: { style: string; query: string; workDir: string; index: number; seed?: number }): Promise<BrollImage> {
  const { images } = await collectBroll({
    style: opts.style,
    queries: [opts.query],
    count: 1,
    workDir: opts.workDir,
    seed: (opts.seed ?? 1) + opts.index,
  });
  return images[0];
}
