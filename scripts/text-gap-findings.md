# Hymn text-gap findings (report only — no data changed)

Goal: find hymns whose `.txt` is missing words that appear on the slides (like #45's "Amén"),
or has wrong words.

Method:
- **Reliable for the 115 hand-transcribed hymns**: diff `scripts/extracted/<NNN>.json`
  (image text) vs authoritative `stanzas`/`chorus`.
- **All 613**: local ASR of the cantado audio (`scripts/asr/`), scanned for the
  distinctive **amén/aleluya** class; every hit image-verified against the last slide.
- ASR on sung-over-music is too noisy for general word/typo detection (it hallucinates
  outros like "gracias por ver el vídeo", "información www…", "raúl"), so only the
  keyword class + the 115 image diff are trustworthy.

## 1. Genuine missing word ON A SLIDE (recommended to add)
- **#45 «Después, Señor»** — last slide shows **"Amén."**, absent from the `.txt`.
  (Confirmed by both the hand transcription and the image.)

That is the **only** confirmed case of a word shown on a slide but missing from the text.

## 2. "Amén" sung in the recording but NOT on any slide (no action — not a slide gap)
ASR flagged these, but image-verification shows no Amén slide; they were ASR
mishearings/outro artifacts:
- **#96** — ASR "mi amén" = misheard "mi **amor**" (slide: "…mi vida y mi amor.")
- **#480** — ASR "libre amén" = misheard "**líbrame**" (slide: "De este mundo líbrame;")
- **#489** — no real amén (misrecognition)

## 3. `.txt` typos the image got right (not missing words, but wrong words)
From the reliable 115-image diff:
- **#13** — `.txt` "cual **por** al calor" → should be "cual **flor**"
- **#101** — `.txt` "por tu dolor **si** fin" → should be "**sin** fin"
- **#91** — `.txt` "¿A **quien**" / "**El** es" → accents: "**quién**" / "**Él**"
- **#76** — `.txt` "perece **atardecer**" → slide "al atardecer"

## Limitations
- Only the 115 hand-transcribed hymns are fully verified for arbitrary missing/incorrect
  words. For the other 498, only the **amén/aleluya** class is reliably covered (and it
  came back clean — the 3 hits were false positives). Subtle non-keyword omissions in the
  498 can't be ruled out without reading their images.
- Raw outputs: `scripts/asr/*.json` (transcripts), `scripts/text-gap-report.json`
  (all tiers; Tier A "trailing" is mostly ASR noise — ignore).
