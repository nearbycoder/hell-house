"""Transcribe every take with Whisper and keep, per line, the one closest to the script.

usage: check_voices.py RAW_DIR PICKS.json
"""
import sys, os, re, json, difflib
import numpy as np, soundfile as sf, mlx_whisper
from scipy.signal import resample_poly
sys.path.insert(0, os.path.dirname(__file__))
from script import LINES
raw, dst = sys.argv[1:3]
NUM = dict(zip("0 1 2 3 4 5 6 7 8 9 30 31 32 33 34 35 36 37 38 39 40 98 99 100".split(),
  "zero one two three four five six seven eight nine thirty thirtyone thirtytwo thirtythree thirtyfour thirtyfive thirtysix thirtyseven thirtyeight thirtynine forty ninetyeight ninetynine onehundred".split()))
def norm(s):
    s = s.lower().replace("one hundred", "onehundred").replace("9th", "ninth").replace("colour", "color").replace("mum", "mom")
    s = re.sub(r"(thirty|ninety)[- ](\w+)", r"\1\2", s); s = re.sub(r"[^a-z0-9 ]", " ", s)
    return [NUM.get(w, w) for w in s.split()]
def f0(a, sr):
    v = []
    for i in range(0, len(a) - 2048, 1024):
        w = a[i:i+2048] * np.hanning(2048)
        if np.sqrt((w**2).mean()) < .01: continue
        r = np.correlate(w, w, "full")[2047:]; lo, hi = sr // 500, sr // 60
        k = lo + r[lo:hi].argmax()
        if r[k] > .4 * r[0]: v.append(sr / k)
    return float(np.median(v)) if v else 0
picks, bad = {}, []
for id, (voice, fx, who, text) in LINES.items():
    best = None
    for t in range(3):
        a, sr = sf.read(f"{raw}/{id}_{t}.wav", dtype="float32")
        said = mlx_whisper.transcribe(resample_poly(a, 2, 3).astype(np.float32), path_or_hf_repo="mlx-community/whisper-large-v3-turbo", language="en", condition_on_previous_text=False)["text"]
        s = difflib.SequenceMatcher(None, norm(text), norm(said), autojunk=False).ratio()
        if best is None or s > best[0] + .001: best = (s, t, said.strip(), len(a) / sr, f0(a, sr))
    picks[id] = best[1]
    print(f"{best[0]:.2f} {id:12s} {voice:10s} take{best[1]} {best[3]:5.1f}s f0={best[4]:.0f} | {best[2][:110] if best[0] < .97 else ''}", flush=True)
json.dump(picks, open(dst, "w"), indent=0)
