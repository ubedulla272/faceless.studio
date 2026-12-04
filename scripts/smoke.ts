/**
 * Smoke test: proves the pipeline renders a real, playable 1080x1920 MP4.
 *
 *   npm run smoke
 *
 * Creates a throwaway tenant, runs research -> script -> TTS -> captions ->
 * FFmpeg, then verifies the file with ffprobe. Exits non-zero on failure.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "../src/lib/db";
import { hashPassword } from "../src/lib/auth";
import { createGenerationJob } from "../src/lib/pipeline";
import { PATHS } from "../src/lib/config";

const run = promisify(execFile);
const C = { green: "\x1b[32m", red: "\x1b[31m", dim: "\x1b[2m", reset: "\x1b[0m", bold: "\x1b[1m" };

const checks: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = "") => {
  checks.push({ name, ok, detail });
  console.log(`  ${ok ? `${C.green}✓` : `${C.red}✗`}${C.reset} ${name}${detail ? ` ${C.dim}${detail}${C.reset}` : ""}`);
};

async function main() {
  const stamp = Date.now();
  const email = `smoke+${stamp}@local.test`;
  console.log(`${C.bold}faceless.studio smoke test${C.reset}\n`);

  // ---- prerequisite tools
  console.log("Environment");
  for (const bin of ["ffmpeg", "ffprobe"]) {
    const ok = await run(bin, ["-version"]).then(() => true).catch(() => false);
    check(bin, ok, ok ? "" : "not found — install FFmpeg");
  }
  const py = process.env.EDGE_TTS_PYTHON || "python3";
  const edgeOk = await run(py, ["-c", "import edge_tts"]).then(() => true).catch(() => false);
  check("edge-tts python package", edgeOk, edgeOk ? "" : "pip install edge-tts (silent fallback will be used)");

  // ---- throwaway tenant
  const user = await prisma.user.create({
    data: { email, name: "Smoke Test", passwordHash: await hashPassword("smoke-test-123"), plan: "creator", credits: 100 },
  });
  const channel = await prisma.channel.create({
    data: {
      userId: user.id,
      name: "Smoke Channel",
      nicheKey: "finance",
      nichePrompt: "Explain one money idea with a concrete number.",
      stylePreset: "cinematic",
      voiceId: "en-US-AriaNeural",
      captionStyle: "bold-yellow",
      musicTrack: "ambient-focus",
      targetSeconds: 25,
      platforms: "youtube",
    },
  });

  console.log("\nPipeline");
  const started = Date.now();
  const { jobId, videoId } = await createGenerationJob({ userId: user.id, channelId: channel.id, topic: "Why compound interest feels slow at first" });

  let job = null as Awaited<ReturnType<typeof prisma.job.findUnique>>;
  for (let i = 0; i < 240; i++) {
    job = await prisma.job.findUnique({ where: { id: jobId } });
    if (job?.status === "done" || job?.status === "failed") break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  check("job finished", job?.status === "done", `${job?.status} in ${elapsed}s — ${job?.message}`);

  if (job?.status !== "done") {
    console.log(`\n${C.red}FAILED${C.reset} ${job?.error || ""}`);
    await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
    process.exit(1);
  }

  const video = await prisma.video.findUnique({ where: { id: videoId } });
  check("video row ready", video?.status === "ready");
  check("mp4 path recorded", Boolean(video?.mp4Path), video?.mp4Path || "");

  const file = path.join(PATHS.root, video!.mp4Path!.replace(/^\//, ""));
  const stat = await fs.stat(file).catch(() => null);
  check("file exists on disk", Boolean(stat), stat ? `${(stat.size / 1024 / 1024).toFixed(2)} MB` : "missing");
  check("file is not a placeholder", (stat?.size || 0) > 200_000, ">200 KB");

  const probe = await run("ffprobe", [
    "-v", "error", "-print_format", "json", "-show_format", "-show_streams", file,
  ]).then((r) => JSON.parse(r.stdout)).catch(() => null);

  const vStream = probe?.streams?.find((s: { codec_type: string }) => s.codec_type === "video");
  const aStream = probe?.streams?.find((s: { codec_type: string }) => s.codec_type === "audio");
  const duration = Number(probe?.format?.duration || 0);

  check("H.264 video stream", vStream?.codec_name === "h264", vStream?.codec_name || "none");
  check("1080x1920 vertical", vStream?.width === 1080 && vStream?.height === 1920, `${vStream?.width}x${vStream?.height}`);
  check("30 fps", String(vStream?.r_frame_rate) === "30/1", String(vStream?.r_frame_rate));
  check("AAC audio stream", aStream?.codec_name === "aac", `${aStream?.channels}ch @ ${aStream?.sample_rate}Hz`);
  check("duration 10-90s", duration > 10 && duration < 90, `${duration.toFixed(1)}s`);

  // audio actually has signal (not a silent bed)
  const vol = await run("ffmpeg", ["-hide_banner", "-i", file, "-af", "volumedetect", "-f", "null", "-"])
    .then((r) => r.stderr)
    .catch((e) => String(e.stderr || ""));
  const mean = /mean_volume:\s*(-?[\d.]+) dB/.exec(vol);
  check("audio has signal", Boolean(mean) && Number(mean?.[1] ?? -99) > -45, mean ? `${mean[1]} dB mean` : "no reading");

  const script = JSON.parse(video!.scriptJson || "{}");
  check("script has hook + beats", Boolean(script.hook) && (script.beats || []).length >= 2, `${(script.beats || []).length} beats`);

  const pass = checks.every((c) => c.ok);
  console.log(`\n${pass ? `${C.green}${C.bold}PASS` : `${C.red}${C.bold}FAIL`}${C.reset} — ${checks.filter((c) => c.ok).length}/${checks.length} checks · ${elapsed}s`);
  console.log(`${C.dim}file: ${file}${C.reset}`);

  await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
  await prisma.$disconnect();
  process.exit(pass ? 0 : 1);
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
