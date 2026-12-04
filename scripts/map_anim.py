#!/usr/bin/env python3
"""
Map-animation renderer: turns free Natural Earth country outlines into a
1080x1920 animated map clip (camera moves, focus country, animated route).

Everything here is free: Natural Earth 1:110m country polygons are public
domain, and the animation is drawn with Pillow + numba-free numpy.

Usage:
  map_anim.py --out clip.mp4 --duration 25 --fps 24
              --focus PAN,PMA --center 8.6,-78.5 --span 6.5
              --route "8.98,-79.52:7.2,-77.0" --label "100 km missing"
"""
import argparse
import json
import math
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEO = os.path.join(ROOT, "assets", "geo", "countries.geojson")
W, H = 1080, 1920

FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
DEV_BOLD = "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Bold.ttf"
DEV_REG = "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf"


def pick_font(text, size, bold=True):
    """Devanagari (and other Indic) labels need a font that actually has glyphs."""
    indic = any(ord(c) > 0x0900 for c in text)
    if indic and os.path.exists(DEV_BOLD):
        return ImageFont.truetype(DEV_BOLD if bold else DEV_REG, size)
    return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, size)

PALETTES = {
    "atlas": dict(ocean=(6, 12, 20), land=(29, 45, 59), edge=(82, 112, 131), focus=(56, 84, 104),
                  grid=(30, 48, 62), accent=(200, 247, 81), text=(244, 248, 252),
                  warn=(255, 104, 84)),
    "paper": dict(ocean=(242, 240, 234), land=(222, 217, 204), edge=(150, 146, 136), focus=(206, 198, 180),
                  grid=(210, 206, 196), accent=(200, 60, 40), text=(30, 30, 30),
                  warn=(180, 40, 30)),
}

# ---------------------------------------------------------------- geo loading


def rings_from_geometry(geom):
    """Yields (exterior, [holes]) rings as numpy arrays of (lon, lat)."""
    if not geom:
        return
    t, c = geom.get("type"), geom.get("coordinates")
    polys = [c] if t == "Polygon" else (c if t == "MultiPolygon" else [])
    for poly in polys:
        if not poly:
            continue
        ext = np.array(poly[0], dtype=np.float32)
        if len(ext) < 3:
            continue
        yield ext


def load_countries(path):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    out = []
    for feat in data["features"]:
        props = feat.get("properties", {})
        iso = props.get("ISO_A3") or props.get("ADM0_A3") or props.get("SOV_A3") or ""
        name = props.get("NAME") or props.get("ADMIN") or ""
        geom = feat.get("geometry")
        if not geom:
            continue
        for ring in rings_from_geometry(geom):
            lon, lat = ring[:, 0], ring[:, 1]
            out.append({
                "iso": str(iso),
                "name": name,
                "ring": ring,
                "bbox": (lon.min(), lat.min(), lon.max(), lat.max()),
                "anchor": (float(lon.mean()), float(lat.mean())),
            })
    return out


# ---------------------------------------------------------------- projection


class Camera:
    def __init__(self, lat, lon, span_lon):
        self.lat, self.lon, self.span_lon = lat, lon, span_lon

    def ppd(self):
        return W / max(1e-6, self.span_lon)

    def project(self, pts):
        """(lon,lat) array -> (x,y) screen array, cropped to the viewport."""
        k = self.ppd()
        x = (pts[:, 0] - (self.lon - self.span_lon / 2)) * k
        y = ((self.lat + (H / k) / 2) - pts[:, 1]) * k
        return np.stack([x, y], axis=1)


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def camera_at(t, tlat=18.0, tlon=-70.0, tspan=300.0):
    """World view -> region -> target. t in 0..1."""
    tspan = max(0.4, tspan)
    far = max(6.0, min(320.0, tspan * 45))
    mid = max(3.0, min(120.0, tspan * 7))
    keys = [
        (0.00, dict(lat=tlat * 0.35 + 12, lon=tlon - 22, span=far)),
        (0.24, dict(lat=tlat * 0.8 + 2, lon=tlon - 9, span=mid)),
        (0.58, dict(lat=tlat, lon=tlon, span=max(1.2, tspan * 2.1))),
        (1.00, dict(lat=tlat, lon=tlon, span=tspan)),
    ]
    for i in range(len(keys) - 1):
        t0, a = keys[i]
        t1, b = keys[i + 1]
        if t <= t1 or i == len(keys) - 2:
            u = smooth((t - t0) / (t1 - t0))
            return Camera(
                lerp(a["lat"], b["lat"], u),
                lerp(a["lon"], b["lon"], u),
                math.exp(lerp(math.log(a["span"]), math.log(b["span"]), u)),
            )
    return Camera(**keys[-1][1])


