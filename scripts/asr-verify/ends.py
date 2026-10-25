"""
Keep a slide up until its line is sung. Where the aligner ended a line well
before recognition heard its last words, the next slide came up while the
congregation was still singing this one. The end moves to what was heard,
never past the next line's start.

  .venv-align/bin/python -I scripts/asr-verify/ends.py [numbers...]   # writes corrections.json
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compare import H, ROOT, norm, sim
from fix import merged_evidence, FILLED

HERE = os.path.dirname(os.path.abspath(__file__))
overrides = json.load(open(f'{ROOT}/scripts/timing-overrides.json'))
out = {}
for n in ([int(x) for x in sys.argv[1:]] or range(1, 614)):
    if str(n) in overrides:
        continue
    lines = json.load(open(f'{ROOT}/scripts/alignment/{n:03d}.json'))['lines']
    ev = merged_evidence(n)
    if not ev or len(lines) != len(H[n]['timing']):
        continue
    S = [l['start'] for l in lines]; E = [l['end'] for l in lines]
    newE, changed = E[:], []
    for i in range(len(lines) - 1):
        e = ev[i][1]
        if e is None or i in FILLED.get(n, ()) or E[i] is None or S[i + 1] is None:
            continue
        t = norm(lines[i]['text'])
        if any(sim(t, norm(lines[j]['text'])) >= 0.6 for j in range(max(0, i - 3), min(len(lines), i + 4)) if j != i):
            continue  # a repeated phrase: the heard ending may belong to the other one
        if e > E[i] + 1.5 and e <= S[i + 1] - 0.3:
            newE[i] = round(e, 2); changed.append(i)
    if changed:
        out[str(n)] = dict(n=n, S=S, E=E, newS=S[:], newE=newE, changed=changed)
json.dump(out, open(os.path.join(HERE, 'corrections.json'), 'w'))
print(len(out), 'hymns', sum(len(v['changed']) for v in out.values()), 'lines')
