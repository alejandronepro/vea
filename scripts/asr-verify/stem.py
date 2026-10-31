"""
Make a rough vocal track: the sung recording minus the instrumental one.

The two recordings share the same accompaniment, so subtracting the
instrumental's magnitude spectrum (per bin, gain-matched) from the sung one
leaves mostly voices. Speech recognition hears far more on this than on the
full mix, where it often gives up and hallucinates subtitles credits instead.

  python stem.py NNN out.wav
"""
import subprocess, sys, wave
import numpy as np

AUDIO = __import__('os').path.join(__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))), 'assets', 'hymnal-audio')
SR, N, HOP = 16000, 1024, 256


def load(p):
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def stft(x):
    w = np.hanning(N).astype(np.float32)
    n = 1 + (len(x) - N) // HOP
    idx = np.arange(N)[None, :] + HOP * np.arange(n)[:, None]
    return np.fft.rfft(x[idx] * w, axis=1)


def istft(X, length):
    w = np.hanning(N).astype(np.float32)
    frames = np.fft.irfft(X, n=N, axis=1) * w
    out = np.zeros(length + N, dtype=np.float32); norm = np.zeros_like(out)
    for i, f in enumerate(frames):
        out[i * HOP:i * HOP + N] += f; norm[i * HOP:i * HOP + N] += w * w
    return out[:length] / np.maximum(norm[:length], 1e-6)


def stem(n, lag_s=0.0):
    s = load(f'{AUDIO}/cantado/{n:03d}.mp3'); i = load(f'{AUDIO}/instrumental/{n:03d}.mp3')
    shift = int(round(lag_s * SR))
    i = np.roll(i, -shift) if shift else i
    L = min(len(s), len(i)); s, i = s[:L], i[:L]
    S, I = stft(s), stft(i)
    ms, mi = np.abs(S), np.abs(I)
    g = np.clip(np.median((ms + 1e-6) / (mi + 1e-6), axis=0), 0.3, 3)
    # allow a little timing slop: compare against the louder of neighbouring instrumental frames
    mi = np.maximum.reduce([mi, np.roll(mi, 1, 0), np.roll(mi, -1, 0)])
    v = np.maximum(0, ms - 1.3 * g * mi)
    y = istft(v * np.exp(1j * np.angle(S)), L)
    return y / (np.abs(y).max() + 1e-9) * 0.9


if __name__ == '__main__':
    n, out = int(sys.argv[1]), sys.argv[2]
    lag = float(sys.argv[3]) if len(sys.argv) > 3 else 0.0
    y = (stem(n, lag) * 32767).astype(np.int16)
    with wave.open(out, 'wb') as f:
        f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR); f.writeframes(y.tobytes())
