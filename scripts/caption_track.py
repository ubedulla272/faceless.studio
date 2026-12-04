#!/usr/bin/env python3
"""
Caption track renderer for scripts libass cannot shape (Devanagari, Bengali,
Tamil, Arabic, Thai...). Pillow uses Raqm/HarfBuzz, so conjuncts and matras
come out right.

Output: a QuickTime Animation (.mov, qtrle) clip with an alpha channel, 1080x1920,
that the FFmpeg pass overlays on top of the video. Timing comes from the same
word list the ASS path uses, so captions stay word-synced.

Usage:
  caption_track.py --words words.json --out caps.mov --duration 31.5 --fps 24
                   --style bold-yellow --font "Noto Sans Devanagari" --size 84
                   --accent "#FFD93D" --color "#FFFFFF" --max-words 3
"""
import argparse
import json
import math
import os
import shutil
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

W, H = 1080, 1920
FONT_DIRS = [
    "/usr/share/fonts/truetype/noto",
    "/usr/share/fonts/truetype/dejavu",
    "/usr/share/fonts/truetype/liberation",
]


def find_font(family: str, bold: bool = True) -> str | None:
    want = family.lower().replace(" ", "")
    for d in FONT_DIRS:
        if not os.path.isdir(d):
            continue
        for f in sorted(os.listdir(d)):
            if not f.lower().endswith(".ttf"):
                continue
            stem = f.lower().replace("-", "").replace("_", "").replace(" ", "")
            if want.replace("notosans", "notosans") in stem:
                if bold and "bold" in stem:
                    return os.path.join(d, f)
                if not bold and ("regular" in stem or "book" in stem):
                    return os.path.join(d, f)
    for d in FONT_DIRS:
        if os.path.isdir(d):
            for f in sorted(os.listdir(d)):
                if f.lower().endswith(".ttf") and "bold" in f.lower():
                    return os.path.join(d, f)
    return None


def hex_rgb(h: str):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def chunk_words(words, max_words):
    chunks, cur = [], []
    for w in words:
        cur.append(w)
        ends = w["w"][-1:] in ".!?।"
        long = len(" ".join(x["w"] for x in cur)) >= 19
        if len(cur) >= max_words or ends or long:
            chunks.append(cur)
            cur = []
    if cur:
        chunks.append(cur)
    return chunks


def layout(tokens, font, max_width):
    """Greedy wrap -> list of lines, each a list of (word, width)."""
    space = font.getlength(" ")
    lines, line, line_w = [], [], 0.0
    for tok in tokens:
        tw = font.getlength(tok)
        add = tw + (space if line else 0)
        if line and line_w + add > max_width:
            lines.append(line)
            line, line_w = [tok], tw
        else:
            line.append(tok)
            line_w += add
    if line:
        lines.append(line)
    return lines[:3]


