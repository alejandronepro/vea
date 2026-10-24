"""
Find lines that start on a long held or melismatic note ("Glo-o-o-ria").

Speech recognition stamps a word where it becomes recognisable, which for a
melisma is near its end, so the slide arrives after the congregation has
started the line. The tell: no recognised words between the previous line's
last word and this line, yet the vocal curve says people are singing the whole
way through. Such a line really starts right after the previous one ends.

  .venv-align/bin/python -I scripts/asr-verify/held.py [numbers...]   # merges into corrections.json
"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compare import H, ROOT
from fix import asr_file, line_evidence

HERE = os.path.dirname(os.path.abspath(__file__))
GAP = 2.5  # seconds of wordless audio before a line worth looking at


def curve(n):
    z = np.load(os.path.join(HERE, 'vcache', f'{n:03d}.npz'))
    return z['r'], float(z['corr'])


def held(n):
    asr = asr_file(n)
    al = json.load(open(f'{ROOT}/scripts/alignment/{n:03d}.json'))['lines']
    if not asr or len(al) != len(H[n]['timing']):
        return []
    r, corr = curve(n)
    if corr < 0.3:
        return []
    fr = lambda t: int(t * 50)
    quiet = float(np.percentile(r, 10))
    sung = [r[fr(l['start']):fr(l['end'])] for l in al if l['start'] is not None and l['end'] and l['end'] > l['start']]
    level = float(np.median(np.concatenate(sung))) if sung else 0
    if level < 0.15 or level < 5 * quiet + 0.05:
        return []
    ev = line_evidence(n, asr)
    out = []
    for i in range(1, len(al)):
        start = al[i]['start']
        prev_end = ev[i - 1][1]
        if start is None or prev_end is None or start - prev_end < GAP:
            continue
        seg = r[fr(prev_end + 0.3):fr(start - 0.3)]
        if not len(seg):
            continue
        singing = (seg > 0.5 * level).mean()
        if seg.mean() >= max(0.15, 0.6 * level) and singing >= 0.7:
            out.append((i, start, round(prev_end + 0.2, 2), round(float(seg.mean() / level), 2)))
    return out


if __name__ == '__main__':
    nums = [int(x) for x in sys.argv[1:]] or range(1, 614)
    found = {}
    for n in nums:
        try:
            h = held(n)
        except FileNotFoundError:
            continue
        if h:
            found[n] = h
            print(n, [(i, s, ns) for i, s, ns, _ in h])
    print(len(found), 'hymns', sum(len(v) for v in found.values()), 'lines')
    json.dump({str(k): v for k, v in found.items()}, open(os.path.join(HERE, 'held.json'), 'w'))
