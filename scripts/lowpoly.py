#!/usr/bin/env python3
"""
Low-poly 3D animation renderer.

A tiny software 3D engine, in the spirit of the map renderer: build a scene out
of boxes / cylinders / extruded triangles, shade every face with a directional
light, sort the faces painter's-algorithm style, and orbit a perspective
camera around it. Every frame is drawn with Pillow, so the whole "3D animation"
visual costs nothing and needs no GPU, no Blender and no service.

Usage:
  lowpoly.py --out clip.mp4 --duration 30 --fps 24 [--scene creator] [--palette dusk]
"""
import argparse
import math
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1080, 1920
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

PALETTES = {
    "dusk": dict(
        bg=(9, 13, 21), floor=(19, 27, 39), edge=(48, 68, 88),
        accent=(255, 201, 74), accent2=(122, 218, 255), text=(240, 246, 252),
        body=(58, 78, 100), body2=(78, 102, 126), screen=(16, 24, 36),
    ),
    "mono": dict(
        bg=(10, 10, 12), floor=(22, 22, 26), edge=(60, 60, 66),
        accent=(235, 235, 235), accent2=(150, 150, 160), text=(245, 245, 245),
        body=(40, 40, 46), body2=(58, 58, 66), screen=(18, 18, 22),
    ),
}

LIGHT = np.array([0.45, 0.82, 0.36], dtype=np.float32)
LIGHT = LIGHT / np.linalg.norm(LIGHT)


# ---------------------------------------------------------------- geometry

def box(center, size, color, tag=""):
    """6 quads. Returns list of (points[4,3], normal, color, tag)."""
    cx, cy, cz = center
    sx, sy, sz = np.array(size, dtype=np.float32) / 2
    x0, x1 = cx - sx, cx + sx
    y0, y1 = cy - sy, cy + sy
    z0, z1 = cz - sz, cz + sz
    faces = [
        (np.array([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], dtype=np.float32), np.array([0, 1, 0], dtype=np.float32)),
        (np.array([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], dtype=np.float32), np.array([0, -1, 0], dtype=np.float32)),
        (np.array([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], dtype=np.float32), np.array([0, 0, 1], dtype=np.float32)),
        (np.array([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], dtype=np.float32), np.array([0, 0, -1], dtype=np.float32)),
        (np.array([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], dtype=np.float32), np.array([1, 0, 0], dtype=np.float32)),
        (np.array([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], dtype=np.float32), np.array([-1, 0, 0], dtype=np.float32)),
    ]
    return [(p, n, color, tag) for p, n in faces]


def cylinder(center, radius, height, color, seg=10, tag=""):
    cx, cy, cz = center
    faces = []
    top, bot = cy + height / 2, cy - height / 2
    for i in range(seg):
        a0 = 2 * math.pi * i / seg
        a1 = 2 * math.pi * (i + 1) / seg
        x0, z0 = cx + radius * math.cos(a0), cz + radius * math.sin(a0)
        x1, z1 = cx + radius * math.cos(a1), cz + radius * math.sin(a1)
        faces.append((
            np.array([[x0, bot, z0], [x1, bot, z1], [x1, top, z1], [x0, top, z0]], dtype=np.float32),
            np.array([math.cos((a0 + a1) / 2), 0, math.sin((a0 + a1) / 2)], dtype=np.float32),
            color, tag,
        ))
        faces.append((
            np.array([[cx, top, cz], [x0, top, z0], [x1, top, z1]], dtype=np.float32),
            np.array([0, 1, 0], dtype=np.float32),
            tuple(min(255, int(c * 1.18)) for c in color), tag,
        ))
    return faces


def sphere(center, radius, color, rings=5, seg=10, tag=""):
    cx, cy, cz = center
    faces = []
    for r in range(rings):
        t0 = math.pi * r / rings
        t1 = math.pi * (r + 1) / rings
        for s in range(seg):
            p0 = 2 * math.pi * s / seg
            p1 = 2 * math.pi * (s + 1) / seg
            pts = []
            for t, p in ((t0, p0), (t0, p1), (t1, p1), (t1, p0)):
                pts.append([cx + radius * math.sin(t) * math.cos(p),
                            cy + radius * math.cos(t),
                            cz + radius * math.sin(t) * math.sin(p)])
            pts = np.array(pts, dtype=np.float32)
            n = np.array([pts[:, 0].mean() - cx, pts[:, 1].mean() - cy, pts[:, 2].mean() - cz], dtype=np.float32)
            ln = np.linalg.norm(n) or 1
            faces.append((pts, n / ln, color, tag))
    return faces


