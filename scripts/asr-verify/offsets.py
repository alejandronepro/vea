"""
How far the instrumental recording sits from the sung one.

Every hymn's timing is measured on the sung track, but the instrumental track
is the default. If the two do not start together, every slide is early or late
by the difference when playing the instrumental.

  .venv-align/bin/python -I scripts/asr-verify/offsets.py   # writes offsets.json
"""
import json, os, subprocess
import numpy as np
from concurrent.futures import ProcessPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
AUDIO = os.path.join(os.path.dirname(os.path.dirname(HERE)), 'assets', 'hymnal-audio')
SR, HOP = 8000, 80  # 10 ms frames


def envelope(path):
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True).stdout
    x = np.frombuffer(raw, dtype=np.float32)
    n = len(x) // HOP
    e = np.log1p(100 * np.sqrt((x[:n * HOP].reshape(n, HOP) ** 2).mean(1)))
    return e, len(x) / SR


def offset(n):
    s, ds = envelope(f'{AUDIO}/cantado/{n:03d}.mp3')
    i, di = envelope(f'{AUDIO}/instrumental/{n:03d}.mp3')
    # onset strength, which both mixes share through the accompaniment
    a = np.maximum(0, np.diff(s)); b = np.maximum(0, np.diff(i))
    L = min(len(a), len(b))
    a = a[:L] - a[:L].mean(); b = b[:L] - b[:L].mean()
    best = (0, -1.0)
    for lag in range(-500, 501, 1):  # +-5 s
        if lag >= 0:
            x, y = a[:L - lag], b[lag:]
        else:
            x, y = a[-lag:], b[:L + lag]
        c = float(np.dot(x, y) / (np.linalg.norm(x) * np.linalg.norm(y) + 1e-9))
        if c > best[1]:
            best = (lag, c)
    # first audible sound in each file
    first = lambda e: float(np.argmax(e > 0.3 * e.max()) * HOP / SR)
    return n, {'lag': best[0] * HOP / SR, 'corr': round(best[1], 3), 'sung': round(ds, 2), 'inst': round(di, 2),
               'firstSung': first(s), 'firstInst': first(i)}


if __name__ == '__main__':
    with ProcessPoolExecutor(6) as pool:
        out = dict((str(n), r) for n, r in pool.map(offset, range(1, 614)))
    json.dump(out, open(os.path.join(HERE, 'offsets.json'), 'w'), indent=1)
    lags = [v['lag'] for v in out.values()]
    print('nonzero >0.15s:', sum(1 for l in lags if abs(l) > 0.15), 'low corr:', sum(1 for v in out.values() if v['corr'] < 0.3))
