"""Turn raw takes into the game's audio, and write the tables the Blood side reads.

usage: master.py voices RAW_DIR PICKS.json   -> docs/play/audio/v_*.mp3, src/lines.blood
       master.py sfx RAW_DIR                 -> docs/play/audio/*.mp3, src/sounds.blood
"""
import sys, os, json, re, subprocess, tempfile
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly
sys.path.insert(0, os.path.dirname(__file__))
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
OUT = f"{ROOT}/docs/play/audio"; os.makedirs(OUT, exist_ok=True)
SR = 44100
rng = np.random.default_rng(1991)

def bp(x, lo, hi, n=4):
    if lo: x = sosfilt(butter(n, lo, "high", fs=SR, output="sos"), x)
    if hi: x = sosfilt(butter(n, hi, "low", fs=SR, output="sos"), x)
    return x
def db(d): return 10 ** (d / 20)
def pad(x, a=0., b=0.): return np.concatenate([np.zeros(int(a * SR)), x, np.zeros(int(b * SR))])
def add(a, b):
    n = max(len(a), len(b)); o = np.zeros(n); o[:len(a)] += a; o[:len(b)] += b; return o
def level(x, target=-19., peak=-1.):
    w = x[np.abs(x) > 1e-3]
    r = np.sqrt((w ** 2).mean()) if len(w) else 1
    x = np.tanh(x * db(target) / r * 1.1) / 1.1
    return x * min(1, db(peak) / max(1e-6, np.abs(x).max()))
def room(x, secs, wet, lo=200, hi=3500, pre=.012):
    n = int(secs * SR); t = np.arange(n) / SR
    ir = bp(rng.standard_normal(n) * np.exp(-6.9 * t / secs), lo, hi, 2); ir /= np.sqrt((ir ** 2).sum())
    w = fftconvolve(pad(x, pre), ir)
    return add(x * (1 - wet * .5), w * wet * 1.6)
def pitch(x, semis):
    """Lower or raise a voice without changing its speed (ffmpeg)."""
    r = 2 ** (semis / 12)
    with tempfile.TemporaryDirectory() as d:
        sf.write(f"{d}/a.wav", x, SR)
        subprocess.run(["ffmpeg", "-v", "error", "-i", f"{d}/a.wav", "-af", f"asetrate={int(SR*r)},aresample={SR},atempo={1/r}", f"{d}/b.wav"], check=True)
        return sf.read(f"{d}/b.wav")[0]
def warp(x, rate):
    """Play back at a speed that changes over time: tape wow, a voice running down."""
    pos = np.cumsum(rate); pos = pos[pos < len(x) - 1]
    return np.interp(pos, np.arange(len(x)), x)
def swell(x, secs=.55):
    """The first syllable's echo, arriving before it is said."""
    head = x[: int(.35 * SR)][::-1]
    tail = room(head, 1.2, 1.0)[: int(secs * SR)][::-1]
    return tail * np.linspace(0, 1, len(tail)) ** 2 * .5

def fx(x, kind):
    x = bp(x, 70, None)
    if kind == "dry": return level(room(x, .35, .10, 250, 5000), -20)
    if kind == "whisper": return level(bp(x, 180, 9000), -25)
    if kind == "phone":
        y = np.tanh(bp(x / np.abs(x).max(), 380, 3000) * 3.2) * .5
        y = pad(y, .25, .35); n = len(y); t = np.arange(n) / SR
        crackle = (rng.random(n) > .9996) * rng.standard_normal(n) * .5
        return level(y + bp(rng.standard_normal(n), 400, 3200) * .012 + np.sin(TAU * 60 * t) * .01 + bp(crackle, 500, 3000) * .5, -20)
    if kind == "tape":
        y = pad(x, .3, .5); n = len(y); t = np.arange(n) / SR
        y = warp(y, 1 + .004 * np.sin(TAU * .7 * t) + .0025 * np.sin(TAU * 6.3 * t) - .03 * (np.sin(TAU * .11 * t) > .985))
        y = np.tanh(bp(y / np.abs(y).max(), 170, 4600) * 2.2) * .5
        return level(y + bp(rng.standard_normal(len(y)), 900, 7000) * .014, -20)
    if kind == "letter": return level(room(bp(x, 120, 7000), 1.6, .35), -21)
    if kind == "far": return level(room(bp(x, 250, 2600), 2.6, .75), -20)
    if kind == "door": return level(room(bp(x, 120, 1100), .8, .3), -20)
    if kind == "pipes":
        y = bp(x, 300, 2300)
        for d, g in ((.0091, .62), (.0137, .5), (.0231, .42)):
            k = int(d * SR); o = y.copy()
            for i in range(1, 7): o[i * k:] += y[:-i * k] * g ** i
            y = o / 2
        return level(room(y, 3.4, .85, 200, 2200), -22)
    low = pitch(x, -7) if kind == "near" else pitch(x, -12)
    if kind == "near":
        y = add(bp(x, 90, 9000), low * .8); y = add(y, pad(bp(x, 2500, 9000) * .5, .013))
        s = swell(y); return level(np.concatenate([s, y]) if len(s) else y, -17)
    if kind == "borrowed":
        # somebody else's voice, worn slightly wrong: a shadow an octave down, and it runs down at the end
        y = add(x, low * .38); y = add(y, pad(pitch(x, .35) * .35, .021))
        n = len(y); r = np.ones(n); k = int(.42 * SR); r[-k:] = np.linspace(1, .62, k)
        y = warp(np.concatenate([y, y[-1:]]), r); s = swell(y)
        return level(np.concatenate([s, room(y, 1.1, .28)]), -18)
    raise SystemExit(kind)
