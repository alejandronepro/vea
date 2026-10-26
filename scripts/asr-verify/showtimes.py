"""
Slide times from where each line is really sung, start and end.

A slide comes up as soon as the line before it has finished, so the
congregation is never reading ahead while still singing the previous line,
and never waiting on a finished line. Two limits: it is always up at least
MIN_LEAD before its own line starts, and never more than MAX_LEAD before.

Line starts come from scripts/alignment (already corrected against
recognition); line ends from what recognition heard, falling back to the
alignment, whose ends often run on through the gap after a line.

  .venv-align/bin/python -I scripts/asr-verify/showtimes.py [--write] [numbers...]
"""
import json, os, sys, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compare import H, ROOT, norm, sim
from fix import merged_evidence, FILLED

MIN_LEAD = 1.5   # s: always on screen this long before its line is sung
MAX_LEAD = 8.0   # s: never earlier than this, even after a long interlude
SETTLE = 0.3     # s: come up this much before the previous line's last sound ends

overrides = set(json.load(open(f'{ROOT}/scripts/timing-overrides.json')))


def plan(n):
    lines = json.load(open(f'{ROOT}/scripts/alignment/{n:03d}.json'))['lines']
    T = H[n]['timing']
    if str(n) in overrides or len(lines) != len(T) or len(lines) < 2:
        return None
    ev = merged_evidence(n) or [(None, None, 0)] * len(lines)
    S = [l['start'] for l in lines]
    E = []
    trusted = []
    for i, l in enumerate(lines):
        e = ev[i][1]
        nxt = S[i + 1] if i + 1 < len(S) else None
        t = norm(l['text'])
        repeated = any(sim(t, norm(lines[j]['text'])) >= 0.6 for j in range(max(0, i - 3), min(len(lines), i + 4)) if j != i)
        ok = e is not None and i not in FILLED.get(n, ()) and not repeated and e > S[i] + 0.5 and (nxt is None or e <= nxt + 0.2)
        E.append(e if ok else l['end'])
        trusted.append(not repeated and i not in FILLED.get(n, ()))
    # the earlier of the two estimates of where a line starts: recognised
    # starts run ~0.25 s early, aligned ones are sometimes a second late
    S = [min(s, ev[i][0] + 0.25) if trusted[i] and ev[i][0] is not None and s - 3 < ev[i][0] else s
         for i, s in enumerate(S)]
    out = [None] * len(lines)
    out[0] = max(0.0, S[0] - 5.0)  # the first line: the title has had the intro
    for i in range(1, len(lines)):
        prev_end = E[i - 1] if E[i - 1] is not None else S[i]
        prev_end = min(prev_end, S[i])                 # a line cannot end after the next begins
        show = max(prev_end - SETTLE, S[i] - MAX_LEAD)
        show = min(show, S[i] - MIN_LEAD)
        out[i] = max(show, out[i - 1] + 0.8)           # never two changes in under 0.8 s
    return [round(x * 1000) for x in out]


if __name__ == '__main__':
    write = '--write' in sys.argv
    nums = [int(x) for x in sys.argv[1:] if x.isdigit()] or range(1, 614)
    data = json.load(open(f'{ROOT}/src/renderer/domain/hymnal-data.json'))
    by = {h['number']: h for h in data}
    moved = []
    for n in nums:
        new = plan(n)
        if not new:
            continue
        old = by[n]['timing']
        moved += [(new[i] - old[i]) / 1000 for i in range(len(new))]
        if write:
            by[n]['timing'] = new
    print('slides', len(moved), 'median change', statistics.median(moved) if moved else 0,
          'later >1s', sum(d > 1 for d in moved), 'earlier >1s', sum(d < -1 for d in moved))
    if write:
        json.dump(data, open(f'{ROOT}/src/renderer/domain/hymnal-data.json', 'w'), ensure_ascii=False, indent=2)
        open(f'{ROOT}/src/renderer/domain/hymnal-data.json', 'a').write('\n')
