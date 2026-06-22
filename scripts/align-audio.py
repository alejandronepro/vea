#!/usr/bin/env python3
"""
align-audio.py — forced-align hymn lyrics to the cantado audio (local, no API).

For each hymn number, reads the sung line sequence
  scripts/alignment/sequences/<NNN>.json   (from export-line-sequences.mjs)
forced-aligns those exact lines to
  assets/hymnal-audio/cantado/<NNN>.mp3
using stable-ts (Whisper-based forced alignment), and writes per-line timings to
  scripts/alignment/<NNN>.json
    { number, audioDuration, model, lines: [ { idx, text, start, end } ] }

Usage (run with the venv python):
  .venv-align/bin/python scripts/align-audio.py 45 13 16 8
  .venv-align/bin/python scripts/align-audio.py --all
  .venv-align/bin/python scripts/align-audio.py 45 --model small

Notes:
- Whisper-based, so robust to sung vocals over backing music.
- We feed the KNOWN text (forced alignment), so the words are exactly ours; only
  the timings are inferred.
"""

import sys
import os
import json
import glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEQ_DIR = os.path.join(ROOT, "scripts", "alignment", "sequences")
OUT_DIR = os.path.join(ROOT, "scripts", "alignment")
AUDIO_DIR = os.path.join(ROOT, "assets", "hymnal-audio", "cantado")


def pad3(n):
    return str(n).zfill(3)


def parse_args(argv):
    nums, model = [], "medium"
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--all":
            nums = "all"
        elif a == "--model":
            i += 1
            model = argv[i]
        elif a.isdigit():
            nums.append(int(a)) if isinstance(nums, list) else None
        i += 1
    return nums, model


def line_timings_from_result(result, lines):
    """Map stable-ts word timestamps onto our lines by sequential consumption."""
    # Flatten all aligned words in order.
    words = []
    for seg in result.segments:
        for w in seg.words:
            words.append(w)
    out = []
    wi = 0
    for ln in lines:
        n_words = len([t for t in ln["text"].split() if t])
        if n_words == 0:
            out.append({"idx": ln["idx"], "text": ln["text"], "start": None, "end": None})
            continue
        chunk = words[wi : wi + n_words]
        wi += n_words
        if chunk:
            start = min(w.start for w in chunk if w.start is not None)
            end = max(w.end for w in chunk if w.end is not None)
        else:
            start = end = None
        out.append({"idx": ln["idx"], "text": ln["text"], "start": start, "end": end})
    return out


def main():
    nums, model_name = parse_args(sys.argv[1:])
    if nums == "all":
        files = sorted(glob.glob(os.path.join(SEQ_DIR, "*.json")))
        nums = [int(os.path.splitext(os.path.basename(f))[0]) for f in files]
    if not nums:
        print("No hymn numbers given. Use numbers or --all.")
        sys.exit(1)

    os.makedirs(OUT_DIR, exist_ok=True)

    import stable_whisper  # lazy import (heavy)

    print(f"Loading model '{model_name}' ...", flush=True)
    model = stable_whisper.load_model(model_name)

    ok, failed = [], []
    for n in nums:
        seq_path = os.path.join(SEQ_DIR, f"{pad3(n)}.json")
        audio_path = os.path.join(AUDIO_DIR, f"{pad3(n)}.mp3")
        if not os.path.exists(seq_path) or not os.path.exists(audio_path):
            failed.append((n, "missing seq or audio"))
            continue
        seq = json.load(open(seq_path, encoding="utf-8"))
        lines = seq["lines"]
        text = "\n".join(ln["text"] for ln in lines)
        try:
            result = model.align(audio_path, text, language="es")
            timed = line_timings_from_result(result, lines)
            dur = max((t["end"] for t in timed if t["end"] is not None), default=None)
            out = {
                "number": n,
                "audioDuration": dur,
                "model": model_name,
                "lines": timed,
            }
            json.dump(
                out, open(os.path.join(OUT_DIR, f"{pad3(n)}.json"), "w", encoding="utf-8"),
                ensure_ascii=False, indent=2,
            )
            ok.append(n)
            print(f"  #{n}: aligned {len(timed)} lines, last end {dur}", flush=True)
        except Exception as e:  # noqa
            failed.append((n, str(e)))
            print(f"  #{n}: FAILED {e}", flush=True)

    print(f"\nDone. aligned={len(ok)} failed={len(failed)}")
    if failed:
        for n, why in failed:
            print(f"  fail #{n}: {why}")


if __name__ == "__main__":
    main()
