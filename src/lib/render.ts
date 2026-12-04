import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import fs from "node:fs/promises";
import { STYLES, type StyleKey } from "./presets";

const run = promisify(execFile);

export type RenderInput = {
  workDir: string; // ffmpeg runs with this as cwd, so all paths stay relative
  images: string[];
  durationSec: number;
  voicePath: string;
  musicPath?: string | null;
  assPath: string;
  /** Optional alpha caption clip (used when libass cannot shape the script). */
  captionTrack?: string | null;
  styleKey: StyleKey;
  effects?: string[];
  musicVolume?: number;
  outName?: string;
  seed?: number;
  onProgress?: (pct: number, note: string) => void;
};

export type RenderOutput = { videoPath: string; thumbPath: string; durationSec: number; width: number; height: number };

const FPS = 30;
const W = 1080;
const H = 1920;
const FADE = 0.36;
const FONTS_DIR = path.join(process.cwd(), "public", "fonts");

function gradeFor(styleKey: StyleKey, effects: string[] = []) {
  const parts = [STYLES[styleKey]?.grade || ""];
  if (effects.includes("grain")) parts.push("noise=alls=7:allf=t+u");
  if (effects.includes("vignette")) parts.push("vignette=PI/4.4");
  if (effects.includes("warm-shift")) parts.push("colorbalance=rs=0.05:gs=0.02:bs=-0.05");
  if (effects.includes("punch")) parts.push("eq=contrast=1.2:saturation=1.15");
  return parts.filter(Boolean).join(',');
}

function kenBurns(index: number, frames: number) {
  // alternate push/pull and drift direction so consecutive scenes never move alike
  const dir = index % 4;
  const zIn = "min(zoom+0.0009,1.22)";
  const zOut = "if(eq(on,1),1.22,max(zoom-0.0009,1.0))";
  const zoom = dir === 1 || dir === 3 ? zOut : zIn;
  const pan = [
    "x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
    "x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*0.25'",
    "x='(iw-iw/zoom)*0.3':y='ih/2-(ih/zoom/2)'",
    "x='(iw-iw/zoom)*0.7':y='ih/2-(ih/zoom/2)'",
  ][dir];
  return `zoompan=z='${zoom}':${pan}:d=1:s=${W}x${H}:fps=${FPS}`;
}

/**
 * Two-pass FFmpeg render:
 *   1. one Ken-Burns clip per B-roll plate (1080x1920, 30fps)
 *   2. cross-fade chain + colour grade + burned-in ASS captions + ducked music
 * Every path is relative to workDir, which also keeps the subtitles filter
 * argument free of escaping problems.
 */
