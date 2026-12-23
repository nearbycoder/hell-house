"""Generate Hell House's raw sound effects with MOSS-SoundEffect v2 (MLX port).

usage: gen_sfx.py MODEL_DIR OUT_DIR [shard/total [name ...]]
Every prompt gets `takes` seeds; master.py picks and cuts the keepers.
"""
import sys, os, time, wave
import numpy as np

# name: (prompt, seconds, takes)
SFX = {
 # beds, looped by master.py
 "bed_rain":      ("Heavy rain and distant wind heard from inside an old empty wooden house, muffled, steady", 30, 1),
 "bed_house":     ("Eerie room tone inside an abandoned mansion at night, low hollow drone, faint wood creaks", 30, 1),
 "bed_cellar":    ("Dark stone cellar ambience, slow water drips echoing, deep low rumble, damp and hollow", 30, 1),
 "bed_whispers":  ("Many overlapping ghostly whispers, unintelligible, breathy, creepy, close to the ear", 20, 1),
 "bed_clock":     ("Old grandfather clock ticking slowly in a quiet room", 20, 1),
 "bed_static":    ("Old television static white noise hiss with crackle", 10, 1),
 "bed_furnace":   ("Old iron furnace rumbling and humming in a basement, metallic groans", 20, 1),
 "bed_drone":     ("Dark horror movie drone, very low dissonant strings and sub bass, dread, slowly swelling", 30, 2),
 "bed_chase":     ("Intense horror chase music, frantic dissonant scraping strings, pounding low drums", 20, 2),
 # the thing in the house
 "hush_breath":   ("Monster breathing slowly and wetly, raspy, close up, throat rattling", 20, 1),
 "hush_bones":    ("Bones cracking and joints popping, wet snapping, something contorting", 10, 2),
 "hush_growl":    ("Low guttural demonic growl, inhuman, slow, resonant", 10, 2),
 "hush_scream":   ("Terrifying distorted female ghost scream, piercing shriek, horror", 5, 3),
 "hush_steps":    ("Slow heavy bare footsteps dragging on a wooden floor inside a quiet house", 20, 1),
 "hush_scratch":  ("Loud fingernails scraping and clawing on a wooden door, close microphone", 8, 2),
 "stinger":       ("Sudden loud horror movie jump scare orchestral hit, violent dissonant strings and brass", 5, 3),
 # voices without words
 "giggle":        ("Creepy little girl giggling softly in an empty echoing hallway", 6, 2),
 "weep":          ("A woman sobbing and crying quietly, sad, close", 12, 2),
 # house
 "thunder":       ("Loud thunder crack followed by a long rolling rumble", 15, 2),
 "door_creak":    ("Creaking door sound effect, long loud squeaky hinge, haunted house", 6, 3),
 "door_slam":     ("Heavy wooden door slamming shut violently, reverberating through a house", 5, 2),
 "door_locked":   ("Rattling a locked door handle, metal knob shaking", 4, 1),
 "door_unlock":   ("Old iron key turning in a rusty lock, heavy click", 4, 1),
 "steps_wood":    ("Person walking slowly in boots on an old wooden floor, clear separate footsteps, close", 20, 1),
 "steps_stone":   ("Person walking slowly in boots on gritty stone floor in a basement, clear separate footsteps", 20, 1),
 "steps_above":   ("Muffled footsteps walking across the ceiling from the floor above, old house", 10, 1),
 "running_above": ("Muffled small child running footsteps on the floor above, thumping", 6, 1),
 "knock":         ("Three slow heavy knocks on a wooden door", 5, 2),
 "wood_groan":    ("Loud creaking wood, old floorboard creaks under weight, squeak, close", 8, 2),
 "wardrobe":      ("Wooden wardrobe door opening with a squeak then closing", 5, 1),
 "glass":         ("Glass picture frame falling and smashing on a wooden floor", 5, 1),
 "metal":         ("Heavy metal pipe scraping along a concrete floor, echoing", 8, 1),
 "piano":         ("Low dissonant piano keys struck suddenly by themselves, haunted, long decay", 8, 1),
 "chair":         ("Chair legs scraping loudly across a wooden floor", 5, 2),
 # props
 "phone_ring":    ("Old rotary telephone bell ringing, repeated rings with pauses", 12, 1),
 "phone_pickup":  ("Picking up an old rotary telephone handset, plastic click, then line hum", 4, 1),
 "tape_on":       ("Cassette tape recorder button pressed, loud mechanical clunk, tape hiss begins", 4, 1),
 "torch_click":   ("Flashlight switch clicking once, small plastic click", 2, 1),
 "drawer":        ("Wooden drawer sliding open", 3, 1),
 "keys":          ("Picking up a small metal key from a wooden table, jingle", 3, 1),
 "paper":         ("Unfolding an old sheet of paper", 4, 1),
 "bulb":          ("Electric light bulb buzzing and flickering then popping out", 5, 1),
 "tap":           ("Old bathroom tap running, water pouring steadily into a porcelain sink and gurgling down the drain", 15, 1),
 "heartbeat":     ("Human heartbeat, deep, loud, close, slow", 12, 1),
}

def main():
    from moss_sfx_mlx.pipeline_mlx import MossSoundEffectPipeline
    model, out = sys.argv[1], sys.argv[2]
    k, n = map(int, (sys.argv[3] if len(sys.argv) > 3 else "0/1").split("/"))
    os.makedirs(out, exist_ok=True)
    pipe = MossSoundEffectPipeline.from_pretrained(model)
    only = sys.argv[4:]  # names, if you want just a few
    jobs = [(name, t) for t in range(3) for name, v in SFX.items() if t < v[2] and (not only or name in only)][k::n]
    for name, t in jobs:
        path = f"{out}/{name}_{t}.wav"
        if os.path.exists(path): continue
        prompt, secs, _ = SFX[name]
        t0 = time.time()
        a = pipe(prompt=prompt, seconds=secs, num_inference_steps=60, cfg_scale=4.0, seed=101 + t * 37)
        x = np.array(a[0]).astype(np.float32)
        x = np.nan_to_num(x)
        pcm = (np.clip(x, -1, 1) * 32767).astype(np.int16)
        with wave.open(path + ".tmp", "wb") as w:
            w.setnchannels(pcm.shape[0]); w.setsampwidth(2); w.setframerate(pipe.sample_rate)
            w.writeframes(pcm.T.tobytes())
        os.rename(path + ".tmp", path)
        print(f"{name}_{t} peak={abs(x).max():.2f} {time.time()-t0:.0f}s", flush=True)

if __name__ == "__main__":
    main()