def triangle_prism(center, size, depth, color, tag=""):
    """Equilateral-ish triangle extruded along z, pointing right (a play glyph)."""
    cx, cy, cz = center
    s, d = size, depth / 2
    tri = [(-0.5 * s, 0.5 * s), (-0.5 * s, -0.5 * s), (0.62 * s, 0.0)]
    pts = [(cx + x, cy + y, cz) for x, y in tri]
    front = np.array([[x, y, cz + d] for x, y, _ in pts], dtype=np.float32)
    back = np.array([[x, y, cz - d] for x, y, _ in pts], dtype=np.float32)
    faces = [(front, np.array([0, 0, 1], dtype=np.float32), color, tag),
             (back, np.array([0, 0, -1], dtype=np.float32), color, tag)]
    for i in range(3):
        j = (i + 1) % 3
        quad = np.array([front[i], front[j], back[j], back[i]], dtype=np.float32)
        n = np.cross(quad[1] - quad[0], quad[3] - quad[0])
        ln = np.linalg.norm(n) or 1
        faces.append((quad, n / ln, color, tag))
    return faces


def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def back_out(t):
    t = max(0.0, min(1.0, t))
    c1 = 1.70158
    c3 = c1 + 1
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2


def scale_about(pts, pivot, k):
    return (pts - np.array(pivot, dtype=np.float32)) * k + np.array(pivot, dtype=np.float32)


# ---------------------------------------------------------------- camera

class Cam:
    def __init__(self, yaw, pitch, dist, target=(0, 1.15, 0), fov_scale=1.02):
        self.yaw, self.pitch, self.dist = yaw, pitch, dist
        self.target = np.array(target, dtype=np.float32)
        self.f = fov_scale * min(W, H)

    def view(self, pts):
        p = pts - self.target
        cy, sy = math.cos(self.yaw), math.sin(self.yaw)
        p = np.stack([p[:, 0] * cy - p[:, 2] * sy, p[:, 1], p[:, 0] * sy + p[:, 2] * cy], axis=1)
        cp, sp = math.cos(self.pitch), math.sin(self.pitch)
        p = np.stack([p[:, 0], p[:, 1] * cp - p[:, 2] * sp, p[:, 1] * sp + p[:, 2] * cp], axis=1)
        p[:, 2] += self.dist
        return p

    def project(self, pts):
        v = self.view(pts)
        z = np.clip(v[:, 2], 0.15, None)
        x = W / 2 + self.f * v[:, 0] / z
        y = H * 0.52 - self.f * v[:, 1] / z
        return np.stack([x, y], axis=1), z


# ---------------------------------------------------------------- scenes

def creator_scene(t, pal, duration):
    """A low-poly growth staircase: audience bars rising toward a floating play button."""
    faces = []
    bars = 7
    for i in range(bars):
        start = 0.02 + i * 0.045
        grow = ease((t - start) / 0.18)
        if grow <= 0.01:
            continue
        height = (0.9 + 0.62 * i) * grow
        mix = i / (bars - 1)
        color = tuple(int(pal["accent"][c] * (1 - mix) + pal["accent2"][c] * mix) for c in range(3))
        x = -2.45 + i * 0.88
        z = 1.15 - i * 0.7
        faces += box((x, height / 2 - 1.9, z), (0.86, height, 0.86), color, "bar")

    # play button floats above the top of the staircase
    k = back_out((t - 0.4) / 0.12)
    if k > 0.01:
        bob = 0.16 * math.sin(t * 6.0)
        cy = 3.75 + bob
        tri = triangle_prism((1.85, cy, -1.2), 1.3, 0.34, pal["accent"], "play")
        faces += [(scale_about(p, (2.15, cy, -1.35), max(0.01, k)), n, c, tag) for p, n, c, tag in tri]

    # shards
    for i in range(9):
        ang = 2 * math.pi * i / 9 + 0.3
        rad = 4.4 + 0.5 * math.sin(t * 1.3 + i)
        yy = 0.4 + 3.2 * (0.5 + 0.5 * math.sin(t * 0.8 + i * 1.8))
        k = ease((t - 0.05 - i * 0.02) / 0.2)
        if k <= 0.02:
            continue
        sz = 0.26 * k
        faces += box((rad * math.cos(ang), yy, rad * math.sin(ang) - 1.0), (sz, sz, sz), pal["body"], "shard")
    return faces


SCENES = {"creator": creator_scene}


# ---------------------------------------------------------------- backdrop

_GRID_CACHE = {}

def _lerp(a, b, k):
    return tuple(int(a[i] + (b[i] - a[i]) * k) for i in range(3))


