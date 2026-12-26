"""Turn rendered PNGs into the WebP files the app serves: python export.py RENDERS_DIR public/tondo"""
import pathlib, sys

import numpy as np
from PIL import Image

SHADOW = 0.62  # share of the rendered shadow that is kept
FLOOR = 0.13
SIZES = {"pizza": (880, 600, 360), "dish": (880, 600, 360), "layer": (880,), "topping": (144,), "scene": (480,)}


def clean(image, kind):
    a = np.asarray(image.convert("RGBA")).astype(np.float32) / 255
    rgb, alpha = a[..., :3], a[..., 3]
    shadow = 1 - np.clip((rgb.max(-1) * alpha) / 0.05, 0, 1)  # black and see-through: a cast shadow
    shadow *= 1 - np.clip((alpha - 0.85) / 0.1, 0, 1)
    if kind == "layer":  # the pizza underneath leaves a faint veil; only real contact shadows should stay
        # Up to six layers lie on top of each other, so each keeps only the dark core of its shadow.
        soft = 0.75 * np.clip((alpha - 0.36) / 0.64, 0, 1)
        alpha = alpha * (1 - shadow) + soft * shadow
    h, w = alpha.shape
    y, x = np.mgrid[0:h, 0:w]
    edge = np.minimum.reduce([x, y, w - 1 - x, h - 1 - y]) / (0.13 * w)
    fade = np.clip(edge, 0, 1)
    fade = fade * fade * (3 - 2 * fade)
    # Below the floor the shadow is only a faint veil, which would show as a grey patch on a white page.
    core = np.clip((alpha - FLOOR) / (1 - FLOOR), 0, 1)
    alpha = alpha * (1 - shadow) + SHADOW * core * fade * shadow
    return Image.fromarray((np.dstack([rgb, alpha]) * 255 + 0.5).astype(np.uint8), "RGBA")


def main(source, target):
    for file in sorted(source.glob("*/*.png")):
        kind = file.parent.name
        image = clean(Image.open(file), kind)
        folder = target / {"pizza": "dishes", "dish": "dishes", "layer": "layers", "topping": "toppings", "scene": "../shared"}[kind]
        folder.mkdir(parents=True, exist_ok=True)
        for size in SIZES[kind]:
            suffix = "" if len(SIZES[kind]) == 1 else f"-{size}"
            image.resize((size, size), Image.LANCZOS).save(folder / f"{file.stem}{suffix}.webp", quality=84, alpha_quality=88, method=6)


main(pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]))
