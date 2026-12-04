#!/usr/bin/env python3
"""
Satellite zoom renderer: orbit view down to a country, with a flag wash.

Imagery is NASA GIBS "Blue Marble" (public domain, no key, no sign-in): the
WMTS epsg4326 tile grid is downloaded once per render, stitched into two
mosaics (a wide one for the opening, a fine one for the close-up) and sampled
by a camera that zooms in over the clip. Country outlines come from the same
Natural Earth GeoJSON the map renderer uses, so the flag wash follows the real
border instead of a box.

No audio: this renders a silent visual clip.

Usage:
  satellite_zoom.py --out clip.mp4 --duration 10 --fps 30 --iso IND
"""
import argparse
import math
import os
import subprocess
import sys
import urllib.request

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1080, 1920
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEO = os.path.join(ROOT, "assets", "geo", "countries.geojson")

TILE = "https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/BlueMarble_NextGeneration/default/500m/{z}/{y}/{x}.jpeg"

# tile matrix as served by GIBS for the 500m Blue Marble layer
GRID = {3: (10, 5), 4: (20, 10), 5: (40, 20), 6: (80, 40)}

FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
DEV_BOLD = "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Bold.ttf"

SAFFRON = (255, 153, 51)
WHITE = (245, 245, 245)
GREEN = (19, 136, 8)


def tile_bounds(z, x, y):
    cols, rows = GRID[z]
    lon0 = -180 + x * (360 / cols)
    lon1 = lon0 + 360 / cols
    lat0 = 90 - y * (180 / rows)
    lat1 = lat0 - 180 / rows
    return lon0, lat1, lon1, lat0  # west, south, east, north


def fetch(z, x, y, cache):
    os.makedirs(cache, exist_ok=True)
    path = os.path.join(cache, f"{z}_{y}_{x}.jpg")
    if not os.path.exists(path) or os.path.getsize(path) < 2000:
        urllib.request.urlretrieve(TILE.format(z=z, x=x, y=y), path)
    return path


def mosaic(level, west, south, east, north, cache):
    cols, rows = GRID[level]
    lw, lh = 360 / cols, 180 / rows
    x0 = int(math.floor((west + 180) / lw))
    x1 = int(math.floor((east + 180 - 1e-6) / lw))
    y0 = int(math.floor((90 - north) / lh))
    y1 = int(math.floor((90 - south - 1e-6) / lh))
    img = Image.new("RGB", ((x1 - x0 + 1) * 512, (y1 - y0 + 1) * 512))
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            try:
                im = Image.open(fetch(level, x, y, cache)).convert("RGB")
            except Exception:
                im = Image.new("RGB", (512, 512), (10, 18, 28))
            img.paste(im.resize((512, 512)), ((x - x0) * 512, (y - y0) * 512))
    bounds = (x0 * lw - 180, 90 - (y1 + 1) * lh, (x1 + 1) * lw - 180, 90 - y0 * lh)
    return img, bounds


def _rings_from(geom):
    polys = [geom.get("coordinates")] if geom.get("type") == "Polygon" else geom.get("coordinates", [])
    for poly in polys or []:
        if poly:
            yield np.array(poly[0], dtype=np.float32)


def country_rings(iso):
    """Country outline, plus its claimed areas when a claim set ships with it.

    Natural Earth's 110m country polygon for India is the de-facto line: it
    leaves Jammu & Kashmir out. For a national-flag shot that reads wrong to an
    Indian viewer, so the claimed polygons (public domain, 10m disputed areas)
    are merged in when present.
    """
    import json

    with open(GEO, encoding="utf-8") as f:
        data = json.load(f)
    rings = []
    for feat in data["features"]:
        props = feat.get("properties", {})
        code = props.get("ISO_A3") or props.get("ADM0_A3") or props.get("SOV_A3")
        if code != iso:
            continue
        rings.extend(_rings_from(feat.get("geometry") or {}))

    claims = os.path.join(ROOT, "assets", "geo", f"{iso.lower()}_claims.json")
    if not os.path.exists(claims):
        claims = os.path.join(ROOT, "assets", "geo", "india_claims.json") if iso == "IND" else claims
    if os.path.exists(claims):
        with open(claims, encoding="utf-8") as f:
            extra = json.load(f)
        for feat in extra.get("features", []):
            rings.extend(_rings_from(feat.get("geometry") or {}))
    return rings