# ---------------------------------------------------------------- drawing


def dashed_line(draw, p0, p1, progress, color, width=6, dash=22, gap=14):
    total = math.dist(p0, p1)
    if total < 1:
        return
    end = total * max(0.0, min(1.0, progress))
    d = 0.0
    while d < end:
        a, b = d, min(d + dash, end)
        x0 = p0[0] + (p1[0] - p0[0]) * (a / total)
        y0 = p0[1] + (p1[1] - p0[1]) * (a / total)
        x1 = p0[0] + (p1[0] - p0[0]) * (b / total)
        y1 = p0[1] + (p1[1] - p0[1]) * (b / total)
        draw.line([(x0, y0), (x1, y1)], fill=color, width=width)
        d += dash + gap


def draw_graticule(draw, cam, pal):
    step = 30 if cam.span_lon > 120 else 10 if cam.span_lon > 30 else 2 if cam.span_lon > 8 else 0.5
    k = cam.ppd()
    top_lat = cam.lat + (H / k) / 2
    bot_lat = cam.lat - (H / k) / 2
    # meridians
    lon0 = math.floor((cam.lon - cam.span_lon / 2) / step) * step
    lon = lon0
    while lon <= cam.lon + cam.span_lon / 2:
        x = (lon - (cam.lon - cam.span_lon / 2)) * k
        draw.line([(x, 0), (x, H)], fill=pal["grid"], width=1)
        lon += step
    lat = math.floor(bot_lat / step) * step
    while lat <= top_lat:
        y = (top_lat - lat) * k
        draw.line([(0, y), (W, y)], fill=pal["grid"], width=1)
        lat += step


def screen_polygon(cam, ring):
    pts = cam.project(ring)
    xs, ys = pts[:, 0], pts[:, 1]
    if xs.max() < -40 or xs.min() > W + 40 or ys.max() < -40 or ys.min() > H + 40:
        return None
    return [(float(x), float(y)) for x, y in pts]


def visible(ring_bbox, cam):
    lon_min, lat_min, lon_max, lat_max = ring_bbox
    k = cam.ppd()
    left, right = cam.lon - cam.span_lon / 2, cam.lon + cam.span_lon / 2
    top = cam.lat + (H / k) / 2
    bottom = cam.lat - (H / k) / 2
    return not (lon_max < left or lon_min > right or lat_max < bottom or lat_min > top)


# ---------------------------------------------------------------- main render


