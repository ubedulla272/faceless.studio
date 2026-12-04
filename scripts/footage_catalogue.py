#!/usr/bin/env python3
"""
Refresh data/footage-catalogue.json from Mixkit's free library.

Mixkit serves its whole catalogue as JSON-LD on category pages, which means we
can index it with no API key and no account. Run this every month or so; the
app only reads the JSON file at runtime.

    python3 scripts/footage_catalogue.py
"""
import json, re, sys, urllib.request

UA = {"User-Agent": "Mozilla/5.0"}
SLUGS = """city night technology nature business people abstract ocean mountain forest rain sky clouds
sunset sunrise beach desert snow river waterfall animal cat dog bird food coffee kitchen office
money finance shopping travel airplane train car road street building architecture interior
sport running gym music concert dance art fashion portrait worker farmer factory lights neon
island village temple market festival""".split()

PATTERN = re.compile(
    r'\{"@type":"VideoObject","@id":"([^"]*)","name":"(.*?)","description":"(.*?)".*?'
    r'"contentUrl":"(https://assets\.mixkit\.co/videos/\d+/\d+-1080\.mp4)"'
)


def page(slug, p):
    url = f"https://mixkit.co/free-stock-video/{slug}/" + ("" if p == 1 else f"?page={p}")
    try:
        return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20).read().decode("utf-8", "ignore")
    except Exception:
        return ""


def main():
    out = {}
    for slug in SLUGS:
        for p in (1, 2):
            for m in PATTERN.finditer(page(slug, p)):
                url = m.group(4)
                vid = url.split("/")[-2]
                out.setdefault(vid, {"id": vid, "name": m.group(2)[:120], "description": m.group(3)[:220], "url": url, "category": slug})
        print(f"{slug}: {len(out)} total", file=sys.stderr, flush=True)
    json.dump(list(out.values()), open("data/footage-catalogue.json", "w"))
    print(f"wrote {len(out)} clips")


if __name__ == "__main__":
    main()
