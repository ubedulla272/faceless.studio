import fs from "node:fs/promises";
import path from "node:path";
import { synthesize } from "../src/lib/tts";
import { collectBroll } from "../src/lib/broll";
import { buildAss } from "../src/lib/captions";
import { renderVideo } from "../src/lib/render";
import { probeDuration } from "../src/lib/tts";

const TEXT =
  "Most people get compounding completely backwards. It is not about the size of the start, it is about how long the money stays in the game. Ten percent a year doubles your money in about seven years. That is the whole mechanism. Save this before you forget it.";

async function main() {
  const dir = "/tmp/rtest";
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });

  console.time("tts");
  const tts = await synthesize({ text: TEXT, voice: "en-US-AriaNeural", outDir: dir });
  console.timeEnd("tts");
  console.log("tts:", tts.engine, tts.durationSec.toFixed(2) + "s", tts.words.length, "words");

  const broll = await collectBroll({ style: "cinematic", queries: ["money", "city"], count: 4, workDir: dir, seed: 3 });
  console.log("broll:", broll.provider, broll.images.length);

  const ass = buildAss(tts.words, { styleKey: "bold-yellow" }, tts.durationSec);
  await fs.writeFile(path.join(dir, "captions.ass"), ass);
  console.log("ass bytes:", ass.length);

  console.time("render");
  const out = await renderVideo({
    workDir: dir,
    images: broll.images.map((i) => i.path),
    durationSec: tts.durationSec,
    voicePath: tts.audioPath,
    musicPath: path.join(process.cwd(), "public/music/lofi-drift.mp3"),
    assPath: path.join(dir, "captions.ass"),
    styleKey: "cinematic",
    effects: ["grain"],
    onProgress: (p, n) => console.log(`  ${p}% ${n}`),
  });
  console.timeEnd("render");
  console.log("out:", out.videoPath, out.durationSec.toFixed(2) + "s");
  console.log("probe:", (await probeDuration(out.videoPath)).toFixed(2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
