# Alignment-quality audit (report only)

Goal: find hymns whose **forced alignment** (and therefore auto-timing) is likely wrong, so
they can be spot-checked / re-done instead of trusting all 613 blindly.

Method: `scripts/alignment-audit.mjs` scans each `scripts/alignment/<NNN>.json` for **line
starts crammed onto one instant** — the signature of the aligner failing to place lyrics over
a section (it dumps them at a single timestamp, so those slides all fire together then jump).
We do NOT use ffprobe duration (it underreports these VBR mp3s ~15-20s, which caused false
"over-run"/"low-coverage" flags in a first pass).

## Root cause
The collapses cluster **around long instrumental interludes**: when the music plays with no
vocals, the forced aligner can't anchor the lyric lines and bunches them at the pause, with the
real (post-interlude) singing left un-timed. Example #425: 6 lines pinned at 68.2s, then the
next line at 107s — i.e. those 6 lines were actually sung ~107s but got crammed at 68s.

## Results — 56 of 613 flagged, by severity
**SEVERE (≥5 lines collapsed) — 21:** #50, #72, #103, #169, #181, #186, #216, #284, #347,
#358, #368, #425, #441, #444, #448, #480, #481, #498, #566, #600, #613.
(#613 has no `.txt` source — expected to be junk.)

**MODERATE (4 collapsed) — 16:** #83, #261, #273, #296, #302, #323, #335, #360, #394, #426,
#446, #467, #497, #508, #523, #593.

**MINOR (3 lines / high crammed-fraction) — 19:** #53, #58, #88, #92, #161, #252, #292, #294,
#298, #319, #348, #380, #384, #399, #462, #469, #543, #565. (Borderline; may be fine.)

Full data + per-hymn flags: `scripts/alignment-audit.json`.

## Implication
For the SEVERE/MODERATE hymns, some slides mid-song fire at the wrong time (all at once around
an interlude, then a jump). The other ~557 hymns aligned cleanly.

## Possible fixes (separate step — not done)
1. **Re-align the flagged hymns** with different settings (larger whisper model, or VAD to skip
   instrumental, or a phoneme aligner like MFA). May reduce but not eliminate interlude cram.
2. **Heuristic repair**: detect a crammed run + the following jump, and re-time the crammed
   lines to start near the jump (where singing resumes), spreading them across that phrase.
3. **Fallback timing** for un-fixable ones: even-spacing or keep pre-audio timing (from
   `scripts/backup/hymnal-data.pre-audio.json`) so at least nothing collapses.
4. **Hand-fix** the worst few.
