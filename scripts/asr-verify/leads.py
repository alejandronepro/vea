"""
For every line recognition placed, how much warning its slide gives: the time
from the slide appearing to the line being sung. Lists the lines that appear
late or with too little warning.

  .venv-align/bin/python -I scripts/asr-verify/leads.py
"""
import json, os, sys, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from concurrent.futures import ProcessPoolExecutor
from compare import H
from fix import asr_file, line_evidence, merged_evidence


def leads(n):
    asr = asr_file(n)
    if not asr:
        return n, []
    ev = merged_evidence(n)
    return n, [(i, round(e[0] - H[n]['timing'][i] / 1000, 2)) for i, e in enumerate(ev) if e[0] is not None]


if __name__ == '__main__':
    with ProcessPoolExecutor(8) as p:
        res = dict(p.map(leads, range(1, 614)))
    allv = [v for L in res.values() for _, v in L]
    print('lines', len(allv), 'median lead', statistics.median(allv))
    for lim in (0, 0.5, 1.0):
        print(f'lead < {lim}s:', sum(v < lim for v in allv))
    late = sorted((v, n, i) for n, L in res.items() for i, v in L if v < 0.5)
    print(late[:40])
    json.dump({str(n): L for n, L in res.items()}, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'leads.json'), 'w'))