def make_backdrop(pal):
    """Vertical sky gradient + horizon bloom, built once per palette."""
    key = tuple(pal["bg"])
    if key in _GRID_CACHE:
        return _GRID_CACHE[key]
    top = pal["bg"]
    horizon = tuple(min(255, int(c * 2.1 + 12)) for c in pal["bg"])
    img = Image.new("RGB", (W, H), top)
    d = ImageDraw.Draw(img)
    hy = int(H * 0.50)
    for y in range(hy):
        k = (y / max(1, hy)) ** 2.2
        d.line([(0, y), (W, y)], fill=_lerp(top, horizon, k * 0.55))
    for y in range(hy, H):
        k = (y - hy) / max(1, H - hy)
        d.line([(0, y), (W, y)], fill=_lerp(_lerp(top, horizon, 0.55), tuple(int(c * 0.95 + 4) for c in top), k))
    bloom = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bloom)
    bd.ellipse([-W * 0.2, hy - H * 0.30, W * 1.2, hy + H * 0.10], fill=pal["accent2"] + (46,))
    bd.ellipse([W * 0.10, hy - H * 0.20, W * 0.90, hy + H * 0.06], fill=pal["accent"] + (28,))
    img = Image.alpha_composite(img.convert("RGBA"), bloom.filter(ImageFilter.GaussianBlur(120))).convert("RGB")
    _GRID_CACHE[key] = img
    return img


def draw_floor(draw, cam, pal):
    """Receding ground grid: gives the void a floor and a vanishing point."""
    line = tuple(min(255, int(c * 1.9 + 20)) for c in pal["bg"])
    gy = -1.95
    for gx in range(-9, 10):
        pts = []
        for gz in (-7.0, -3.0, 0.5, 4.0, 9.0):
            p, z = cam.project(np.array([[gx, gy, gz]], dtype=np.float32))
            pts.append((float(p[0][0]), float(p[0][1]), float(z[0])))
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]
            if a[2] < 0.6 or b[2] < 0.6:
                continue
            alpha = int(96 * max(0.0, min(1.0, 1.35 - a[2] / 9.0)))
            if alpha <= 3:
                continue
            draw.line([(a[0], a[1]), (b[0], b[1])], fill=line + (alpha,), width=2)
    for gz in range(-7, 10):
        pts = []
        for gx in (-9.0, -4.0, 0.0, 4.0, 9.0):
            p, z = cam.project(np.array([[gx, gy, float(gz)]], dtype=np.float32))
            pts.append((float(p[0][0]), float(p[0][1]), float(z[0])))
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]
            if a[2] < 0.6 or b[2] < 0.6:
                continue
            alpha = int(96 * max(0.0, min(1.0, 1.35 - a[2] / 9.0)))
            if alpha <= 3:
                continue
            draw.line([(a[0], a[1]), (b[0], b[1])], fill=line + (alpha,), width=2)


def fog(color, depth, pal):
    """Push far faces toward the sky colour so depth reads instantly."""
    k = max(0.0, min(0.40, (depth - 3.8) / 16.0))
    return _lerp(color, pal["bg"], k)


def draw_frame(cam, t, pal, scene_fn, duration):
    top, bot = pal["bg"], tuple(max(0, int(c * 0.45)) for c in pal["bg"])
    img = Image.new("RGB", (W, H), top)
    gd0 = ImageDraw.Draw(img)
    for y in range(H):
        f = y / H
        gd0.line([(0, y), (W, y)], fill=tuple(int(top[c] + (bot[c] - top[c]) * f) for c in range(3)))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([W * 0.02, H * 0.18, W * 0.98, H * 0.78], fill=pal["accent2"] + (18,))
    gd.ellipse([W * 0.18, H * 0.32, W * 0.82, H * 0.74], fill=pal["accent"] + (14,))
    img = Image.alpha_composite(img.convert("RGBA"), glow.filter(ImageFilter.GaussianBlur(140))).convert("RGB")
    draw = ImageDraw.Draw(img, "RGBA")

    faces = scene_fn(t, pal, duration)
    projected = []
    for pts, normal, color, tag in faces:
        screen, z = cam.project(pts)
        if (z <= 0.2).any():
            continue
        projected.append((float(z.mean()), screen, normal, color, tag))
    projected.sort(key=lambda f: -f[0])
    for depth, screen, normal, color, tag in projected:
        poly = [(float(x), float(y)) for x, y in screen]
        fill = shade(color, normal, pal)
        draw.polygon(poly, fill=fill + (255,))
        draw.line(poly + [poly[0]], fill=tuple(int(c * 0.5) for c in fill) + (120,), width=2)
    return img


