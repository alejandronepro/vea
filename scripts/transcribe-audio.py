#!/usr/bin/env python3
"""
transcribe-audio.py — plain ASR of the cantado audio (local, no API).

Transcribes what is actually SUNG (free recognition, not forced alignment) so we can
diff it against the authoritative .txt and find missing/incorrect words.

  assets/hymnal-audio/cantado/<NNN>.mp3  ->  scripts/asr/<NNN>.json
    { number, model, text, words: [ { word, start, end } ] }

Usage (run with the venv python):
  .venv-align/bin/python scripts/transcribe-audio.py 45 13 76 91 101
  .venv-align/bin/python scripts/transcribe-audio.py --all
  .venv-align/bin/python scripts/transcribe-audio.py --all --model small   # or medium
  (add --force to re-transcribe existing files)
"""

import sys
import os
import json
import glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "scripts", "asr")
AUDIO_DIR = os.path.join(ROOT, "assets", "hymnal-audio", "cantado")


def pad3(n):
    return str(n).zfill(3)


def parse_args(argv):
    nums, model, force, words = [], "medium", False, False
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--all":
            nums = "all"
        elif a == "--force":
            force = True
        elif a == "--words":  # include word timestamps (slower); not needed for gap detection
            words = True
        elif a == "--model":
            i += 1
            model = argv[i]
        elif a.isdigit() and isinstance(nums, list):
            nums.append(int(a))
        i += 1
    return nums, model, force, words


def main():
    nums, model_name, force, want_words = parse_args(sys.argv[1:])
    if nums == "all":
        files = sorted(glob.glob(os.path.join(AUDIO_DIR, "*.mp3")))
        nums = [int(os.path.splitext(os.path.basename(f))[0]) for f in files]
    if not nums:
        print("No hymn numbers. Use numbers or --all.")
        sys.exit(1)

    os.makedirs(OUT_DIR, exist_ok=True)

    from faster_whisper import WhisperModel  # lazy import

    print(f"Loading faster-whisper '{model_name}' (cpu/int8) ...", flush=True)
    model = WhisperModel(model_name, device="cpu", compute_type="int8")

    done, skipped, failed = 0, 0, []
    for n in nums:
        out_path = os.path.join(OUT_DIR, f"{pad3(n)}.json")
        if os.path.exists(out_path) and not force:
            skipped += 1
            continue
        audio_path = os.path.join(AUDIO_DIR, f"{pad3(n)}.mp3")
        if not os.path.exists(audio_path):
            failed.append((n, "no audio"))
            continue
        try:
            # VAD off: it treats sung vocals over music as non-speech and drops them.
            # condition_on_previous_text off: avoids repetition loops on singing.
            segments, info = model.transcribe(
                audio_path, language="es", word_timestamps=want_words, vad_filter=False,
                condition_on_previous_text=False, beam_size=5,
            )
            words, texts = [], []
            for seg in segments:
                texts.append(seg.text.strip())
                for w in (seg.words or []):
                    words.append({"word": w.word.strip(), "start": w.start, "end": w.end})
            out = {
                "number": n,
                "model": model_name,
                "text": " ".join(texts).strip(),
                "words": words,
            }
            json.dump(out, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
            done += 1
            print(f"  #{n}: {len(words)} words", flush=True)
        except Exception as e:  # noqa
            failed.append((n, str(e)))
            print(f"  #{n}: FAILED {e}", flush=True)

    print(f"\nDone. transcribed={done} skipped(existing)={skipped} failed={len(failed)}")
    for n, why in failed:
        print(f"  fail #{n}: {why}")


if __name__ == "__main__":
    main()