def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


class Camera:
    def __init__(self, lat, lon, span):
        self.lat, self.lon, self.span = lat, lon, span

    def sample(self, mosaic_img, bounds, size=(W, H)):
        west, south, east, north = bounds
        mw, mh = mosaic_img.size
        ppd_x = mw / (east - west)
        ppd_y = mh / (north - south)
        vspan = self.span * H / W
        x0 = (self.lon - self.span / 2 - west) * ppd_x
        x1 = (self.lon + self.span / 2 - west) * ppd_x
        y0 = (north - (self.lat + vspan / 2)) * ppd_y
        y1 = (north - (self.lat - vspan / 2)) * ppd_y
        # clamp into the mosaic so edges never show black
        x0c, x1c = max(0, x0), min(mw, x1)
        y0c, y1c = max(0, y0), min(mh, y1)
        crop = mosaic_img.crop((int(x0c), int(y0c), int(x1c), int(y1c))).resize(size, Image.LANCZOS)
        return crop

    def to_screen(self, lon, lat):
        vspan = self.span * H / W
        x = (lon - (self.lon - self.span / 2)) / self.span * W
        y = ((self.lat + vspan / 2) - lat) / vspan * H
        return x, y


def flag_mask(size, rings, cam, reveal=1.0):
    """Tricolour clipped to the country's real outline, plus a soft glow."""
    mask = Image.new("L", size, 0)
    md = ImageDraw.Draw(mask)
    for ring in rings:
        pts = [cam.to_screen(float(lon), float(lat)) for lon, lat in ring]
        if len(pts) > 2:
            md.polygon(pts, fill=255)

    ys = list(cam.to_screen(0, lat)[1] for lat in np.linspace(-60, 60, 2))
    # vertical extent of the country in screen space drives the band heights
    all_y = []
    for ring in rings:
        for lon, lat in ring[:: max(1, len(ring) // 60)]:
            all_y.append(cam.to_screen(float(lon), float(lat))[1])
    if not all_y:
        return None, None
    top, bot = min(all_y), max(all_y)
    band = (bot - top) / 3

    flag = Image.new("RGBA", size, (0, 0, 0, 0))
    fd = ImageDraw.Draw(flag)
    fd.rectangle([0, top, W, top + band], fill=SAFFRON + (255,))
    fd.rectangle([0, top + band, W, top + 2 * band], fill=WHITE + (255,))
    fd.rectangle([0, top + 2 * band, W, bot], fill=GREEN + (255,))

    # chakra hint
    cx, cy = cam.to_screen(20.6, 22.0)
    r = max(18, band * 0.32)
    fd.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(10, 20, 60, 255), width=max(3, int(r * 0.12)))

    if reveal < 1.0:
        cut = Image.new("L", size, 0)
        ImageDraw.Draw(cut).rectangle([0, -10, W, top + (bot - top) * reveal], fill=255)
        mask = Image.composite(mask, Image.new("L", size, 0), cut)

    flag.putalpha(mask)
    return flag, (top, bot)


def render(args):
    duration = float(args.duration)
    fps = args.fps
    n = int(round(duration * fps))
    cache = os.path.join(os.path.dirname(os.path.abspath(args.out)), "sat-tiles")
    os.makedirs(cache, exist_ok=True)
    tmp = args.out.replace(".mp4", ".frames")
    os.makedirs(tmp, exist_ok=True)

    rings = country_rings(args.iso)
    if not rings:
        print(f"country {args.iso} not in the GeoJSON", file=sys.stderr)
        sys.exit(2)

    all_lon = np.concatenate([r[:, 0] for r in rings])
    all_lat = np.concatenate([r[:, 1] for r in rings])
    c_lon = float(np.median(all_lon))
    c_lat = float(np.median(all_lat))
    width_deg = float(all_lon.max() - all_lon.min())
    end_span = width_deg * 1.22

    wide, wbounds = mosaic(3, c_lon - 62, c_lat - 46, c_lon + 62, c_lat + 46, cache)
    fine, fbounds = mosaic(5, c_lon - 24, c_lat - 20, c_lon + 24, c_lat + 20, cache)

    f_tag = ImageFont.truetype(DEV_BOLD, 40) if os.path.exists(DEV_BOLD) else ImageFont.truetype(FONT_BOLD, 40)

    for i in range(n):
        t = i / max(1, n - 1)
        u = ease(min(1.0, t / 0.86))
        span = 118 - (118 - end_span) * u
        cam = Camera(c_lat + (1 - u) * 6, c_lon, span)

        use_fine = span < 42
        if not use_fine:
            frame = cam.sample(wide, wbounds)
        elif span > 34:
            # hand over from the wide mosaic to the fine one while moving fast
            a = cam.sample(wide, wbounds)
            b = cam.sample(fine, fbounds)
            mix = ease((42 - span) / 8)
            frame = Image.blend(a, b, mix)
        else:
            frame = cam.sample(fine, fbounds)

        frame = frame.filter(ImageFilter.UnsharpMask(radius=2, percent=55, threshold=3))

        # country outline guides the eye in, then the flag wipes down over it
        if t > 0.28:
            a = ease((t - 0.28) / 0.22)
            line = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            ld = ImageDraw.Draw(line)
            for ring in rings:
                pts = [cam.to_screen(float(lon), float(lat)) for lon, lat in ring[::3]]
                if len(pts) > 2:
                    ld.line(pts, fill=(255, 255, 255, int(150 * a)), width=3, joint="curve")
            frame = Image.alpha_composite(frame.convert("RGBA"), line).convert("RGB")

        if t > 0.7:
            alpha = ease((t - 0.7) / 0.12)
            reveal = ease((t - 0.72) / 0.14)
            flag, extent = flag_mask((W, H), rings, cam, reveal=reveal)
            if flag is not None:
                arr = np.asarray(flag).astype(np.float32)
                arr[:, :, 3] *= 0.42 * alpha
                frame = Image.alpha_composite(frame.convert("RGBA"), Image.fromarray(arr.astype(np.uint8))).convert("RGB")

        # vignette
        vig = Image.new("L", (W, H), 0)
        vd = ImageDraw.Draw(vig)
        vd.ellipse([-W * 0.35, -H * 0.2, W * 1.35, H * 1.2], fill=255)
        vig = vig.filter(ImageFilter.GaussianBlur(160))
        dark = Image.new("RGB", (W, H), (2, 4, 8))
        frame = Image.composite(frame, Image.blend(frame, dark, 0.85), vig)

        d = ImageDraw.Draw(frame, "RGBA")
        if t > 0.78:
            a = int(220 * ease((t - 0.78) / 0.12))
            label = args.label
            tw = d.textlength(label, font=f_tag)
            bx, by = 64, 118
            d.rounded_rectangle([bx, by, bx + tw + 44, by + 66], radius=14, fill=(6, 12, 20, int(a * 0.75)))
            d.text((bx + 22, by + 10), label, font=f_tag, fill=(245, 248, 252, a))
        d.line([(0, H - 10), (W * t, H - 10)], fill=(255, 255, 255, 90), width=5)

        frame.save(os.path.join(tmp, f"f{i:04d}.jpg"), quality=93)
        if i % 30 == 0:
            print(f"  frame {i}/{n}", file=sys.stderr)

    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps),
         "-i", os.path.join(tmp, "f%04d.jpg"),
         "-vf", "format=yuv420p", "-c:v", "libx264", "-preset", "medium",
         "-crf", "19", "-movflags", "+faststart", "-an", args.out],
        check=True,
    )
    for f in os.listdir(tmp):
        os.remove(os.path.join(tmp, f))
    os.rmdir(tmp)
    print(f"satellite clip: {args.out} ({duration:.1f}s, silent)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--duration", type=float, default=10)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--iso", default="IND")
    ap.add_argument("--label", default="भारत")
    render(ap.parse_args())


if __name__ == "__main__":
    main()
