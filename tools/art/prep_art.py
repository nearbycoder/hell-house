"""Turn the raw paintings into game textures. Layer order matches the material ids in src/mesh.blood.

usage: prep_art.py RAW_DIR OUT_DIR
"""
import sys, os, numpy as np
from PIL import Image
TILE = "wallpaper wallpaper2 floor wood plaster brick stone rug cloth tiles".split()
PICS = "p_father p_father_x p_mother p_mother_x p_nora p_nora_x p_family drawing photo hush_face".split()
CROP = {"photo": (30, 26, 994, 990), "drawing": (24, 20, 1004, 1004)}

def tile(a, w=150):
    """Cross-fades each edge into the one it will sit against."""
    for ax in (0, 1):
        a = np.moveaxis(a, ax, 0); n = a.shape[0] - w
        k = np.linspace(0, 1, w)[:, None, None]; k = k * k * (3 - 2 * k)
        out = a[:n].copy(); out[:w] = a[:w] * k + a[n:] * (1 - k)
        a = np.moveaxis(out, 0, ax)
    return a

def even(a):
    """Takes out broad light and shade, so repeats don't show."""
    im = Image.fromarray(a.astype("uint8")).resize((8, 8), Image.BOX).resize(a.shape[1::-1], Image.BICUBIC)
    low = np.asarray(im).astype(float) + 1
    return np.clip(a * (low.mean((0, 1)) / low) ** 0.8, 0, 255)

raw, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
for i, n in enumerate(TILE + PICS):
    im = Image.open(f"{raw}/{n}.png").convert("RGB")
    if n in CROP: im = im.crop(CROP[n]).resize((1024, 1024), Image.LANCZOS)
    if n in TILE: im = Image.fromarray(tile(even(np.asarray(im).astype(float))).astype("uint8")).resize((1024, 1024), Image.LANCZOS)
    im.save(f"{out}/{i:02d}.webp", quality=84, method=6)