TAU = 2 * np.pi

def mp3(x, name, rate="96k"):
    with tempfile.NamedTemporaryFile(suffix=".wav") as f:
        sf.write(f.name, x, SR, subtype="PCM_16")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f.name, "-b:a", rate, f"{OUT}/{name}.mp3"], check=True)

def fnum(v): return f"{v:.2f}"

def voices(raw, picks):
    from script import LINES
    picks = json.load(open(picks)); rows, cues, names = [], [], []
    for n, (id, (voice, kind, who, text)) in enumerate(LINES.items()):
        a, sr = sf.read(f"{raw}/{id}_{picks[id]}.wav")
        a = resample_poly(a, SR // 300, sr // 300)
        lead = {"phone": .25, "tape": .3, "near": .5, "borrowed": .5}.get(kind, 0)
        said = len(a) / SR
        y = fx(a, kind); mp3(y, f"v_{id}", "80k"); names.append(id)
        # one subtitle per sentence or two, timed by length
        bits = [b for b in re.split(r"(?<=[.!?])\s+(?:\.\.\.\s*)?", text.replace(" ... ", " ")) if b.strip(". ")]
        groups = []
        for b in bits:
            if groups and len(groups[-1]) + len(b) < 62 and voice != "boy": groups[-1] += " " + b
            else: groups.append(b)
        tot = sum(len(g) + 6 for g in groups); at = lead
        first = len(cues)
        for g in groups:
            cues.append((at, g)); at += said * (len(g) + 6) / tot
        rows.append((who, len(y) / SR, first, len(groups)))
    with open(f"{ROOT}/src/lines.blood", "w") as f:
        f.write("// Generated by tools/audio/master.py from tools/audio/script.py. Don't edit.\nnamespace hh;\n\n")
        f.write("@derive(Copy)\npub struct Line { secs: f32, first: u64, cues: u64 }\n")
        for i, id in enumerate(names): f.write(f"pub const V_{id.upper()}: u32 = {i}\n")
        f.write(f"pub const LINES: [Line; {len(rows)}] = [\n" + "".join(f"    Line {{ secs: {fnum(s)}, first: {a}, cues: {c} }}\n" for _, s, a, c in rows) + "]\n")
        f.write(f"pub const CUES: [f32; {len(cues)}] = [\n" + "".join(f"    {fnum(t)}\n" for t, _ in cues) + "]\n")
        f.write("pub fn line_who(id: u32) -> str {\n    match id {\n" + "".join(f"        {i} => {json.dumps(w)}\n" for i, (w, *_ ) in enumerate(rows) if w) + "        _ => \"\"\n    }\n}\n")
        f.write("pub fn cue_text(id: u64) -> str {\n    match id {\n" + "".join(f"        {i} => {json.dumps(t)}\n" for i, (_, t) in enumerate(cues)) + "        _ => \"\"\n    }\n}\n")
    json.dump([f"v_{n}" for n in names], open(f"{OUT}/voices.json", "w"))
    print(len(names), "lines,", len(cues), "cues,", f"{sum(r[1] for r in rows):.0f}s of speech")

if __name__ == "__main__":
    if sys.argv[1] == "voices": voices(*sys.argv[2:4])
    else:
        from sfx_master import sfx
        sfx(sys.argv[2])
