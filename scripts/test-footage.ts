import fs from "node:fs/promises";
import path from "node:path";
import { synthesize } from "../src/lib/tts";
import { buildAss } from "../src/lib/captions";
import { planShots, footageForShots } from "../src/lib/footage";
import { renderFootage } from "../src/lib/render";

/**
 * End-to-end check of the real-footage pipeline: narration -> word timings ->
 * footage picked from the local catalogue -> cut, graded, captioned MP4.
 *
 *   npm run footage -- "a topic line" [seconds]
 */
const TEXT =
  process.argv[2] ||
  "Cities are brightest exactly when the sun leaves. Streetlights come on by the thousand. Shop signs. Office towers. Eight million windows. From the air it looks like decoration. But it is not. Every light in that grid is somebody still working, still moving, still awake.";
const SCENES_UNUSED = [
  "aerial city at night",
  "city skyline at night",
  "street lights and traffic",
  "people walking on a busy street",
  "office towers at night",
  "cars with light trails",
  "neon signs on a city street",
  "aerial view of a city at night",
  "night street in a big city",
  "city buildings lit up at night",
];

async function main() {
  const dir = "/tmp/footage-render";
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });

  console.time("tts");
  const tts = await synthesize({ text: TEXT, voice: "en-US-ChristopherNeural", outDir: dir });
  console.timeEnd("tts");
  console.log("tts:", tts.engine, tts.durationSec.toFixed(2) + "s", tts.words.length, "words");

  console.time("footage");
  const shots = planShots(tts.words, tts.durationSec);
  const clips = await footageForShots(shots, dir, "a city at night, streetlights, skyscrapers and traffic");
  console.timeEnd("footage");
  console.log("shots:", clips.length);
  for (const c of clips) {
    console.log(`  ${c.shot.start.toFixed(1)}-${c.shot.end.toFixed(1)}s  "${c.shot.text.slice(0, 44)}" -> ${c.clip.id} ${c.clip.name.slice(0, 42)}`);
  }
  if (clips.length < 3) throw new Error("footage: catalogue returned too few clips");

  await fs.copyFile(path.join(process.cwd(), "public", "music", "ambient-focus.mp3"), path.join(dir, "ambient-focus.mp3"));

  const ass = buildAss(tts.words, { styleKey: "punch" }, tts.durationSec);
  await fs.writeFile(path.join(dir, "captions.ass"), ass);

  console.time("render");
  const out = await renderFootage({
    workDir: dir,
    shots: clips.map((c) => ({ path: c.path, start: c.shot.start, end: c.shot.end })),
    durationSec: tts.durationSec,
    voicePath: path.basename(tts.audioPath),
    musicPath: "ambient-focus.mp3",
    assPath: "captions.ass",
    styleKey: "cinematic",
    musicVolume: 0.1,
    onProgress: (p, note) => console.log(`  ${p}% ${note}`),
  });
  console.timeEnd("render");
  console.log("out:", out.videoPath, (await fs.stat(out.videoPath)).size, "bytes");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