def render_chunk(tokens, active, font, accent, color, stroke, stroke_color):
    """One RGBA canvas with the chunk drawn, the active word accented."""
    pad = 60
    max_w = W - 180
    lines = layout(tokens, font, max_w)
    lh = int(font.size * 1.28)
    height = lh * len(lines) + pad * 2
    img = Image.new("RGBA", (W, height), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    space = font.getlength(" ")
    idx = 0
    for li, line in enumerate(lines):
        line_w = sum(font.getlength(t) for t in line) + space * (len(line) - 1)
        x = (W - line_w) / 2
        y = pad + li * lh
        for tok in line:
            fill = accent if idx == active else color
            d.text((x, y), tok, font=font, fill=fill + (255,),
                   stroke_width=stroke, stroke_fill=stroke_color + (255,))
            x += font.getlength(tok) + space
            idx += 1
    return img


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--words", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--duration", type=float, required=True)
    ap.add_argument("--fps", type=int, default=24)
    ap.add_argument("--font", default="Noto Sans Devanagari")
    ap.add_argument("--size", type=int, default=84)
    ap.add_argument("--accent", default="#FFD93D")
    ap.add_argument("--color", default="#FFFFFF")
    ap.add_argument("--stroke", type=int, default=4)
    ap.add_argument("--stroke-color", default="#000000")
    ap.add_argument("--max-words", type=int, default=3)
    ap.add_argument("--position", default="bottom")
    args = ap.parse_args()

    payload = json.load(open(args.words, encoding="utf-8"))
    words = [w for w in payload.get("words", []) if w.get("w", "").strip()]
    if not words:
        print("no words", file=sys.stderr)
        sys.exit(2)

    font_path = find_font(args.font, bold=True)
    try:
        font = ImageFont.truetype(font_path, args.size)
    except Exception:
        font = ImageFont.truetype(find_font("DejaVu Sans", True), args.size)

    accent, color = hex_rgb(args.accent), hex_rgb(args.color)
    stroke_color = hex_rgb(args.stroke_color)

    chunks = chunk_words(words, args.max_words)
    tmp = args.out + ".parts"
    os.makedirs(tmp, exist_ok=True)
    timeline = []  # (seconds, image path)

    for ci, chunk in enumerate(chunks):
        start = max(0.0, chunk[0]["start"] - 0.04)
        nxt = chunks[ci + 1][0]["start"] if ci + 1 < len(chunks) else None
        end = nxt - 0.02 if nxt else chunk[-1]["end"] + 0.45
        end = min(end, args.duration + 0.3)
        for wi in range(len(chunk)):
            w_start = start if wi == 0 else max(start, chunk[wi]["start"] - 0.03)
            w_end = end if wi == len(chunk) - 1 else min(end, chunk[wi + 1]["start"] - 0.03)
            if w_end <= w_start:
                continue
            img = render_chunk([c["w"] for c in chunk], wi, font, accent, color, args.stroke, stroke_color)
            path = os.path.join(tmp, f"c{ci:03d}_{wi}.png")
            img.save(path)
            timeline.append((w_start, path))
            # blank frame closes the chunk
            if wi == len(chunk) - 1:
                timeline.append((end, None))

    # Frame-exact assembly. The concat demuxer ignores per-file durations for
    # still images on this FFmpeg build (it drifts ~5% slow), so the track is
    # written as a numbered frame sequence at exactly `fps` and encoded from
    # that. Long videos stay frame-locked to the voice.
    entries = []
    for t, path in timeline:
        if entries and entries[-1][1] == path:
            continue
        entries.append((t, path))
    blank = Image.new("RGBA", (W, 40), (0, 0, 0, 0))
    blank_path = os.path.join(tmp, "_blank.png")
    blank.save(blank_path)

    total_frames = int(round(args.duration * args.fps))
    pos_y = int(H * (0.70 if args.position == "bottom" else 0.46))
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    # which chunk image is visible on each frame
    visible = [blank_path] * total_frames
    for i, (t, path) in enumerate(entries):
        start_f = max(0, int(round(t * args.fps)))
        stop_f = min(total_frames, int(round((entries[i + 1][0] if i + 1 < len(entries) else args.duration) * args.fps)))
        for f in range(start_f, stop_f):
            visible[f] = path or blank_path

    cache = {}
    for f in range(total_frames):
        src = visible[f]
        base = cache.get(src)
        if base is None:
            base = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            if src != blank_path:
                img = Image.open(src).convert("RGBA")
                base.paste(img, (0, pos_y), img)
            cache[src] = base
        base.save(os.path.join(tmp, f"f{f:05d}.png"), compress_level=1)

    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(args.fps),
         "-i", os.path.join(tmp, "f%05d.png"),
         "-c:v", "qtrle", "-pix_fmt", "argb", args.out],
        check=True,
    )
    shutil.rmtree(tmp, ignore_errors=True)
    print(f"caption track: {args.out}")


if __name__ == "__main__":
    main()
