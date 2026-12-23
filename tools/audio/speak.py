"""Clone each invented voice with NeuTTS Mini 1 and speak every line three ways.

usage: speak.py REF_DIR OUT_DIR [line ...]
"""
import os, sys
os.environ["NEUTTS_TELEMETRY"] = "0"
import numpy as np, soundfile as sf
from neutts import NeuTTSMini
sys.path.insert(0, os.path.dirname(__file__))
from script import LINES

# which of design_voices.py's takes to clone
PICK = {"ellis": 0, "nora": 0, "boy": 0, "nora_adult": 0, "father": 0, "mother": 0, "hush": 0}
PICK.update({k: int(v) for k, v in (p.split("=") for p in os.environ.get("PICK", "").split(",") if p)})
ref, out = sys.argv[1:3]
only = set(sys.argv[3:])
# the child's voice says "Ellis" as "Alice" unless it is spelled out for her
SAY = {"p_nora": "Ell iss? ... I'm still hiding. ... You stopped counting.", "n_up": "Ell iss! ... Up here!"}
os.makedirs(out, exist_ok=True)

def trim(a, sr, th=0.012):
    i = np.where(np.abs(a) > th)[0]
    return a[max(0, i[0] - int(.02 * sr)): i[-1] + int(.12 * sr)] if len(i) else a

for take in range(3):
    tts = NeuTTSMini(seed=int(os.environ.get('SEED', 11)) + take * 5)
    sr = tts.sample_rate
    for v, n in PICK.items():
        tts.add_voice(v, f"{ref}/{v}_{n}.wav", open(f"{ref}/{v}.txt").read())
    for id, (voice, fx, who, text) in LINES.items():
        if only and id not in only: continue
        # "..." is a held breath: speak each phrase on its own and leave real silence between them
        parts, first = [], True
        for phrase in SAY.get(id, text).split(" ... "):
            a = trim(np.asarray(tts.infer(phrase.strip(), speaker=voice), dtype=np.float32), sr)
            if not first: parts.append(np.zeros(int(sr * (0.95 if voice != "boy" else 0.7)), np.float32))
            parts.append(a); first = False
        sf.write(f"{out}/{id}_{take}.wav", np.concatenate(parts), sr)
    print("take", take, "done", flush=True)
