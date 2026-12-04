import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { PATHS } from "./config";

const run = promisify(execFile);

/**
 * Low-poly 3D visual.
 *
 * scripts/lowpoly.py is a small software renderer: boxes, cylinders, spheres
 * and extruded triangles, per-face directional shading, painter's-algorithm
 * depth sorting and an orbiting perspective camera. Every frame is drawn with
 * Pillow, so a "3D animated" segment costs nothing — no Blender, no GPU, no
 * render farm, no key.
 */
export async function render3DClip(opts: {
  workDir: string;
  durationSec: number;
  scene?: "creator";
  palette?: "dusk" | "mono";
  fps?: number;
  tag?: string;
  timeoutMs?: number;
}): Promise<{ path: string }> {
  const out = path.join(opts.workDir, "three3d.mp4");
  await run(
    process.env.PYTHON_BIN || "python3",
    [
      path.join(PATHS.root, "scripts", "lowpoly.py"),
      "--out", out,
      "--duration", String(Math.max(6, opts.durationSec)),
      "--fps", String(opts.fps || 24),
      "--scene", opts.scene || "creator",
      "--palette", opts.palette || "dusk",
      "--tag", opts.tag || "",
    ],
    { timeout: Math.round(Math.min(2_000_000_000, opts.timeoutMs || (opts.durationSec * 6_000))), maxBuffer: 1024 * 1024 * 8 },
  );
  return { path: out };
}
