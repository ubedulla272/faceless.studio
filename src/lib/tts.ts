import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { PATHS } from "./config";

const run = promisify(execFile);

export type Word = { w: string; start: number; end: number };
export type TTSResult = {
  audioPath: string;
  words: Word[];
  durationSec: number;
  engine: string;
  fallbackReason?: string;
};

export async function probeDuration(file: string): Promise<number> {
  try {
    const { stdout } = await run("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      file,
    ]);
    const d = parseFloat(stdout.trim());
    return Number.isFinite(d) ? d : 0;
  } catch {
    return 0;
  }
}

/** Proportional word timing used when the engine returns no boundaries. */
export function alignWords(text: string, durationSec: number): Word[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  // weight by characters + a small pause for punctuation, which tracks speech
  // far better than a flat split.
  const weights = tokens.map((t) => Math.max(2, t.replace(/[^\p{L}\p{N}]/gu, "").length) + (/[.!?]$/.test(t) ? 4 : /,$/.test(t) ? 2 : 0));
  const total = weights.reduce((a, b) => a + b, 0);
  let cursor = 0;
  return tokens.map((w, i) => {
    const dur = (weights[i] / total) * durationSec;
    const start = cursor;
    cursor += dur;
    return { w, start: round(start), end: round(cursor) };
  });
}

const round = (n: number) => Math.round(n * 1000) / 1000;

async function edgeTTS(text: string, voice: string, outDir: string): Promise<TTSResult | null> {
  const textFile = path.join(outDir, "voice.txt");
  const mp3 = path.join(outDir, "voice.mp3");
  const jsonFile = path.join(outDir, "voice.words.json");
  await fs.writeFile(textFile, text, "utf8");
  const py = process.env.EDGE_TTS_PYTHON || "python3";
  try {
    await run(py, [path.join(PATHS.root, "scripts", "tts_edge.py"), textFile, voice, mp3, jsonFile, "+6%", "+0Hz"], {
      timeout: 120_000,
      maxBuffer: 1024 * 1024 * 8,
    });
  } catch (e) {
    console.warn("[tts] edge-tts failed:", (e as { stderr?: string }).stderr?.slice(0, 300));
    return null;
  }
  const exists = await fs.stat(mp3).then(() => true).catch(() => false);
  if (!exists) return null;
  const payload = JSON.parse(await fs.readFile(jsonFile, "utf8")) as { words: Word[]; engine: string };
  const duration = await probeDuration(mp3);
  let words = payload.words || [];
  if (!words.length) words = alignWords(text, duration);
  return { audioPath: mp3, words, durationSec: duration, engine: "edge-tts" };
}

async function piperTTS(text: string, outDir: string, voice?: string): Promise<TTSResult | null> {
  const bin = process.env.PIPER_BIN;
  if (!bin) return null;
  const wav = path.join(outDir, "voice.wav");
  try {
    // piper reads text on stdin, writes a wav
    const { spawn } = await import("node:child_process");
    await new Promise<void>((resolve, reject) => {
      const p = spawn(bin, ["--model", voice || process.env.PIPER_VOICE || "", "--output_file", wav]);
      p.stdin.write(text);
      p.stdin.end();
      p.on("exit", (c) => (c === 0 ? resolve() : reject(new Error(`piper exit ${c}`))));
      p.on("error", reject);
    });
    const mp3 = path.join(outDir, "voice.mp3");
    await run("ffmpeg", ["-y", "-loglevel", "error", "-i", wav, "-codec:a", "libmp3lame", "-b:a", "160k", mp3]);
    const duration = await probeDuration(mp3);
    return { audioPath: mp3, words: alignWords(text, duration), durationSec: duration, engine: "piper" };
  } catch (e) {
    console.warn("[tts] piper failed:", (e as Error).message);
    return null;
  }
}

/**
 * Last-resort engine: a quiet tone bed sized to the script. The video is still
 * watchable (captions carry it) and the UI labels the job "silent fallback",
 * so a host with no TTS and no network still produces a file.
 */
async function silentTTS(text: string, outDir: string): Promise<TTSResult> {
  const words = text.split(/\s+/).filter(Boolean).length;
  const duration = Math.max(6, words / 2.55 + 0.8);
  const mp3 = path.join(outDir, "voice.mp3");
  await run("ffmpeg", [
    "-y", "-loglevel", "error",
    "-f", "lavfi", "-i", `anullsrc=r=44100:cl=mono`,
    "-t", duration.toFixed(2), "-codec:a", "libmp3lame", "-b:a", "96k", mp3,
  ]);
  return {
    audioPath: mp3,
    words: alignWords(text, duration),
    durationSec: duration,
    engine: "silent-fallback",
    fallbackReason: "edge-tts and Piper unavailable — render used script-aligned captions on a silent track",
  };
}

export async function synthesize(opts: { text: string; voice: string; outDir: string }): Promise<TTSResult> {
  const { text, voice, outDir } = opts;
  const edge = await edgeTTS(text, voice, outDir);
  if (edge) return edge;
  const piper = await piperTTS(text, outDir);
  if (piper) return piper;
  return silentTTS(text, outDir);
}

export const TTS_VOICES_HINT = "edge-tts ships with 300+ voices; `python3 -m edge_tts --list-voices` lists them.";
