/**
 * Renders the silent satellite-zoom visual and files it in the library.
 *
 *   npx tsx scripts/render-sat.ts [ISO3] [seconds]
 *
 * The clip is imagery-only (no voice, no music): a camera drop from orbit onto
 * the country, then a flag wash clipped to the real border. NASA GIBS Blue
 * Marble tiles, public domain, no key.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "../src/lib/db";
import { PATHS, publicUrl } from "../src/lib/config";

const run = promisify(execFile);

const LABELS: Record<string, string> = { IND: "भारत", USA: "USA", JPN: "日本" };

async function main() {
  const iso = (process.argv[2] || "IND").toUpperCase();
  const seconds = Number(process.argv[3] || 10);

  const user = await prisma.user.findFirstOrThrow({ where: { email: "demo@faceless.studio" } });
  let channel = await prisma.channel.findFirst({ where: { userId: user.id, nicheKey: "maps" } });
  if (!channel) {
    channel = await prisma.channel.create({
      data: {
        userId: user.id, name: "Atlas Cut", handle: "@atlascut", nicheKey: "maps",
        nichePrompt: "Satellite zooms and map explainers", stylePreset: "tech",
        voiceId: "en-GB-RyanNeural", language: "en-GB", captionStyle: "clean-white",
        targetSeconds: 10, platforms: "youtube",
      },
    });
  }

  const video = await prisma.video.create({
    data: {
      userId: user.id, channelId: channel.id, title: `Satellite zoom · ${iso}`,
      topic: `satellite ${iso}`, status: "rendering",
    },
  });
  const dir = path.join(PATHS.renders, video.id, "v1");
  await fs.mkdir(dir, { recursive: true });
  const out = path.join(dir, "video.mp4");

  console.log(`[sat] rendering ${iso} for ${seconds}s`);
  await run(process.env.PYTHON_BIN || "python3",
    [path.join(PATHS.root, "scripts", "satellite_zoom.py"),
      "--out", out, "--duration", String(seconds), "--fps", "30",
      "--iso", iso, "--label", LABELS[iso] || iso],
    { timeout: 600_000, maxBuffer: 1024 * 1024 * 8, cwd: path.join(PATHS.root, "scripts") });

  await run("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(seconds - 0.45), "-i", out,
    "-frames:v", "1", "-vf", "scale=540:-2", path.join(dir, "thumb.jpg")]);

  await prisma.video.update({
    where: { id: video.id },
    data: {
      status: "ready", durationSec: seconds,
      mp4Path: publicUrl(out), thumbPath: publicUrl(path.join(dir, "thumb.jpg")),
      optionsJson: JSON.stringify({ visual: "satellite", silent: true, country: iso }),
    },
  });
  console.log(`[sat] ${out}`);
  await prisma.$disconnect();
}

main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
