"""Prepare peacock mascot images for the Research Agent UI.

Sources (uploaded by the user, in upload/):
  - Joyful Blue Peacock Scientist Mascot.png  → small avatar (chat/header/input)
  - Peacock Scientist Explaining with Pointer.png → hero buddy for the empty state
  - Blue Peacock Scientist with Pointer.png  → medium buddy (cycle header decor)

Each is trimmed to its non-transparent bounding box, downscaled, and saved
under public/peacock/ with clean names. PNGs keep their alpha channel.
"""

from PIL import Image

BASE = "/home/z/my-project/upload"
OUT = "/home/z/my-project/public/peacock"

JOBS = [
    (f"{BASE}/Joyful Blue Peacock Scientist Mascot.png", f"{OUT}/peacock-avatar.png", 256),
    (f"{BASE}/Peacock Scientist Explaining with Pointer.png", f"{OUT}/peacock-hero.png", 720),
    (f"{BASE}/Blue Peacock Scientist with Pointer.png", f"{OUT}/peacock-buddy.png", 400),
]

import os

os.makedirs(OUT, exist_ok=True)

for src, dst, target in JOBS:
    im = Image.open(src).convert("RGBA")
    # trim transparent margins so the mascot fills the frame
    bbox = im.getbbox()  # bbox of non-zero pixels
    if bbox:
        im = im.crop(bbox)
    w, h = im.size
    scale = target / max(w, h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    im = im.resize((nw, nh), Image.LANCZOS)
    im.save(dst, optimize=True)
    kb = os.path.getsize(dst) / 1024
    print(f"{os.path.basename(dst)}: {im.size[0]}x{im.size[1]} ({kb:.0f} KB)")