def render(args):
    """Single-scene clip (legacy flags)."""
    pal = PALETTES[args.palette]
    countries = load_countries(GEO)
    focus = set((args.focus or "").split(",")) - {""}
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    tmp = args.out.replace(".mp4", ".frames")
    os.makedirs(tmp, exist_ok=True)

    duration = float(args.duration)
    fps = args.fps
    n = int(duration * fps)
    route = None
    if args.route:
        a, b = args.route.split(":")
        la1, lo1 = [float(v) for v in a.split(",")]
        la2, lo2 = [float(v) for v in b.split(",")]
        route = ((lo1, la1), (lo2, la2))

    font_path = FONT_BOLD if args.palette == "atlas" else FONT_BOLD
    try:
        f_tag = pick_font(args.label or args.tag or "A", 34)
        f_small = pick_font(args.tag or "A", 26, bold=False)
        f_big = pick_font(args.tag or "A", 46)
        f_scale = ImageFont.truetype(FONT_REG, 26)
    except Exception:
        f_tag = f_small = f_big = ImageFont.load_default()

    tlat, tlon = [float(v) for v in (args.center or "18,-70").split(",")]
    for i in range(n):
        t = i / max(1, n - 1)
        cam = camera_at(t, tlat, tlon, float(args.span))
        img = Image.new("RGB", (W, H), pal["ocean"])
        draw = ImageDraw.Draw(img, "RGBA")
        draw_graticule(draw, cam, pal)

        # land
        for c in countries:
            if not visible(c["bbox"], cam):
                continue
            poly = screen_polygon(cam, c["ring"])
            if not poly:
                continue
            is_focus = c["iso"] in focus
            if is_focus:
                draw.polygon(poly, fill=pal["focus"] + (255,), outline=pal["accent"] + (255,))
                draw.line(poly + [poly[0]], fill=pal["accent"] + (255,), width=3)
            else:
                draw.polygon(poly, fill=pal["land"] + (255,), outline=pal["edge"] + (170,))

        # route + markers, revealed from 45% to 88% of the clip
        route_p = smooth((t - 0.45) / 0.43) if route else 0
        if route and cam.span_lon < 40:
            pa = cam.project(np.array([route[0]], dtype=np.float32))[0]
            pb = cam.project(np.array([route[1]], dtype=np.float32))[0]
            p0, p1 = (float(pa[0]), float(pa[1])), (float(pb[0]), float(pb[1]))
            dashed_line(draw, p0, p1, route_p, pal["warn"] + (235,), width=7, dash=26, gap=16)

            for (px, py), lab in ((p0, "A"), (p1, "B")):
                r = 13
                draw.ellipse([px - r, py - r, px + r, py + r], fill=pal["text"] + (255,))
                draw.ellipse([px - r + 5, py - r + 5, px + r - 5, py + r - 5], fill=pal["warn"] + (255,))

            if 0.5 < route_p < 1:
                mx = p0[0] + (p1[0] - p0[0]) * route_p
                my = p0[1] + (p1[1] - p0[1]) * route_p
                g = 22 + 6 * math.sin(t * 40)
                draw.ellipse([mx - g, my - g, mx + g, my + g], outline=pal["accent"] + (180,), width=3)

            if route_p >= 0.90:
                # gap marker between the two ends
                gx, gy = (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2
                s = 18
                draw.line([(gx - s, gy - s), (gx + s, gy + s)], fill=pal["warn"] + (255,), width=6)
                draw.line([(gx - s, gy + s), (gx + s, gy - s)], fill=pal["warn"] + (255,), width=6)
                if args.label:
                    tw = draw.textlength(args.label, font=f_tag)
                    bx, by = gx - tw / 2 - 18, gy + 34
                    draw.rounded_rectangle([bx, by, bx + tw + 36, by + 56], radius=12, fill=pal["ocean"] + (235,), outline=pal["warn"] + (255,), width=2)
                    draw.text((bx + 18, by + 10), args.label, font=f_tag, fill=pal["text"] + (255,))

        # pin + label (for scenes that mark one point rather than a route)
        if args.pin:
            plat, plon = [float(v) for v in args.pin.split(",")]
            pp = cam.project(np.array([[plon, plat]], dtype=np.float32))[0]
            px, py = float(pp[0]), float(pp[1])
            if 0 <= px <= W and 0 <= py <= H:
                pulse = 0.5 + 0.5 * math.sin(t * 26)
                for ring, alpha in ((26, 70), (18, 110), (11, 200)):
                    draw.ellipse([px - ring, py - ring, px + ring, py + ring], outline=pal["warn"] + (alpha,), width=2)
                draw.ellipse([px - 7, py - 7, px + 7, py + 7], fill=pal["warn"] + (255,))
                if args.label and t > 0.55:
                    tw = draw.textlength(args.label, font=f_tag)
                    bx = min(W - tw - 60, px + 26)
                    by = max(60, py - 34)
                    draw.rounded_rectangle([bx, by, bx + tw + 32, by + 54], radius=12,
                                           fill=pal["ocean"] + (230,), outline=pal["warn"] + (255,), width=2)
                    draw.text((bx + 16, by + 9), args.label, font=f_tag, fill=pal["text"] + (255,))

        # scale bar bottom-left
        k = cam.ppd()
        target_px = 190
        deg = target_px / k
        km = deg * 111.32 * math.cos(math.radians(cam.lat))
        nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]
        km_nice = min(nice, key=lambda v: abs(v - km))
        bar_px = (km_nice / 111.32 / max(0.2, math.cos(math.radians(cam.lat)))) * k
        bx, by = 64, H - 150
        draw.line([(bx, by), (bx + bar_px, by)], fill=pal["text"] + (170,), width=3)
        draw.line([(bx, by - 8), (bx, by + 8)], fill=pal["text"] + (170,), width=3)
        draw.line([(bx + bar_px, by - 8), (bx + bar_px, by + 8)], fill=pal["text"] + (170,), width=3)
        label = f"{km_nice} km" if km_nice >= 1 else f"{int(km_nice * 1000)} m"
        draw.text((bx, by - 44), label, font=f_scale, fill=pal["text"] + (165,))

        # corner tag
        if args.tag:
            draw.text((64, 110), args.tag.upper(), font=f_small, fill=pal["text"] + (110,))

        img.save(os.path.join(tmp, f"f{i:04d}.jpg"), quality=92)

        if i % 30 == 0:
            print(f"  frame {i}/{n}", file=sys.stderr)

    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps),
         "-i", os.path.join(tmp, "f%04d.jpg"),
         "-vf", "format=yuv420p", "-c:v", "libx264", "-preset", "medium",
         "-crf", "20", "-movflags", "+faststart", args.out],
        check=True,
    )
    for f in os.listdir(tmp):
        os.remove(os.path.join(tmp, f))
    os.rmdir(tmp)
    print(f"map clip: {args.out}")



