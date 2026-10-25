"""
Repair lines the forced aligner collapsed to (almost) nothing.

When the aligner loses its place it stamps a line with a zero-length span and
the next line with the same instant, so two slides fire together and one of
them flashes past. Recognition usually heard both lines; where it did, and the
times keep the lines in order, those times are used. This is the one place a
line may move later, because a zero-length span is never right.

  .venv-align/bin/python -I scripts/asr-verify/collapse.py   # writes corrections.json
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compare import H, ROOT
from fix import asr_file, line_evidence, merged_evidence

HERE = os.path.dirname(os.path.abspath(__file__))
overrides = json.load(open(f'{ROOT}/scripts/timing-overrides.json'))
out = {}
for n in range(1, 614):
    al = json.load(open(f'{ROOT}/scripts/alignment/{n:03d}.json'))['lines']
    if str(n) in overrides or len(al) != len(H[n]['timing']):
        continue
    S = [l['start'] for l in al]; E = [l['end'] for l in al]
    bad = [i for i in range(len(al)) if S[i] is None or E[i] is None or E[i] - S[i] < 0.6]
    if not bad:
        continue
    fix = sorted({j for i in bad for j in (i, i + 1) if j < len(al) and (j == i or abs(S[j] - S[i]) < 0.6)})
    asr = asr_file(n)
    ev = merged_evidence(n) or [(None, None, 0)] * len(al)
    newS, newE, changed = S[:], E[:], []
    for i in fix:
        a, e, _ = ev[i]
        lo = (newS[i - 1] + 0.5) if i > 0 else 0
        nxt = next((S[j] for j in range(i + 1, len(S)) if j not in fix), None)
        hi = (nxt - 0.5) if nxt is not None else 1e9
        if a is not None and lo <= a <= hi:
            newS[i] = round(a, 2)
            newE[i] = round(e, 2) if e is not None and a < e <= hi + 0.5 else (nxt if nxt is not None else newE[i])
            if i > 0 and newE[i - 1] is not None and newE[i - 1] > newS[i]:
                newE[i - 1] = newS[i]
            changed.append(i)
        elif newE[i] is None or newE[i] - newS[i] < 0.6:
            # nothing heard: at least give the line the time until the next one
            if nxt is not None and nxt - newS[i] >= 0.6:
                newE[i] = nxt; changed.append(i)
    if changed:
        out[str(n)] = dict(n=n, S=S, E=E, newS=newS, newE=newE, changed=changed)
        print(n, [(i, S[i], newS[i], E[i], newE[i]) for i in changed])
json.dump(out, open(os.path.join(HERE, 'corrections.json'), 'w'))
