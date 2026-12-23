"""Invent the cast. Nobody in Hell House is a real person: each reference voice is described in
words to Qwen3-TTS VoiceDesign, and that invented recording is what NeuTTS Mini 1 then clones.

usage: design_voices.py OUT_DIR
"""
import sys, os
import numpy as np, soundfile as sf
from mlx_audio.tts.utils import load_model

CAST = {
 "ellis": ("A man in his early forties with a low, tired, hushed voice. American. He speaks slowly and quietly, almost to himself, afraid of being overheard.",
           "I have not been back here since I was a boy, and I do not know why the lights are on."),
 "nora":  ("A seven year old girl with a small, thin, high, breathy voice. She whispers slowly, playful but wrong, as if she is hiding and telling a secret.",
           "I found the best hiding place in the whole house, and nobody is ever going to find me."),
 "boy":   ("A nine year old boy with a clear, small, sad voice. He speaks flat and slow in an empty room, very lonely.",
           "I have been counting for a very long time now, and I do not think that anybody is coming."),
 "nora_adult": ("A woman of about forty, exhausted, voice trembling, close to tears, speaking quietly into a telephone late at night.",
           "I do not know who this is, but you have to stop calling my house in the middle of the night."),
 "father": ("An elderly man with a deep, gravelly, cracked voice. Educated, formal, frightened. He dictates slowly into an old tape recorder.",
           "I am recording this so that there will be some account of what has happened in my house."),
 "mother": ("A woman in her fifties with a soft, dreamy, sing-song voice, unnervingly calm and tender, as if soothing a baby.",
           "Hush now, my darling, there is nothing in the cellar that does not already love you."),
 "hush":  ("An ancient, inhuman, rasping whisper. Very deep, very slow, dry throat, breathy and menacing, with long cruel vowels.",
           "I have been listening to you through the walls, and I know every word that you have said."),
}

out = sys.argv[1]; os.makedirs(out, exist_ok=True)
m = load_model("mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-bf16")
for name, (look, text) in CAST.items():
    for take in range(3):
        import mlx.core as mx
        mx.random.seed(7 + take)
        r = list(m.generate_voice_design(text=text, instruct=look, language="English"))
        a = np.concatenate([np.array(x.audio) for x in r])
        sf.write(f"{out}/{name}_{take}.wav", a, r[0].sample_rate)
        open(f"{out}/{name}.txt", "w").write(text)
        print(name, take, f"{len(a)/r[0].sample_rate:.1f}s", flush=True)
