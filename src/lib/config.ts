import path from "node:path";
import fs from "node:fs";

export const APP_URL = process.env.APP_URL || "http://localhost:3000";
export const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-in-production-0123456789abcdef";
export const SESSION_COOKIE = "fs_session";

const root = process.cwd();

export const PATHS = {
  root,
  data: path.join(root, "data"),
  renders: path.join(root, "public", "renders"),
  uploads: path.join(root, "public", "uploads"),
  broll: path.join(root, "public", "broll"),
  music: path.join(root, "public", "music"),
  sfx: path.join(root, "public", "sfx"),
  tmp: path.join(root, ".tmp"),
};

let ensured = false;
export function ensureDirs() {
  if (ensured) return;
  for (const p of [PATHS.data, PATHS.renders, PATHS.uploads, PATHS.tmp]) {
    fs.mkdirSync(p, { recursive: true });
  }
  ensured = true;
}

/** Where one job's artefacts live, relative to public/ so Next serves them. */
export function jobDir(jobId: string) {
  const dir = path.join(PATHS.renders, jobId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Maps a public URL ("/renders/x/v1/video.mp4") back to its file on disk. */
export function absFromUrl(url: string) {
  return path.join(PATHS.root, "public", url.replace(/^\//, ""));
}

export function publicUrl(absPath: string) {
  // public/ is the web root, so /public/a/b.mp4 is served at /a/b.mp4
  const rel = absPath.replace(PATHS.root, "").replace(/\\/g, "/");
  const url = rel.startsWith("/public/") ? rel.slice(7) : rel.startsWith("/") ? rel : `/${rel}`;
  return url;
}

export type ProviderStatus = {
  llm: { provider: string; label: string; live: boolean };
  tts: { provider: string; live: boolean; note: string };
  broll: { provider: string; live: boolean };
  billing: { provider: string; live: boolean };
  publishing: { platform: string; live: boolean }[];
};

export const LLM_PROVIDERS = () => {
  const out: { key: string; model: string; label: string }[] = [];
  if (process.env.GROQ_API_KEY) out.push({ key: "groq", model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile", label: "Groq" });
  if (process.env.GEMINI_API_KEY) out.push({ key: "gemini", model: process.env.GEMINI_MODEL || "gemini-2.0-flash", label: "Gemini" });
  if (process.env.OPENROUTER_API_KEY)
    out.push({ key: "openrouter", model: process.env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free", label: "OpenRouter" });
  return out;
};

export const PLATFORM_ENV: Record<string, [string, string]> = {
  youtube: ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET"],
  x: ["X_CLIENT_ID", "X_CLIENT_SECRET"],
  linkedin: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
  instagram: ["META_CLIENT_ID", "META_CLIENT_SECRET"],
  facebook: ["META_CLIENT_ID", "META_CLIENT_SECRET"],
  threads: ["THREADS_CLIENT_ID", "THREADS_CLIENT_SECRET"],
  tiktok: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"],
};

export function platformConfig(platform: string) {
  const pair = PLATFORM_ENV[platform];
  if (!pair) return null;
  const [idVar, secretVar] = pair;
  const id = process.env[idVar] || "";
  const secret = process.env[secretVar] || "";
  return { idVar, secretVar, id, secret, configured: Boolean(id && secret) };
}

export function providerStatus(): ProviderStatus {
  const llms = LLM_PROVIDERS();
  return {
    llm: llms.length
      ? { provider: llms[0].key, label: `${llms[0].label} · ${llms[0].model}`, live: true }
      : { provider: "local", label: "Built-in local writer (no key needed)", live: false },
    tts: {
      provider: "edge-tts",
      live: true,
      note: "Microsoft Edge neural voices — free, no key. Offline fallback: Piper.",
    },
    broll: process.env.PEXELS_API_KEY
      ? { provider: "pexels", live: true }
      : process.env.PIXABAY_API_KEY
        ? { provider: "pixabay", live: true }
        : { provider: "bundled", live: false },
    billing: { provider: process.env.STRIPE_SECRET_KEY ? "stripe-test" : "mock", live: Boolean(process.env.STRIPE_SECRET_KEY) },
    publishing: Object.keys(PLATFORM_ENV).map((platform) => ({
      platform,
      live: Boolean(platformConfig(platform)?.configured),
    })),
  };
}
