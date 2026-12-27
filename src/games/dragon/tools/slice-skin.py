"""
Slices ../art/source.png (971x1619 mockup) into game assets.

Outputs (public/games/dragon/):
  symbols/<id>.jpg     - 13 reel symbols, 242x180 (2x of the 121x90 game cell); the 3D tiles use them as relief + colour
  ui/buy.png           - round BUY button for the paytable page (trophy disc with an egg icon)
Everything else (background, frame, buttons, dragon) is real 3D in the game.

Usage:  npm run dragon:slice
Requires Pillow + numpy.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import sys

GAME = Path(__file__).resolve().parent.parent
REPO = GAME.parent.parent.parent
SRC = GAME / 'art' / 'source.png'
OUT = REPO / 'public' / 'games' / GAME.name

sys.path.insert(0, str(REPO / 'scripts'))
from skin_tools import inpaint  # noqa: E402  (shared with other games)

# Reel window grid lines measured on the source image
XS = [52, 269.5, 489.5, 709, 925]
YS = [430, 594.5, 759.5, 924.5, 1086.5, 1243]

# symbol id -> (col, row) of the cleanest instance in the mockup
SYMBOLS = {
    'Q': (0, 0), 'egg': (1, 0), 'K': (2, 0), '10': (3, 0),
    'chest': (0, 1), 'J': (1, 1), '9': (2, 1), 'dragon': (3, 1),
    'A': (0, 2), 'wild': (1, 2), 'gold': (3, 3),
    'goblet': (1, 4), 'crystal': (3, 4),
}
SYMBOL_OUT = (242, 180)
INSET = 3  # px trimmed from each side to drop the golden separators

BUY_DISC = (878, 1465, 62)  # cx, cy, r of the trophy button
# Trophy icon inside its disc (x0, y0, x1, y1) → replaced by the egg (buy feature button)
BUY_ICON_BOX = (836, 1422, 920, 1508)
BUY_EGG = (878, 1450, 27)  # cx, cy, radius of the egg icon (caption goes under it)


def draw_egg_icon(arr, src):
    """Small round egg (the scatter art) with a soft gold rim — icon of the feature-buy button."""
    cx, cy, r = BUY_EGG
    c, row = SYMBOLS['egg']
    cell = (round(XS[c]) + INSET, round(YS[row]) + INSET, round(XS[c + 1]) - INSET, round(YS[row + 1]) - INSET)
    w, h = cell[2] - cell[0], cell[3] - cell[1]
    side = min(w, h)
    sq = src.crop((cell[0] + (w - side) // 2, cell[1] + (h - side) // 2,
                   cell[0] + (w + side) // 2, cell[1] + (h + side) // 2))
    egg = np.asarray(sq.resize((2 * r, 2 * r), Image.LANCZOS)).astype(float)
    yy, xx = np.mgrid[:2 * r, :2 * r]
    d = np.sqrt((xx - r + 0.5) ** 2 + (yy - r + 0.5) ** 2)
    alpha = np.clip(r - 1.5 - d, 0, 1)[..., None]
    rim = (np.clip(1.6 - np.abs(d - (r - 1.5)), 0, 1))[..., None]
    region = arr[cy - r:cy + r, cx - r:cx + r].astype(float)
    region = region * (1 - alpha) + egg * alpha
    region = region * (1 - rim) + np.array([255, 200, 80]) * rim
    arr[cy - r:cy + r, cx - r:cx + r] = np.clip(region, 0, 255).astype(np.uint8)


def main():
    src = Image.open(SRC).convert('RGB')
    (OUT / 'symbols').mkdir(parents=True, exist_ok=True)
    (OUT / 'ui').mkdir(parents=True, exist_ok=True)

    for sid, (c, r) in SYMBOLS.items():
        box = (round(XS[c]) + INSET, round(YS[r]) + INSET, round(XS[c + 1]) - INSET, round(YS[r + 1]) - INSET)
        src.crop(box).resize(SYMBOL_OUT, Image.LANCZOS).save(OUT / 'symbols' / f'{sid}.jpg', quality=90, optimize=True)

    arr = np.array(src)
    inpaint(arr, BUY_ICON_BOX, 'gold', 4, iterations=1200)
    draw_egg_icon(arr, src)
    cx, cy, r = BUY_DISC
    pad = 2
    crop = Image.fromarray(arr).crop((cx - r - pad, cy - r - pad, cx + r + pad, cy + r + pad)).convert('RGBA')
    mask = Image.new('L', crop.size, 0)
    ImageDraw.Draw(mask).ellipse((pad, pad, pad + 2 * r, pad + 2 * r), fill=255)
    crop.putalpha(mask.filter(ImageFilter.GaussianBlur(1.2)))
    crop.save(OUT / 'ui' / 'buy.png', optimize=True)
    print('done')


if __name__ == '__main__':
    main()