export async function renderVideo(input: RenderInput): Promise<RenderOutput> {
  const {
    workDir,
    images,
    durationSec,
    voicePath,
    musicPath,
    assPath,
    captionTrack,
    styleKey,
    effects = [],
    musicVolume = 0.16,
    outName = "video.mp4",
    onProgress,
  } = input;

  if (!images.length) throw new Error("render: no images");
  const total = Math.max(3, durationSec + 0.9);
  const n = images.length;
  const segDur = (total + FADE * (n - 1)) / n;

  onProgress?.(8, `Preparing ${n} B-roll clips`);

  // ---------- pass 1: ken-burns segments
  for (let i = 0; i < n; i++) {
    const img = path.basename(images[i]);
    const seg = `seg-${i}.mp4`;
    const frames = Math.round(segDur * FPS);
    const vf = [
      `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase`,
      `crop=${W * 2}:${H * 2}`,
      kenBurns(i, frames),
      "format=yuv420p",
    ].join(",");
    await run(
      "ffmpeg",
      [
        "-y", "-loglevel", "error",
        "-loop", "1", "-framerate", "30", "-t", segDur.toFixed(3), "-i", img,
        "-vf", vf,
        "-r", String(FPS),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p",
        "-an", seg,
      ],
      { cwd: workDir, timeout: 180_000 },
    );
    onProgress?.(8 + Math.round(((i + 1) / n) * 42), `Ken-burns clip ${i + 1}/${n}`);
  }

  // ---------- pass 2: xfade + grade + captions + audio
  onProgress?.(55, "Cross-fading scenes and mixing audio");

  const args: string[] = ["-y", "-loglevel", "error"];
  for (let i = 0; i < n; i++) args.push("-i", `seg-${i}.mp4`);
  args.push("-i", path.resolve(workDir, voicePath));
  if (musicPath) {
    args.push("-stream_loop", "-1", "-i", path.resolve(workDir, musicPath));
  }
  if (captionTrack) args.push("-i", path.resolve(workDir, captionTrack));

  const filters: string[] = [];
  let last = "[0:v]";
  for (let i = 1; i < n; i++) {
    const offset = (segDur - FADE) * i;
    const out = i === n - 1 ? "[vx]" : `[v${i}]`;
    filters.push(`${last}[${i}:v]xfade=transition=fade:duration=${FADE}:offset=${offset.toFixed(3)}${out}`);
    last = `[v${i}]`;
  }
  if (n === 1) filters.push(`[0:v]null[vx]`);

  const grade = gradeFor(styleKey, effects);
  const trackIdx = n + (musicPath ? 2 : 1);
  if (captionTrack) {
    filters.push(
      `[vx]${grade ? grade + "," : ""}format=yuv420p[vbase]`,
      `[vbase][${trackIdx}:v]overlay=0:0:format=auto,format=yuv420p[vout]`,
    );
  } else {
    filters.push(`[vx]${grade ? grade + "," : ""}ass=${path.basename(assPath)}:fontsdir=${FONTS_DIR}[vout]`);
  }

  const voiceIdx = n;
  const musicIdx = n + 1;
  if (musicPath) {
    filters.push(
      `[${voiceIdx}:a]aresample=48000,apad,asplit=2[voice][voice2]`,
      `[${musicIdx}:a]aresample=48000,volume=${musicVolume},afade=t=in:st=0:d=1.2[music]`,
      `[music][voice]sidechaincompress=threshold=0.035:ratio=7:attack=15:release=380:makeup=1[ducked]`,
      `[voice2][ducked]amix=inputs=2:duration=first:dropout_transition=0,aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`,
    );
  } else {
    filters.push(`[${voiceIdx}:a]aresample=48000,apad,aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`);
  }

  args.push(
    "-filter_complex", filters.join(";"),
    "-map", "[vout]",
    "-map", "[aout]",
    "-t", total.toFixed(3),
    "-r", String(FPS),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
    "-profile:v", "high", "-level", "4.1",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-movflags", "+faststart",
    outName,
  );

  await run("ffmpeg", args, { cwd: workDir, timeout: Math.round(Math.min(2_000_000_000, Math.max(300_000, total * 8_000))), maxBuffer: 1024 * 1024 * 16 });
  onProgress?.(82, "Video encoded");

  const videoPath = path.join(workDir, outName);
  const stat = await fs.stat(videoPath);
  if (stat.size < 40_000) throw new Error("render: output looks empty");

  // ---------- thumbnail
  const thumbPath = path.join(workDir, "thumb.jpg");
  await run(
    "ffmpeg",
    ["-y", "-loglevel", "error", "-ss", "1.1", "-i", outName, "-frames:v", "1", "-vf", "scale=540:-2", thumbPath],
    { cwd: workDir, timeout: 60_000 },
  ).catch(async () => {
    await run("ffmpeg", ["-y", "-loglevel", "error", "-i", outName, "-frames:v", "1", "-vf", "scale=540:-2", thumbPath], {
      cwd: workDir,
      timeout: 60_000,
    });
  });

  return {
    videoPath,
    thumbPath,
    durationSec: total,
    width: W,
    height: H,
  };
}

