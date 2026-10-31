"""
Re-time a hymn from speech recognition alone, for hymns where the forced
aligner lost its place for most of the song (dozens of lines stamped at one
instant). Recognised line starts are kept where they stay in order; lines in
between are spread by word count; a first line nobody recognised starts where
the voices first come in.

  .venv-align/bin/python -I scripts/asr-verify/from_asr.py 169 441 450
then: node scripts/asr-verify/rebuild.mjs 169 441 450
"""
import json, os, sys, shutil
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compare import H, ROOT
from fix import asr_file, line_evidence

HERE = os.path.dirname(os.path.abspath(__file__))

for n in map(int, sys.argv[1:]):
    path = f'{ROOT}/scripts/alignment/{n:03d}.json'
    bak = f'{ROOT}/scripts/alignment-pre-asr/{n:03d}.json'
    if not os.path.exists(bak):
        shutil.copy(path, bak)
    al = json.load(open(path))
    lines = al['lines']
    ev = line_evidence(n, asr_file(n))
    words = [max(1, len(l['text'].split())) for l in lines]
    S = [e[0] for e in ev]
    # keep only starts that move forward
    last = -1
    for i, s in enumerate(S):
        if s is not None and s > last + 0.5:
            last = s
        else:
            S[i] = None
    if S[0] is None:
        r = np.load(os.path.join(HERE, 'vcache', f'{n:03d}.npz'))['r']
        sm = np.convolve(r, np.ones(50) / 50, mode='same')
        level = float(np.median(r[r > np.percentile(r, 50)]))
        k = next((i for i in range(250, len(sm)) if sm[i] > 0.5 * level), None)
        first_known = next(s for s in S if s is not None)
        S[0] = min(k / 50, first_known - 1) if k is not None else first_known - 3 * words[0] * 0.6
    known = [i for i, s in enumerate(S) if s is not None]
    rate = np.median([(S[b] - S[a]) / sum(words[a:b]) for a, b in zip(known, known[1:])])
    for a, b in zip(known, known[1:] + [None]):
        stop = b if b is not None else len(S)
        for i in range(a + 1, stop):
            if b is None:
                S[i] = S[i - 1] + words[i - 1] * rate
            else:
                S[i] = S[a] + (S[b] - S[a]) * sum(words[a:i]) / sum(words[a:b])
    E = []
    for i in range(len(S)):
        nxt = S[i + 1] if i + 1 < len(S) else None
        e = ev[i][1]
        E.append(e if e is not None and e > S[i] and (nxt is None or e <= nxt + 0.3) else (nxt if nxt is not None else S[i] + words[i] * rate))
    for l, s, e in zip(lines, S, E):
        l['start'], l['end'] = round(s, 2), round(min(e, S[lines.index(l) + 1]) if lines.index(l) + 1 < len(S) else e, 2)
    al['model'] = 'asr-words'
    json.dump(al, open(path, 'w'), ensure_ascii=False, indent=2)
    print(n, [round(s, 1) for s in S])
