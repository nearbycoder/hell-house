"""Paint Hell House's pictures and surfaces with FLUX.3 klein. All faces are invented.

usage: gen_art.py OUT_DIR [name ...]
"""
import sys, os, time, torch
from diffusers import Flux3DistilledModularPipeline

FLAT = "seamless flat texture photographed straight on, even diffuse lighting, no shadows, no perspective, fills the whole frame, "
OIL = "1890s oil painting portrait, cracked varnish, very dark umber background, head and shoulders, facing the viewer, centred, "
SCENE = "1890s dark oil painting, cracked brown varnish, muted umber and grey, sombre, fills the whole canvas, no frame, "
ART = {
 # surfaces
 "wallpaper": (FLAT + "faded Victorian damask wallpaper, dirty sage green and brown, water stains, peeling, mould spots", 3),
 "wallpaper2": (FLAT + "faded child's nursery wallpaper with tiny pale roses on dirty yellow cream, water stains, mould", 4),
 "floor":     (FLAT + "old dark oak floorboards running vertically, worn varnish, scratches, dust, gaps between the boards", 5),
 "wood":      (FLAT + "dark mahogany wood grain vertical, old scratched varnish", 6),
 "plaster":   (FLAT + "old cracked off-white plaster ceiling, brown damp stains, flaking paint", 7),
 "brick":     (FLAT + "very old damp cellar brick wall, crumbling mortar, white mineral stains, dark", 8),
 "stone":     (FLAT + "wet dark flagstone cellar floor, dirt in the joints", 9),
 "rug":       (FLAT + "worn antique Persian rug, dark red and black, threadbare, stained", 10),
 "cloth":     (FLAT + "plain old grey-white cotton bed sheet fabric, soft gentle wrinkles, very fine even thread weave, muted, faint tea stains, close up textile", 41),
 "tiles":     (FLAT + "old small white square bathroom wall tiles, cracked, yellowed, black mould in the grout", 12),
 # people who never existed
 "p_father":  (OIL + "a severe elderly doctor with a grey beard, wing collar and black coat, tired eyes", 21),
 "p_father_x":(OIL + "a severe elderly doctor with a grey beard, wing collar and black coat, his eyes are empty black hollow sockets, his mouth hangs open far too wide, horror", 21),
 "p_mother":  (OIL + "a gentle middle aged woman in a high collared black lace dress, dark hair pinned up, faint smile", 22),
 "p_mother_x":(OIL + "a middle aged woman in a high collared black lace dress, dark hair pinned up, her eyes are empty black hollow sockets, an impossibly wide thin grin, horror", 22),
 "p_nora":    (OIL + "a solemn seven year old girl in a high collared white dress with a black ribbon in her hair", 23),
 "p_nora_x":  (OIL + "a solemn seven year old girl in a high collared white dress with a black ribbon in her hair, turned away with her back to the viewer, only the back of her head is visible", 23),
 "p_family":  ("1890s oil painting of a family standing in a dark parlour, father with a grey beard, mother in black, a young girl in white, and beside her an empty space where the canvas has been burned black in the shape of a small child, cracked varnish", 24),
 "drawing":   ("a young child's wax crayon drawing on yellowed paper, a stick figure family holding hands in front of a tall black house, a man, a woman and a girl, and a small fourth figure completely scribbled over with furious black crayon", 25),
 "photo":     ("old faded 1990s photograph of an empty dark hallway in an old house, underexposed flash, a small pale blurred figure standing at the far end, dust and scratches", 26),
 # pictures for the rest of the walls
 "p_house":   (SCENE + "a tall narrow black Victorian house alone on a bare hill at dusk, one lit window, dead trees, storm sky", 51),
 "p_sea":     (SCENE + "a black sea at night under a low moon, a small empty rowing boat drifting far from shore", 52),
 "p_birds":   (SCENE + "still life of dead game birds hanging by their feet over a table with a pewter jug and rotting pears", 53),
 "p_hound":   (SCENE + "a gaunt black hound sitting in an empty stone hall, staring at the viewer", 54),
 "p_aunt":    (OIL + "a very old thin widow in a black bonnet and mourning veil pushed back, sunken cheeks, stern", 55),
 "p_uncle":   (OIL + "a pale young man with a thin moustache in a dark military coat, hollow eyes, sad", 56),
 "p_moths":   ("antique framed naturalist specimen plate, twelve pinned pale moths in neat rows on yellowed paper, symmetrical, straight on, foxing stains, fills the frame", 57),
 "p_woods":   (SCENE + "a narrow path into a black leafless forest in fog, a tiny figure in white standing far down the path", 58),
 # more of hers, pinned up
 "d_tall":    ("a young child's wax crayon drawing on yellowed paper, a very tall thin black figure with long arms and a huge open mouth standing beside a small bed where a little girl lies, heavy black crayon, naive", 61),
 "d_stairs":  ("a young child's wax crayon drawing on yellowed paper, a staircase going down into a black scribbled hole, a tiny stick figure of a boy at the bottom, red and black crayon, naive", 62),
 # the thing
 "hush_face": ("front view of a gaunt pale ghoul face, perfectly symmetrical, centred, cracked porcelain grey skin, deep empty black eye sockets, no nose, enormous gaping black mouth stretched open vertically with small teeth, stringy black wet hair at the edges, plain black background, horror film prosthetic, flat frontal lighting", 31),
}

def main():
    out = sys.argv[1]; names = sys.argv[2:] or list(ART)
    os.makedirs(out, exist_ok=True)
    pipe = Flux3DistilledModularPipeline.from_pretrained("black-forest-labs/flux-3-image-klein")
    pipe.load_components(torch_dtype=torch.bfloat16)
    pipe.to("mps")
    for n in names:
        if os.path.exists(f"{out}/{n}.png"): continue
        prompt, seed = ART[n]; t = time.time()
        img = pipe(prompt=prompt, height=1024, width=1024, generator=torch.Generator("cpu").manual_seed(seed), output="images")[0]
        img.save(f"{out}/{n}.png"); print(n, f"{time.time()-t:.0f}s", flush=True)

if __name__ == "__main__":
    main()
