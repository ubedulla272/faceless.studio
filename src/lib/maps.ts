import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { PATHS } from "./config";

const run = promisify(execFile);

/**
 * Map-animation visual style.
 *
 * Geometry comes from Natural Earth 1:110m country outlines (public domain),
 * shipped in assets/geo. The clip itself is drawn by scripts/map_anim.py:
 * camera moves, a highlighted country, an animated route and a scale bar.
 * No tile server, no API key, no map SDK.
 */

type Country = { iso: string; name: string; lat: number; lon: number; bbox: number[] };
let gazetteer: Country[] | null = null;

async function loadGazetteer(): Promise<Country[]> {
  if (gazetteer) return gazetteer;
  const raw = await fs.readFile(path.join(PATHS.root, "assets", "geo", "gazetteer.json"), "utf8");
  gazetteer = JSON.parse(raw) as Country[];
  return gazetteer;
}

const ALIASES: Record<string, string> = {
  usa: "USA", "united states": "USA", america: "USA", "u.s.": "USA",
  uk: "GBR", britain: "GBR", england: "GBR", scotland: "GBR", "united kingdom": "GBR",
  uae: "ARE", "south korea": "KOR", "north korea": "PRK", russia: "RUS",
  colombia: "COL", panama: "PAN", "darien gap": "PAN", "darién gap": "PAN",
  china: "CHN", india: "IND", brazil: "BRA", mexico: "MEX", canada: "CAN",
  japan: "JPN", germany: "DEU", france: "FRA", spain: "ESP", italy: "ITA",
  egypt: "EGY", nigeria: "NGA", kenya: "KEN", australia: "AUS", indonesia: "IDN",
};

/** Hand-tuned scenes for topics whose value is the route, not just the country. */
const SET_PIECES: {
  match: RegExp;
  focus: string;
  center: [number, number];
  span: number;
  route?: string;
  label?: string;
  tag: string;
  pin?: string;
}[] = [
  {
    match: /dari[eé]n|pan-?american highway/i,
    focus: "PAN,COL",
    center: [9.0, -77.8],
    span: 4.2,
    route: "8.98,-79.52:7.2,-77.0",
    label: "100 km missing",
    tag: "Pan-American Highway",
  },
  {
    match: /siliguri|chicken'?s neck|सिलीगुड़ी|चिकन्स नेक/i,
    focus: "IND",
    center: [26.55, 88.15],
    span: 5.0,
    label: "28 किमी",
    tag: "सिलीगुड़ी कॉरिडोर",
    pin: "26.68,88.42",
  },
  {
    match: /suez canal/i,
    focus: "EGY",
    center: [30.4, 32.4],
    span: 3.2,
    route: "31.26,32.30:30.0,32.55",
    label: "193 km shortcut",
    tag: "Suez Canal",
  },
  {
    match: /berlin wall/i,
    focus: "DEU",
    center: [52.52, 13.4],
    span: 2.2,
    route: "52.54,13.35:52.48,13.46",
    label: "43 km of wall",
    tag: "Berlin, 1961-1989",
  },
  {
    match: /amazon/i,
    focus: "BRA",
    center: [-3.5, -62],
    span: 26,
    tag: "Amazon basin",
  },
  {
    match: /nile/i,
    focus: "EGY,SDN",
    center: [22, 31],
    span: 22,
    tag: "The Nile",
  },
];

export type MapScene = {
  focus: string;
  pin?: string;
  pins?: { at: string; label?: string }[];
  center: [number, number];
  span: number;
  route?: string;
  label?: string;
  tag: string;
};

export async function resolveMapScene(topic: string): Promise<MapScene> {
  const t = topic.trim();
  const setPiece = SET_PIECES.find((s) => s.match.test(t));
  if (setPiece) {
    return {
      focus: setPiece.focus,
      center: setPiece.center,
      span: setPiece.span,
      route: setPiece.route,
      label: setPiece.label,
      tag: setPiece.tag,
      pin: setPiece.pin,
    };
  }

  const countries = await loadGazetteer();
  const lower = t.toLowerCase();
  const aliasHit = Object.entries(ALIASES).find(([alias]) => lower.includes(alias));
  let country = aliasHit ? countries.find((c) => c.iso === aliasHit[1]) : undefined;
  if (!country) {
    country = countries
      .filter((c) => c.name.length > 3 && lower.includes(c.name.toLowerCase()))
      .sort((a, b) => b.name.length - a.name.length)[0];
  }
  if (country) {
    const [w, s, e, n] = country.bbox;
    const span = Math.max(6, Math.min(90, (e - w) * 2.2));
    return { focus: country.iso, center: [country.lat, country.lon], span, tag: country.name };
  }
  // No place named: a slow world sweep still reads as a map video.
  return { focus: "", center: [20, 10], span: 300, tag: "World" };
}

export async function renderMapClip(opts: {
  workDir: string;
  durationSec: number;
  scene: MapScene;
  palette?: "atlas" | "paper";
  fps?: number;
  outName?: string;
}): Promise<{ path: string; durationSec: number }> {
  const out = path.join(opts.workDir, opts.outName || "map.mp4");
  const args = [
    path.join(PATHS.root, "scripts", "map_anim.py"),
    "--out", out,
    "--duration", String(Math.max(4, opts.durationSec)),
    "--fps", String(opts.fps || 24),
    "--palette", opts.palette || "atlas",
    "--focus", opts.scene.focus,
    "--center", `${opts.scene.center[0]},${opts.scene.center[1]}`,
    "--span", String(opts.scene.span),
    "--tag", opts.scene.tag,
  ];
  if (opts.scene.route) args.push("--route", opts.scene.route);
  if (opts.scene.pin) args.push("--pin", opts.scene.pin);
  if (opts.scene.label) args.push("--label", opts.scene.label);
  await run(process.env.PYTHON_BIN || "python3", args, { timeout: 300_000, maxBuffer: 1024 * 1024 * 8 });
  return { path: out, durationSec: opts.durationSec };
}

/**
 * Long-form map video: one storyboard, many chapters. Each scene carries its
 * own camera, focus country, markers and title; the renderer plays them in
 * order and hard-cuts between them, the way a real map documentary does.
 */
export async function renderMapStoryboard(opts: {
  workDir: string;
  storyboard: Record<string, unknown>;
  palette?: "atlas" | "paper";
  outName?: string;
  timeoutMs?: number;
}): Promise<{ path: string }> {
  const out = path.join(opts.workDir, opts.outName || "map-story.mp4");
  const boardPath = path.join(opts.workDir, "storyboard.json");
  await fs.writeFile(boardPath, JSON.stringify(opts.storyboard), "utf8");
  await run(
    process.env.PYTHON_BIN || "python3",
    [
      path.join(PATHS.root, "scripts", "map_anim.py"),
      "--out", out,
      "--storyboard", boardPath,
      "--palette", opts.palette || "atlas",
    ],
    { timeout: Math.round(Math.min(opts.timeoutMs || 1_800_000, 2_000_000_000)), maxBuffer: 1024 * 1024 * 8 },
  );
  return { path: out };
}
