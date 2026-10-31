"""
Slides that leave too early: line i's slide replaces line i-1 while line i-1
is still being sung. Reports how much of the previous line is cut off.

  .venv-align/bin/python -I scripts/asr-verify/cuts.py
"""
import json, os, sys, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from concurrent.futures import ProcessPoolExecutor
from compare import H
from fix import merged_evidence


def cuts(n):
    ev = merged_evidence(n)
    T = H[n]['timing']
    if not ev:
        return n, []
    out = []
    for i in range(1, len(T)):
        prev_end = ev[i - 1][1]
        prev_start = ev[i - 1][0]
        if prev_end is None:
            continue
        cut = prev_end - T[i] / 1000          # seconds of the previous line still to sing
        dur = prev_end - prev_start if prev_start is not None else None
        out.append((i, round(cut, 2), None if dur is None else round(dur, 2)))
    return n, out


if __name__ == '__main__':
    with ProcessPoolExecutor(8) as p:
        res = dict(p.map(cuts, range(1, 614)))
    allc = [c for L in res.values() for _, c, _ in L]
    print('lines', len(allc), 'median cut', statistics.median(allc))
    for lim in (2, 3, 4, 5):
        print(f'cut > {lim}s:', sum(c > lim for c in allc))
    big = sorted(((c, n, i, d) for n, L in res.items() for i, c, d in L if c > 4), reverse=True)
    print(big[:30])
    json.dump({str(n): L for n, L in res.items()}, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cuts.json'), 'w'))
