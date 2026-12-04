#!/usr/bin/env python3
"""edge-tts bridge: text -> mp3 + real word timings.

Usage:
  tts_edge.py <text-file> <voice> <out.mp3> <out.json> [rate] [pitch]

Writes out.json as {"words":[{"w":"..","start":0.0,"end":0.2}], "voice":".."}
Exit code 2 means edge-tts could not reach the service; the caller then falls
back to Piper or to the script-alignment engine.
"""
import asyncio
import json
import sys

try:
    import edge_tts
except Exception as exc:  # pragma: no cover
    print(f"edge-tts not installed: {exc}", file=sys.stderr)
    sys.exit(3)


async def main() -> int:
    text_file, voice, out_mp3, out_json = sys.argv[1:5]
    rate = sys.argv[5] if len(sys.argv) > 5 else "+6%"
    pitch = sys.argv[6] if len(sys.argv) > 6 else "+0Hz"
    text = open(text_file, encoding="utf-8").read().strip()
    if not text:
        print("empty text", file=sys.stderr)
        return 4

    words = []
    comm = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
    with open(out_mp3, "wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 1e7
                dur = chunk["duration"] / 1e7
                words.append({"w": chunk["text"], "start": round(start, 3), "end": round(start + dur, 3)})

    with open(out_json, "w", encoding="utf-8") as f:
        json.dump({"words": words, "voice": voice, "engine": "edge-tts"}, f)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(asyncio.run(main()))
    except Exception as exc:  # network / service failure
        print(f"edge-tts failed: {exc}", file=sys.stderr)
        sys.exit(2)
