"""
Transcribe a hymn from its vocal stem (stem.py), with the hymn's own words as
the prompt. On the full mix, recognition gave up on ~160 hymns and filled the
gaps with a hallucinated subtitles credit; on the stem, prompted with what is
actually sung, it hears nearly every line. Word timings still come from the
audio, so they stay an independent check on the alignment.

  .venv-align/bin/python -I scripts/asr-verify/transcribe_stem.py K N n1 n2 ...   (worker K of N)
writes scripts/asr-stem/NNN.json
"""
import json, os, sys, tempfile, time, wave
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stem import stem, SR
from compare import H, ROOT

MODEL = os.environ.get('VEA_ASR_MODEL', 'medium')
OUT = f'{ROOT}/scripts/' + ('asr-stem' if MODEL == 'medium' else 'asr-' + MODEL)
os.makedirs(OUT, exist_ok=True)
offsets = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'offsets.json')))
k, K = int(sys.argv[1]), int(sys.argv[2])
nums = [int(x) for x in sys.argv[3:]] or list(range(1, 614))
nums = [n for i, n in enumerate(nums) if i % K == k and not os.path.exists(f'{OUT}/{n:03d}.json')]

from faster_whisper import WhisperModel
model = WhisperModel(MODEL, device='cpu', compute_type='int8', cpu_threads=4)
for n in nums:
    t = time.time()
    h = H[n]
    prompt = (h['title'] + '. ' + ' '.join(h['slideTexts'])).replace('\n', ' ')[:600]
    o = offsets.get(str(n), {})
    y = (stem(n, o['lag'] if o.get('corr', 0) >= 0.3 else 0.0) * 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
        path = f.name
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(y.tobytes())
    try:
        segs, _ = model.transcribe(path, language='es', word_timestamps=True, vad_filter=False,
                                   condition_on_previous_text=False, beam_size=5, initial_prompt=prompt)
        words = [{'word': x.word.strip(), 'start': x.start, 'end': x.end, 'p': round(x.probability, 3)}
                 for s in segs for x in (s.words or [])]
        json.dump({'number': n, 'model': MODEL + '-stem-prompted', 'words': words}, open(f'{OUT}/{n:03d}.json', 'w'), ensure_ascii=False)
        print(n, len(words), round(time.time() - t, 1), flush=True)
    except Exception as e:
        print(n, 'FAIL', e, flush=True)
    finally:
        os.unlink(path)