/** Concats pre-rendered segments (slideshow path), no xfade required. */
export async function renderSlideshow(opts: {
  workDir: string;
  slides: { image: string; text: string; subtext?: string; duration: number }[];
  assPath: string;
  musicPath?: string | null;
  voicePath?: string | null;
  styleKey: StyleKey;
  outName?: string;
  onProgress?: (pct: number, note: string) => void;
}): Promise<RenderOutput> {
  const { workDir, slides, assPath, musicPath, voicePath, styleKey, outName = "slideshow.mp4", onProgress } = opts;
  if (!slides.length) throw new Error("slideshow: no slides");
  onProgress?.(10, "Rendering slides");

  for (let i = 0; i < slides.length; i++) {
    const s = slides[i];
    const vf = [
      `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase`,
      `crop=${W * 2}:${H * 2}`,
      kenBurns(i, Math.round(s.duration * FPS)),
      `fps=${FPS}`,
      "format=yuv420p",
    ].join(",");
    await run("ffmpeg", [
      "-y", "-loglevel", "error", "-loop", "1", "-framerate", "30", "-t", s.duration.toFixed(3), "-i", path.basename(s.image),
      "-vf", vf, "-r", String(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p",
      `slide-${i}.mp4`,
    ], { cwd: workDir, timeout: 180_000 });
  }

  const list = slides.map((_, i) => `file 'slide-${i}.mp4'`).join("\n");
  await fs.writeFile(path.join(workDir, "slides.txt"), list + "\n");
  const total = slides.reduce((a, s) => a + s.duration, 0);

  const args: string[] = ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", "slides.txt"];
  const audioInputs: number[] = [];
  if (voicePath) {
    args.push("-i", path.resolve(workDir, voicePath));
    audioInputs.push(audioInputs.length + 1);
  }
  if (musicPath) {
    args.push("-stream_loop", "-1", "-i", path.resolve(workDir, musicPath));
    audioInputs.push(audioInputs.length + 1);
  }

  const grade = gradeFor(styleKey, ["vignette"]);
  const filters = [`[0:v]${grade ? grade + "," : ""}ass=${path.basename(assPath)}:fontsdir=${FONTS_DIR}[vout]`];
  if (voicePath && musicPath) {
    filters.push(
      `[1:a]aresample=48000,apad,asplit=2[voice][voice2]`,
      `[2:a]aresample=48000,volume=0.14,afade=t=in:st=0:d=1.2[music]`,
      `[music][voice]sidechaincompress=threshold=0.04:ratio=6:attack=15:release=350[ducked]`,
      `[voice2][ducked]amix=inputs=2:duration=first,aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`,
    );
  } else if (musicPath) {
    filters.push(`[1:a]aresample=48000,volume=0.18,afade=t=in:st=0:d=1.2,aformat=channel_layouts=stereo[aout]`);
  } else if (voicePath) {
    filters.push(`[1:a]aresample=48000,apad,aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`);
  } else {
    filters.push(`anullsrc=r=48000:cl=stereo,atrim=0:${total.toFixed(2)}[aout]`);
  }

  args.push("-filter_complex", filters.join(";"), "-map", "[vout]", "-map", "[aout]", "-t", total.toFixed(3),
    "-r", String(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", outName);

  await run("ffmpeg", args, { cwd: workDir, timeout: 300_000 });
  onProgress?.(85, "Slideshow encoded");

  const thumbPath = path.join(workDir, "thumb.jpg");
  await run("ffmpeg", ["-y", "-loglevel", "error", "-ss", "0.8", "-i", outName, "-frames:v", "1", "-vf", "scale=540:-2", thumbPath], {
    cwd: workDir,
    timeout: 60_000,
  }).catch(() => {});

  return { videoPath: path.join(workDir, outName), thumbPath, durationSec: total, width: W, height: H };
}

/**
 * Renders captions/music/grade over an existing base clip (used by the map
 * visual, where the moving footage is drawn by the map renderer rather than
 * assembled from stills).
 */
export async function renderOver(opts: {
  workDir: string;
  baseVideo: string;
  durationSec: number;
  voicePath: string;
  musicPath?: string | null;
  assPath: string;
  captionTrack?: string | null;
  styleKey: StyleKey;
  effects?: string[];
  musicVolume?: number;
  outName?: string;
}): Promise<RenderOutput> {
  const { workDir, baseVideo, durationSec, voicePath, musicPath, assPath, captionTrack, styleKey, effects = [], musicVolume = 0.16, outName = "video.mp4" } = opts;
  const total = Math.max(3, durationSec + 0.9);

  const args: string[] = ["-y", "-loglevel", "error", "-i", path.resolve(workDir, baseVideo)];
  args.push("-i", path.resolve(workDir, voicePath));
  if (musicPath) args.push("-stream_loop", "-1", "-i", path.resolve(workDir, musicPath));
  if (captionTrack) args.push("-i", path.resolve(workDir, captionTrack));

  const grade = gradeFor(styleKey, effects);
  const trackIdx = 2 + (musicPath ? 1 : 0);
  const filters: string[] = [];
  if (captionTrack) {
    filters.push(
      `[0:v]fps=${FPS},${grade ? grade + "," : ""}format=yuv420p[vbase]`,
      `[vbase][${trackIdx}:v]overlay=0:0:format=auto,format=yuv420p[vout]`,
    );
  } else {
    filters.push(`[0:v]fps=${FPS},${grade ? grade + "," : ""}ass=${path.basename(assPath)}:fontsdir=${FONTS_DIR},format=yuv420p[vout]`);
  }
  if (musicPath) {
    filters.push(
      `[1:a]aresample=48000,apad,asplit=2[voice][voice2]`,
      `[2:a]aresample=48000,volume=${musicVolume},afade=t=in:st=0:d=1.2[music]`,
      `[music][voice]sidechaincompress=threshold=0.035:ratio=7:attack=15:release=380:makeup=1[ducked]`,
      `[voice2][ducked]amix=inputs=2:duration=first:dropout_transition=0,aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`,
    );
  } else {
    filters.push(`[1:a]aresample=48000,apad,aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`);
  }

  args.push(
    "-filter_complex", filters.join(";"),
    "-map", "[vout]", "-map", "[aout]",
    "-t", total.toFixed(3), "-r", String(FPS),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
    "-profile:v", "high", "-level", "4.1",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-movflags", "+faststart", outName,
  );
  await run("ffmpeg", args, { cwd: workDir, timeout: Math.round(Math.min(2_000_000_000, Math.max(300_000, total * 8_000))), maxBuffer: 1024 * 1024 * 16 });

  const videoPath = path.join(workDir, outName);
  const thumbPath = path.join(workDir, "thumb.jpg");
  await run("ffmpeg", ["-y", "-loglevel", "error", "-ss", "1.2", "-i", outName, "-frames:v", "1", "-vf", "scale=540:-2", thumbPath], {
    cwd: workDir,
    timeout: 60_000,
  }).catch(() => {});

  return { videoPath, thumbPath, durationSec: total, width: W, height: H };
}

export type FootageInput = {
  workDir: string;
  /** Real clips (mp4) already copied into workDir by lib/footage. */
  clips: string[];
  durationSec: number;
  voicePath: string;
  musicPath?: string | null;
  assPath: string;
  captionTrack?: string | null;
  styleKey: StyleKey;
  effects?: string[];
  musicVolume?: number;
  outName?: string;
  onProgress?: (pct: number, note: string) => void;
};

/**
 * Cuts a vertical video out of real stock footage instead of stills.
 *
 * Each clip is trimmed, cover-cropped to 1080x1920 and given a slow push so a
 * still camera never shows; the shots are hard-cut behind short cross-fades and
 * the narration, captions and music are mixed exactly as in renderVideo. This is
 * the "looks like a real channel" path: the frames are actual video.
 */
export async function renderFootage(input: FootageInput): Promise<RenderOutput> {
  const {
    workDir,
    clips,
    durationSec,
    voicePath,
    musicPath,
    assPath,
    captionTrack,
    styleKey,
    effects = [],
    musicVolume = 0.16,
    outName = "video.mp4",
    onProgress,
  } = input;

  if (!clips.length) throw new Error("renderFootage: no clips");
  const n = clips.length;
  const fade = 0.16;
  const total = Math.max(3, durationSec + 0.4);
  const segDur = (total + (n - 1) * fade) / n;

  for (let i = 0; i < n; i++) {
    // start a little way into the clip: the first frame of stock is usually the
    // most generic, and this also avoids the fade-from-black many clips open on
    const seek = (0.9 + (i % 3) * 0.6).toFixed(2);
    const vf = [
      `fps=${FPS}`,
      `scale=${W}:${H}:force_original_aspect_ratio=increase`,
      `crop=${W}:${H}`,
      i % 2 === 0
        ? `zoompan=z='min(zoom+0.00062,1.075)':d=1:s=${W}x${H}:fps=${FPS}`
        : `zoompan=z='if(eq(on,1),1.075,max(zoom-0.00062,1.0))':d=1:s=${W}x${H}:fps=${FPS}`,
      `tpad=stop_mode=clone:stop_duration=${(segDur + 0.3).toFixed(2)}`,
      "setsar=1",
    ].join(",");
    await run(
      "ffmpeg",
      [
        "-y", "-loglevel", "error",
        "-ss", seek, "-t", segDur.toFixed(3), "-i", clips[i],
        "-vf", vf,
        "-an", "-r", String(FPS),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
        `fseg-${i}.mp4`,
      ],
      { cwd: workDir, timeout: 240_000 },
    );
    onProgress?.(8 + Math.round(((i + 1) / n) * 42), `Cutting shot ${i + 1}/${n}`);
  }

  onProgress?.(55, "Joining shots, grading, mixing audio");
  const args: string[] = ["-y", "-loglevel", "error"];
  for (let i = 0; i < n; i++) args.push("-i", `fseg-${i}.mp4`);
  args.push("-i", path.resolve(workDir, voicePath));
  if (musicPath) args.push("-stream_loop", "-1", "-i", path.resolve(workDir, musicPath));
  if (captionTrack) args.push("-i", path.resolve(workDir, captionTrack));

  const filters: string[] = [];
  let last = "[0:v]";
  for (let i = 1; i < n; i++) {
    const offset = (segDur - fade) * i;
    const out = i === n - 1 ? "[vx]" : `[v${i}]`;
    filters.push(`${last}[${i}:v]xfade=transition=fade:duration=${fade}:offset=${offset.toFixed(3)}${out}`);
    last = `[v${i}]`;
  }
  if (n === 1) filters.push(`[0:v]null[vx]`);

  const grade = gradeFor(styleKey, effects);
  const trackIdx = n + (musicPath ? 2 : 1);
  if (captionTrack) {
    filters.push(
      `[vx]${grade ? grade + "," : ""}format=yuv420p[vbase]`,
      `[vbase][${trackIdx}:v]overlay=0:0:format=auto,format=yuv420p[vout]`,
    );
  } else {
    filters.push(`[vx]${grade ? grade + "," : ""}ass=${path.basename(assPath)}:fontsdir=${FONTS_DIR},format=yuv420p[vout]`);
  }

  const voiceIdx = n;
  const musicIdx = n + 1;
  if (musicPath) {
    filters.push(
      `[${voiceIdx}:a]aresample=48000,apad,asplit=2[voice][voice2]`,
      `[${musicIdx}:a]aresample=48000,volume=${musicVolume},afade=t=in:st=0:d=1.2[music]`,
      `[music][voice]sidechaincompress=threshold=0.035:ratio=7:attack=15:release=380:makeup=1[ducked]`,
      `[voice2][ducked]amix=inputs=2:duration=first:dropout_transition=0,aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`,
    );
  } else {
    filters.push(`[${voiceIdx}:a]aresample=48000,apad,aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`);
  }

  args.push(
    "-filter_complex", filters.join(";"),
    "-map", "[vout]", "-map", "[aout]",
    "-t", total.toFixed(3), "-r", String(FPS),
    "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p",
    "-profile:v", "high", "-level", "4.1",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-movflags", "+faststart", outName,
  );
  await run("ffmpeg", args, {
    cwd: workDir,
    timeout: Math.round(Math.min(2_000_000_000, Math.max(300_000, total * 10_000))),
    maxBuffer: 1024 * 1024 * 16,
  });
  onProgress?.(82, "Video encoded");

  const videoPath = path.join(workDir, outName);
  const stat = await fs.stat(videoPath);
  if (stat.size < 40_000) throw new Error("renderFootage: output looks empty");

  const thumbPath = path.join(workDir, "thumb.jpg");
  await run("ffmpeg", ["-y", "-loglevel", "error", "-ss", "1.2", "-i", outName, "-frames:v", "1", "-vf", "scale=540:-2", thumbPath], {
    cwd: workDir,
    timeout: 60_000,
  }).catch(() => {});

  return { videoPath, thumbPath, durationSec: total, width: W, height: H };
}
