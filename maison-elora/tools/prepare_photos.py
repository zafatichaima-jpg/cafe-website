#!/usr/bin/env python3
"""
Maison ÉLORA – photo preparation helper.

1. Download 8 photos (see PHOTO-GUIDE.md) into one folder. Any filenames are fine
   as long as they contain the product keyword (espresso, cappuccino, latte, iced,
   matcha, cheesecake, croissant, cookie).
2. Run:   python3 tools/prepare_photos.py  path/to/downloaded_photos
3. Output: images/products/*.jpg  — all cropped to the same 1000x850 ratio, same
   quality, ready for the site. Requires:  pip install pillow
"""
import sys, pathlib
from PIL import Image, ImageOps

TARGETS = {  # keyword -> output filename (matches script.js)
    "espresso": "espresso.jpg", "cappuccino": "cappuccino.jpg", "matcha": "matcha-latte.jpg",
    "iced": "iced-coffee.jpg", "cheesecake": "cheesecake.jpg", "croissant": "croissant.jpg",
    "cookie": "cookies.jpg", "latte": "latte.jpg",   # 'latte' last so matcha/iced match first
}
SIZE = (1000, 850)
src = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")
out = pathlib.Path(__file__).resolve().parent.parent / "images" / "products"
out.mkdir(parents=True, exist_ok=True)
files = [f for f in src.iterdir() if f.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}]
done = set()
for f in sorted(files):
    name = f.stem.lower()
    for key, target in TARGETS.items():
        if key in name and target not in done:
            im = ImageOps.exif_transpose(Image.open(f)).convert("RGB")
            im = ImageOps.fit(im, SIZE, Image.LANCZOS, centering=(0.5, 0.55))
            im.save(out / target, quality=88, optimize=True, progressive=True)
            done.add(target); print("✓", f.name, "->", target); break
missing = set(TARGETS.values()) - done
print("\nMissing:", ", ".join(sorted(missing)) if missing else "none – all 8 ready!")
