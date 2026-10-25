"""Print one hymn line by line: slide time, aligned start/end, recognised start/end.
  .venv-align/bin/python -I scripts/asr-verify/show.py 69"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compare import H, ROOT
from fix import asr_file, line_evidence
for n in map(int, sys.argv[1:]):
    al = json.load(open(f'{ROOT}/scripts/alignment/{n:03d}.json'))['lines']
    asr = asr_file(n); ev = line_evidence(n, asr) if asr else [(None, None, 0)] * len(al)
    f = lambda v: '   -  ' if v is None else f'{v:6.1f}'
    print(f'#{n} {H[n]["title"]}')
    for i, t in enumerate(H[n]['slideTexts']):
        a = al[i] if i < len(al) else {'start': None, 'end': None}
        print(f'{i+1:3} show {H[n]["timing"][i]/1000:6.1f} | align {f(a["start"])}-{f(a["end"])} | asr {f(ev[i][0])}-{f(ev[i][1])} | {t[:45]!r}')