def still(args):
    pal = PALETTES[args.palette]
    scene_fn = SCENES[args.scene]
    t = max(0.0, min(1.0, args.still / max(0.01, args.duration)))
    yaw = math.radians(-14 + 26 * ease(t) + 2.0 * math.sin(t * 4.4))
    pitch = math.radians(17 + 3 * math.sin(t * 2.2))
    cam = Cam(yaw, pitch, 8.8 - 0.8 * ease(t), target=(0.3, 1.0, -0.45))
    img = draw_frame(cam, t, pal, scene_fn, args.duration)
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    img.save(args.out, quality=92)
    print(f"still: {args.out}")


def shade(color, normal, pal):
    lam = max(0.0, float(np.dot(normal, LIGHT)))
    k = 0.82 + 0.58 * lam
    return tuple(min(255, max(0, int(c * k))) for c in color)


def render(args):
    pal = PALETTES[args.palette]
    scene_fn = SCENES[args.scene]
    duration = float(args.duration)
    fps = args.fps
    n = int(duration * fps)
    tmp = args.out.replace(".mp4", ".frames")
    os.makedirs(tmp, exist_ok=True)
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)

    font = ImageFont.truetype(FONT_BOLD, 26)

    for i in range(n):
        t = i / max(1, n - 1)
        yaw = math.radians(-14 + 26 * ease(t) + 2.0 * math.sin(t * 4.4))
        pitch = math.radians(17 + 3 * math.sin(t * 2.2))
        dist = 6.55 - 0.5 * ease(t)
        cam = Cam(yaw, pitch, dist, target=(0.28, 1.05, -0.35))

        img = make_backdrop(pal).copy()
        draw = ImageDraw.Draw(img, "RGBA")
        draw_floor(draw, cam, pal)

        # light pool on the floor, keeps the subject grounded
        glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        gd.ellipse([W * 0.06, H * 0.52, W * 0.94, H * 0.80], fill=pal["accent"] + (30,))
        img = Image.alpha_composite(img.convert("RGBA"), glow.filter(ImageFilter.GaussianBlur(90))).convert("RGB")
        draw = ImageDraw.Draw(img, "RGBA")

        faces = scene_fn(t, pal, duration)
        projected = []
        for pts, normal, color, tag in faces:
            screen, z = cam.project(pts)
            if (z <= 0.2).any():
                continue
            projected.append((float(z.mean()), screen, normal, color, tag))
        projected.sort(key=lambda f: -f[0])

        for depth, screen, normal, color, tag in projected:
            poly = [(float(x), float(y)) for x, y in screen]
            fill = fog(shade(color, normal, pal), depth, pal)
            draw.polygon(poly, fill=fill + (255,))
            draw.line(poly + [poly[0]], fill=tuple(int(c * 0.55) for c in fill) + (110,), width=2)

        # floor shadow under the phone and mic (cheap ellipse, sells the depth)
        for cx, rx in ((0.25, 1.3), (-2.45, 0.55)):
            p, _ = cam.project(np.array([[cx - rx, 0.68, 0.1], [cx + rx, 0.68, 0.1]], dtype=np.float32))
            y, _ = cam.project(np.array([[cx, 0.68, 0.1]], dtype=np.float32))[0][0]
            draw.ellipse([p[0][0], y - 18, p[1][0], y + 18], fill=(0, 0, 0, 90))

        # corner tag + progress strip
        draw.text((64, 110), args.tag.upper(), font=font, fill=pal["text"] + (120,))
        draw.line([(0, H - 10), (W * t, H - 10)], fill=pal["accent"] + (200,), width=6)

        img.save(os.path.join(tmp, f"f{i:04d}.jpg"), quality=92)
        if i % 48 == 0:
            print(f"  frame {i}/{n}", file=sys.stderr)

    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps),
         "-i", os.path.join(tmp, "f%04d.jpg"),
         "-vf", "format=yuv420p,eq=gamma=1.10:saturation=1.18:contrast=1.03,"
                "unsharp=5:5:0.45:5:5:0,vignette=PI/6.8,noise=alls=4:allf=t",
         "-c:v", "libx264", "-preset", "medium",
         "-crf", "20", "-movflags", "+faststart", args.out],
        check=True,
    )
    for f in os.listdir(tmp):
        os.remove(os.path.join(tmp, f))
    os.rmdir(tmp)
    print(f"lowpoly clip: {args.out} ({duration:.1f}s)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--duration", type=float, default=30)
    ap.add_argument("--fps", type=int, default=24)
    ap.add_argument("--scene", default="creator", choices=list(SCENES))
    ap.add_argument("--palette", default="dusk", choices=list(PALETTES))
    ap.add_argument("--tag", default="")
    ap.add_argument("--still", type=float, default=-1, help="render one frame at this time and exit")
    args = ap.parse_args()
    if args.still >= 0:
        still(args)
    else:
        render(args)


if __name__ == "__main__":
    main()
