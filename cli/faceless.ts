#!/usr/bin/env node
/**
 * faceless CLI — talks to the local REST API (/api/v1) with an API key or a
 * session login. Plain TypeScript, no build step:
 *
 *   npx tsx cli/faceless.ts login --email me@x.com
 *   npx tsx cli/faceless.ts channels
 *   npx tsx cli/faceless.ts generate --channel <id> --topic "why index funds win"
 *   npx tsx cli/faceless.ts watch --job <id>
 *   npx tsx cli/faceless.ts videos --json
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

type Args = { _: string[]; [k: string]: string | boolean | string[] | undefined };

const CONFIG = path.join(os.homedir(), ".faceless", "config.json");
const BASE = process.env.FACELESS_API_URL || "http://localhost:3000";

function parse(argv: string[]): Args {
  const out: Args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        out[key] = next;
        i++;
      } else out[key] = true;
    } else out._.push(a);
  }
  return out;
}

function config(): { token?: string; cookie?: string } {
  try {
    return JSON.parse(fs.readFileSync(CONFIG, "utf8"));
  } catch {
    return {};
  }
}

function saveConfig(patch: Record<string, string>) {
  fs.mkdirSync(path.dirname(CONFIG), { recursive: true });
  fs.writeFileSync(CONFIG, JSON.stringify({ ...config(), ...patch }, null, 2), { mode: 0o600 });
}

async function api(pathname: string, init: RequestInit = {}) {
  const c = config();
  const headers: Record<string, string> = { "Content-Type": "application/json", ...(init.headers as Record<string, string>) };
  if (process.env.FACELESS_API_KEY) headers.Authorization = `Bearer ${process.env.FACELESS_API_KEY}`;
  else if (c.token) headers.Authorization = `Bearer ${c.token}`;
  if (c.cookie) headers.Cookie = c.cookie;
  const res = await fetch(`${BASE}${pathname}`, { ...init, headers });
  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  if (!res.ok) {
    const msg = (data as { error?: { message?: string } })?.error?.message || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

function out(data: unknown, asJson: boolean) {
  if (asJson) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  console.log(JSON.stringify(data, null, 2));
  void 0;
}

const help = `faceless CLI

  login --email <email> [--password <pw>]   store an API key for this machine
  whoami                                    show the active account
  channels [--json]                         list channels
  channel:create --name <n> [--niche finance] [--voice en-US-AriaNeural]
  generate --channel <id> [--topic "..."]   queue a render
  watch --job <id>                          follow a job until it finishes
  videos [--json]                           recent renders
  posts [--status needs_approval]           queue
  approve --post <id>                       approve a queued post
  publish --post <id>                       publish now (demo if unconnected)
  api-key --name "CLI"                      create an API key (needs a session)

Env: FACELESS_API_URL (default http://localhost:3000), FACELESS_API_KEY.
`;

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const a = parse(rest);
  const asJson = Boolean(a.json);

  switch (cmd) {
    case "login": {
      const email = String(a.email || "");
      if (!email) throw new Error("--email is required");
      const password = a.password ? String(a.password) : await prompt("Password: ");
      const res = await fetch(`${BASE}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) throw new Error("Login failed");
      const cookie = res.headers.getSetCookie?.()[0]?.split(";")[0] || "";
      const keyRes = await fetch(`${BASE}/api/keys`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: `CLI on ${os.hostname()}` }),
      });
      if (!keyRes.ok) throw new Error("Could not create an API key for the CLI");
      const { key } = (await keyRes.json()) as { key: string };
      saveConfig({ token: key, cookie: "" });
      console.log(`✓ logged in as ${email} — API key stored in ${CONFIG}`);
      return;
    }
    case "whoami": {
      const data = (await api("/api/v1/channels")) as { data: unknown[] };
      console.log(`${config().token ? "api key" : "session"} · ${data.data.length} channels · ${BASE}`);
      return;
    }
    case "channels": {
      const data = (await api("/api/v1/channels")) as { data: { id: string; name: string; nicheKey: string }[] };
      if (asJson) return out(data, true);
      if (!data.data.length) return console.log("No channels yet.");
      for (const c of data.data) console.log(`${c.id}  ${c.name.padEnd(24)} ${c.nicheKey}`);
      return;
    }
    case "channel:create": {
      const data = await api("/api/v1/channels", {
        method: "POST",
        body: JSON.stringify({
          name: a.name,
          nicheKey: a.niche,
          nichePrompt: a.prompt,
          voiceId: a.voice,
          stylePreset: a.style,
          captionStyle: a.caption,
        }),
      });
      return out(data, asJson);
    }
    case "generate": {
      if (!a.channel) throw new Error("--channel <id> is required");
      const data = (await api("/api/v1/generate", {
        method: "POST",
        body: JSON.stringify({ channelId: a.channel, topic: a.topic }),
      })) as { data: { jobId: string; videoId: string } };
      console.log(`queued job ${data.data.jobId} (video ${data.data.videoId})`);
      if (a.watch) return watch(data.data.jobId);
      return;
    }
    case "watch": {
      if (!a.job) throw new Error("--job <id> is required");
      return watch(String(a.job));
    }
    case "videos": {
      const data = (await api("/api/v1/videos")) as { data: { id: string; title: string; status: string; durationSec: number; mp4Path: string }[] };
      if (asJson) return out(data, true);
      for (const v of data.data) console.log(`${v.id}  ${v.status.padEnd(9)} ${Math.round(v.durationSec)}s  ${v.title.slice(0, 48)}`);
      return;
    }
    case "posts": {
      const q = a.status ? `?status=${a.status}` : "";
      const data = (await api(`/api/v1/posts${q}`)) as { data: { id: string; platform: string; status: string; scheduledAt: string }[] };
      if (asJson) return out(data, true);
      for (const p of data.data)
        console.log(`${p.id}  ${p.platform.padEnd(10)} ${p.status.padEnd(15)} ${new Date(p.scheduledAt).toISOString().slice(0, 16)}`);
      return;
    }
    case "approve":
    case "publish": {
      if (!a.post) throw new Error("--post <id> is required");
      const data = await api(`/api/v1/posts/${a.post}`, { method: "PATCH", body: JSON.stringify({ action: cmd === "approve" ? "approve" : "publish" }) });
      return out(data, asJson);
    }
    case "api-key": {
      const data = await api("/api/keys", { method: "POST", body: JSON.stringify({ name: a.name || "CLI" }) });
      return out(data, asJson);
    }
    case "help":
    case undefined:
      console.log(help);
      return;
    default:
      console.log(help);
      process.exit(1);
  }
}

async function watch(jobId: string) {
  let last = "";
  for (let i = 0; i < 400; i++) {
    const res = (await api(`/api/v1/jobs/${jobId}`)) as { data: { status: string; stage: string; progress: number; message: string; videoId?: string } };
    const j = res.data;
    const line = `${j.progress.toString().padStart(3)}% ${j.stage.padEnd(9)} ${j.message}`;
    if (line !== last) {
      process.stdout.write(`\r${line.padEnd(90)}`);
      last = line;
    }
    if (j.status === "done") {
      console.log(`\n✓ done — video ${j.videoId}`);
      return;
    }
    if (j.status === "failed") {
      console.log(`\n✗ failed — ${j.message}`);
      process.exit(1);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
}

async function prompt(q: string): Promise<string> {
  process.stdout.write(q);
  return new Promise((resolve) => {
    process.stdin.setEncoding("utf8");
    process.stdin.once("data", (d) => resolve(String(d).trim()));
  });
}

main().catch((e) => {
  console.error(`✗ ${(e as Error).message}`);
  process.exit(1);
});
