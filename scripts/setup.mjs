#!/usr/bin/env node
/**
 * One-command setup: env file, database, asset pack, demo seed.
 *
 *   npm install
 *   npm run setup
 *   npm run dev
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const c = { g: "\x1b[32m", d: "\x1b[2m", r: "\x1b[0m", b: "\x1b[1m", y: "\x1b[33m" };
const log = (m) => console.log(m);
const step = (m) => log(`\n${c.b}${m}${c.r}`);
const ok = (m) => log(`  ${c.g}✓${c.r} ${m}`);
const warn = (m) => log(`  ${c.y}!${c.r} ${m}`);

function has(bin) {
  return spawnSync("sh", ["-c", `command -v ${bin}`], { stdio: "ignore" }).status === 0;
}

async function main() {
  log(`${c.b}faceless.studio setup${c.r}`);

  step("Checking tools");
  if (has("ffmpeg") && has("ffprobe")) ok("ffmpeg + ffprobe found");
  else warn("FFmpeg is missing — install it (apt install ffmpeg / brew install ffmpeg)");
  const py = process.env.EDGE_TTS_PYTHON || "python3";
  const edge = spawnSync(py, ["-c", "import edge_tts"], { stdio: "ignore" }).status === 0;
  if (edge) ok("edge-tts available (free neural voices)");
  else warn(`edge-tts not installed — run: ${py} -m pip install edge-tts (renders fall back to short silent videos)`);

  step("Environment file");
  const envPath = path.join(root, ".env");
  if (!fs.existsSync(envPath)) {
    fs.copyFileSync(path.join(root, ".env.example"), envPath);
    const secret = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
    fs.writeFileSync(envPath, fs.readFileSync(envPath, "utf8").replace("change-me-to-a-long-random-string", secret));
    ok(".env created with a random JWT secret");
  } else ok(".env already exists (left untouched)");

  fs.mkdirSync(path.join(root, "data"), { recursive: true });
  fs.mkdirSync(path.join(root, "public", "uploads"), { recursive: true });
  fs.mkdirSync(path.join(root, "public", "renders"), { recursive: true });

  step("Database");
  execFileSync("npx", ["prisma", "db", "push", "--skip-generate"], { cwd: root, stdio: "inherit" });
  ok("SQLite schema applied");

  step("Bundled asset pack");
  const brollDir = path.join(root, "public", "broll", "cinematic");
  if (fs.existsSync(brollDir) && fs.readdirSync(brollDir).length > 0) ok("CC0 B-roll plates present");
  else {
    try {
      execFileSync(py, [path.join(root, "scripts", "gen_assets.py")], { cwd: root, stdio: "inherit" });
      ok("generated B-roll plates + music");
    } catch {
      warn("could not generate assets — install Pillow and numpy, then run `npm run assets`");
    }
  }

  if (!process.argv.includes("--no-seed")) {
    step("Demo account");
    try {
      execFileSync("npx", ["tsx", "scripts/seed.ts"], { cwd: root, stdio: "inherit", timeout: 900_000 });
    } catch {
      warn("seed failed — run `npm run seed` manually");
    }
  }

  log(`\n${c.g}${c.b}Ready.${c.r}  ${c.b}npm run dev${c.r}  →  http://localhost:3000`);
  log(`${c.d}Demo login: demo@faceless.studio / demo12345${c.r}`);
  log(`${c.d}Worker (publishes scheduled posts): npm run worker${c.r}\n`);
}

main();