# ---------------------------------------------------------------- storyboard

def ease_io(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def parse_points(spec):
    """'lat,lon;lat,lon;...' -> [(lon,lat), ...]"""
    pts = []
    for chunk in (spec or "").split(";"):
        chunk = chunk.strip()
        if not chunk:
            continue
        lat, lon = [float(v) for v in chunk.split(",")]
        pts.append((lon, lat))
    return pts


def dashed_path(draw, pts, progress, color, width=7, dash=26, gap=16):
    """Dashes along a polyline, revealed up to `progress` of its length."""
    if len(pts) < 2:
        return
    segs = [math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    total = sum(segs)
    if total <= 0:
        return
    end = total * max(0.0, min(1.0, progress))
    walked = 0.0
    phase = 0.0  # distance into current dash/gap cycle
    for i, seg in enumerate(segs):
        if walked >= end:
            break
        a, b = pts[i], pts[i + 1]
        take = min(seg, end - walked)
        step = 2.0
        d = 0.0
        while d < take:
            nxt = min(take, d + step)
            p0 = _along(a, b, d / seg)
            p1 = _along(a, b, nxt / seg)
            if phase < dash:
                draw.line([p0, p1], fill=color, width=width)
            phase = (phase + (nxt - d)) % (dash + gap)
            d = nxt
        walked += seg


def _along(a, b, u):
    return (a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u)


def fit_text(draw, text, font, max_width):
    """Shrink a label until it fits the frame width."""
    if not text:
        return text, font
    size = font.size
    while draw.textlength(text, font=font) > max_width and size > 18:
        size -= 2
        font = ImageFont.truetype(font.path, size) if hasattr(font, "path") else font
    return text, font


def draw_chip(draw, xy, text, font, pal, accent=None, pad=(18, 12)):
    tw = draw.textlength(text, font=font)
    th = font.size + 8
    x, y = xy
    x = max(24, min(W - tw - pad[0] * 2 - 24, x))
    y = max(24, min(H - th - pad[1] * 2 - 24, y))
    draw.rounded_rectangle([x, y, x + tw + pad[0] * 2, y + th + pad[1] * 2], radius=14,
                           fill=pal["ocean"] + (228,), outline=(accent or pal["warn"]) + (255,), width=2)
    draw.text((x + pad[0], y + pad[1]), text, font=font, fill=pal["text"] + (255,))
    return (x, y, x + tw + pad[0] * 2, y + th + pad[1] * 2)


def scene_camera(scene, u, index):
    """Camera path inside one scene: wide establishing push, then a slow drift."""
    cen = scene.get("center") or [20.0, 78.0]
    span = float(scene.get("span") or 12)
    frm = scene.get("from")
    if frm:
        f_lat, f_lon = frm.get("center", [cen[0] - span * 0.3, cen[1] - span * 0.45])
        f_span = float(frm.get("span", span * 2.6))
    else:
        # gentle lift from a slightly wider, offset view
        f_lat = cen[0] - span * 0.10
        f_lon = cen[1] - span * 0.18
        f_span = span * 1.75
    if index == 0 and not frm:
        f_lat, f_lon, f_span = 12.0, 30.0, 120.0
    move = 0.72
    drift = max(0.0, (u - move) / max(1e-6, 1 - move))
    k = ease_io(u / move) if u < move else 1.0
    lat = lerp(f_lat, cen[0], k)
    lon = lerp(f_lon, cen[1], k)
    sp = math.exp(lerp(math.log(max(0.5, f_span)), math.log(span), k))
    if u >= move:
        side = 1 if index % 2 == 0 else -1
        sp *= 1 - 0.05 * ease_io(drift)
        lon += side * span * 0.05 * ease_io(drift)
        lat += span * 0.02 * ease_io(drift) if index % 3 == 0 else 0
    return Camera(lat, lon, sp)


def render_storyboard(args):
    pal = PALETTES[args.palette]
    countries = load_countries(GEO)
    with open(args.storyboard, encoding="utf-8") as f:
        board = json.load(f)
    scenes = board["scenes"]
    duration = float(board.get("duration") or args.duration)
    fps = int(board.get("fps") or args.fps)
    n = int(round(duration * fps))

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    tmp = args.out.replace(".mp4", ".frames")
    os.makedirs(tmp, exist_ok=True)

    f_scale = ImageFont.truetype(FONT_REG, 26)
    f_chap_no = pick_font("१", 30)
    f_title_cache = {}

    def title_font(text, size=40):
        key = (text, size)
        if key not in f_title_cache:
            f_title_cache[key] = pick_font(text, size)
        return f_title_cache[key]

    def scene_at(t):
        for i, sc in enumerate(scenes):
            if t < sc["end"] or i == len(scenes) - 1:
                return i, sc
        return len(scenes) - 1, scenes[-1]

    for i in range(n):
        t = i / fps
        idx, sc = scene_at(t)
        dur = max(0.1, sc["end"] - sc["start"])
        u = min(1.0, max(0.0, (t - sc["start"]) / dur))
        cam = scene_camera(sc, u, idx)
        img = Image.new("RGB", (W, H), pal["ocean"])
        draw = ImageDraw.Draw(img, "RGBA")
        draw_graticule(draw, cam, pal)

        focus = set((sc.get("focus") or "").split(",")) - {""}
        for c in countries:
            if not visible(c["bbox"], cam):
                continue
            poly = screen_polygon(cam, c["ring"])
            if not poly:
                continue
            if c["iso"] in focus:
                draw.polygon(poly, fill=pal["focus"] + (255,), outline=pal["accent"] + (255,))
                draw.line(poly + [poly[0]], fill=pal["accent"] + (255,), width=3)
            else:
                draw.polygon(poly, fill=pal["land"] + (255,), outline=pal["edge"] + (170,))

        # route reveal: 18%..62% of the scene
        route_pts = parse_points(sc.get("route"))
        route_p = ease_io((u - 0.18) / 0.44) if route_pts else 0
        if route_pts and cam.span_lon < 55:
            pts = [tuple(float(v) for v in p) for p in cam.project(np.array(route_pts, dtype=np.float32))]
            dashed_path(draw, pts, route_p, pal["warn"] + (238,))
            if route_p > 0.02:
                for p in (pts[0], pts[-1]):
                    r = 12
                    draw.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=pal["text"] + (255,))
                    draw.ellipse([p[0] - r + 5, p[1] - r + 5, p[0] + r - 5, p[1] + r - 5], fill=pal["warn"] + (255,))
            if route_p >= 0.94 and sc.get("label"):
                lp = pts[len(pts) // 2]
                lab_font = title_font(sc["label"], 34)
                draw_chip(draw, (lp[0] + 26, lp[1] + 22), sc["label"], lab_font, pal)

        pins = []
        if sc.get("pin"):
            pins.append({"at": sc["pin"], "label": sc.get("label", "")})
        for p in sc.get("pins") or []:
            pins.append(p)
        pin_show = u >= 0.26
        for pi, p in enumerate(pins):
            plat, plon = [float(v) for v in p["at"].split(",")]
            pp = cam.project(np.array([[plon, plat]], dtype=np.float32))[0]
            px, py = float(pp[0]), float(pp[1])
            if not (-40 <= px <= W + 40 and -40 <= py <= H + 40):
                continue
            if not pin_show:
                continue
            pulse = 0.5 + 0.5 * math.sin(t * 14 + pi)
            for ring, alpha in ((30, 60), (20, 110), (11, 210)):
                draw.ellipse([px - ring, py - ring, px + ring, py + ring], outline=pal["warn"] + (int(alpha * (0.6 + 0.4 * pulse)),), width=2)
            draw.ellipse([px - 7, py - 7, px + 7, py + 7], fill=pal["warn"] + (255,))
            lab = p.get("label") or ""
            if lab and u > 0.34:
                lab_font = title_font(lab, 34)
                draw_chip(draw, (px + 26, py - 40), lab, lab_font, pal)

        # scale bar (bottom-left, above the progress strip)
        k = cam.ppd()
        deg = 190 / k
        km = deg * 111.32 * math.cos(math.radians(cam.lat))
        nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]
        km_nice = min(nice, key=lambda v: abs(v - km))
        bar_px = (km_nice / 111.32 / max(0.2, math.cos(math.radians(cam.lat)))) * k
        bx, by = 64, H - 176
        draw.line([(bx, by), (bx + bar_px, by)], fill=pal["text"] + (165,), width=3)
        draw.line([(bx, by - 8), (bx, by + 8)], fill=pal["text"] + (165,), width=3)
        draw.line([(bx + bar_px, by - 8), (bx + bar_px, by + 8)], fill=pal["text"] + (165,), width=3)
        draw.text((bx, by - 44), f"{km_nice} km", font=f_scale, fill=pal["text"] + (160,))

        # chapter title: number + headline, top-left
        chap = sc.get("chapter")
        title = sc.get("title")
        if title:
            a = ease_io((u - 0.02) / 0.12) if u < 0.2 else 1.0
            col = pal["text"] + (int(235 * a),)
            if chap:
                draw.text((64, 96), str(chap).zfill(2), font=f_chap_no, fill=pal["accent"] + (int(220 * a),))
            tf = title_font(title, 42)
            draw.text((64, 140), title, font=tf, fill=col)
            if sc.get("kicker"):
                kf = title_font(sc["kicker"], 28)
                draw.text((64, 196), sc["kicker"], font=kf, fill=pal["text"] + (int(150 * a),))
        elif sc.get("tag"):
            draw.text((64, 110), sc["tag"], font=title_font(sc["tag"], 28), fill=pal["text"] + (120,))

        # scrubber: whole-video progress
        p = t / duration
        draw.line([(0, H - 10), (W, H - 10)], fill=pal["grid"] + (255,), width=6)
        draw.line([(0, H - 10), (W * p, H - 10)], fill=pal["accent"] + (220,), width=6)

        img.save(os.path.join(tmp, f"f{i:04d}.jpg"), quality=92)
        if i % max(1, fps * 10) == 0:
            print(f"  frame {i}/{n} ({t:.0f}s)", file=sys.stderr)

    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps),
         "-i", os.path.join(tmp, "f%04d.jpg"),
         "-vf", "format=yuv420p", "-c:v", "libx264", "-preset", "medium",
         "-crf", "20", "-movflags", "+faststart", args.out],
        check=True,
    )
    for f in os.listdir(tmp):
        os.remove(os.path.join(tmp, f))
    os.rmdir(tmp)
    print(f"map storyboard clip: {args.out} ({duration:.1f}s, {n} frames)")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--duration", type=float, default=25)
    p.add_argument("--fps", type=int, default=24)
    p.add_argument("--focus", default="", help="ISO_A3 codes, comma separated")
    p.add_argument("--center", default="18,-70", help="lat,lon")
    p.add_argument("--span", type=float, default=300.0, help="longitude width at the end of the move")
    p.add_argument("--route", default="", help="lat1,lon1:lat2,lon2")
    p.add_argument("--label", default="")
    p.add_argument("--tag", default="")
    p.add_argument("--pin", default="", help="lat,lon to mark with a labelled pin")
    p.add_argument("--palette", default="atlas", choices=list(PALETTES))
    p.add_argument("--storyboard", default="", help="JSON storyboard of timed scenes")
    args = p.parse_args()
    if args.storyboard:
        render_storyboard(args)
    else:
        render(args)


if __name__ == "__main__":
    main()
