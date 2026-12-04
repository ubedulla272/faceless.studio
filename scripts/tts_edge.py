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
import re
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
    sentences = []
    comm = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
    with open(out_mp3, "wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 1e7
                dur = chunk["duration"] / 1e7
                words.append({"w": chunk["text"], "start": round(start, 3), "end": round(start + dur, 3)})
            elif chunk["type"] == "SentenceBoundary":
                start = chunk["offset"] / 1e7
                dur = chunk["duration"] / 1e7
                sentences.append({"text": chunk["text"], "start": start, "end": start + dur})

    # Hindi (and several other voices) only emit sentence boundaries. Spread the
    # sentence's words across its measured span by character weight: still real
    # timing, just interpolated at word level.
    if not words and sentences:
        words = spread_words(sentences)

    with open(out_json, "w", encoding="utf-8") as f:
        json.dump({"words": words, "voice": voice, "engine": "edge-tts",
                   "granularity": "word" if words else "none"}, f)
    return 0


def spread_words(sentences):
    out = []
    for s in sentences:
        tokens = [t for t in re.split(r"\s+", s["text"].strip()) if t]
        if not tokens:
            continue
        weights = [max(2, len(re.sub(r"[^\w\u0900-\u097F]", "", t))) for t in tokens]
        span = max(0.05, s["end"] - s["start"])
        total = sum(weights) or len(tokens)
        cursor = s["start"]
        for tok, w in zip(tokens, weights):
            dur = span * w / total
            out.append({"w": tok, "start": round(cursor, 3), "end": round(cursor + dur, 3)})
            cursor += dur
    return out


if __name__ == "__main__":
    try:
        sys.exit(asyncio.run(main()))
    except Exception as exc:  # network / service failure
        print(f"edge-tts failed: {exc}", file=sys.stderr)
        sys.exit(2)
