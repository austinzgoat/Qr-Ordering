"""Pizza base and toppings. The same base and camera are used for every pizza, so topping layers line up."""
import math

import numpy as np

from kit import (TAU, blob, copy, discard, material, mesh, grid_faces, mix, noise, rgb, scatter, smooth, surface, tube)

SAUCE, SAUCE_DARK = rgb("#c4300a"), rgb("#8a1a04")
CHEESE, CHEESE_WARM, CHEESE_BROWN = rgb("#fbe6b4"), rgb("#f2b03a"), rgb("#9c440d")
DOUGH, GOLD, TOAST, CHAR = rgb("#efbd72"), rgb("#cf7d2a"), rgb("#87400f"), rgb("#1c0d07")


class Base:
    """Height field for crust, sauce and cheese. `height(x, y)` lets toppings sit on it."""

    def __init__(self, seed=1, sauce=True, cheese=0.0, cheese_tint=None, cream=None, name="base"):
        rng = np.random.default_rng(seed)
        self.seed, self.sauce, self.cheese = seed, sauce, cheese
        self.bubbles = [(a, 0.905 + 0.04 * rng.normal(), 0.03 + 0.050 * rng.random(), 0.25 + 0.75 * rng.random())
                        for a in rng.random(42) * TAU]
        self.spots = [(a, 0.915 + 0.055 * rng.normal(), 0.010 + 0.036 * rng.random() ** 1.9)
                      for a in rng.random(170) * TAU]
        self.tint = CHEESE_WARM if cheese_tint is None else cheese_tint
        self.sauce_colour = SAUCE if cream is None else cream
        self.sauce_dark = SAUCE_DARK if cream is None else cream * 0.72
        rows, cols = 340, 1200
        r = np.repeat(np.linspace(0.0001, 1, rows) ** 0.85, cols)
        a = np.tile(np.linspace(0, TAU, cols, endpoint=False), rows)
        z, colour, rough, wobble = self._field(r, a)
        p = np.stack([r * wobble * np.cos(a), r * wobble * np.sin(a), z], -1)
        m = material("pizza", None, None, bump=0.25, bump_scale=42, sss=0.12)
        self.object = mesh(name, p, grid_faces(rows, cols, True), m, colour, rough)

    def _field(self, r, a):
        s = self.seed
        x, y = r * np.cos(a), r * np.sin(a)
        ring = np.stack([np.cos(a), np.sin(a), 0 * a], -1)
        flat = np.stack([x, y, 0 * x], -1)
        wobble = 1 + 0.028 * noise(ring, 1.6, s + 3, 3)

        # rim: a puffed ring, uneven around the circle, falling to the table outside
        puff = 1 + 0.30 * noise(ring, 2.4, s + 5, 3)
        inner = 0.815 + 0.026 * noise(ring, 3.2, s + 9, 3)
        t = np.clip((r - inner) / (1 - inner), 0, 1)
        dome = np.sin(np.pi * np.clip(t, 0, 1) ** 0.82) ** 0.62
        rim = 0.150 * puff * dome
        z = 0.045 * (1 - smooth(0.93, 1.0, r)) + rim
        blister = np.zeros_like(r)
        for ba, br, size, tall in self.bubbles:
            d2 = (x - br * math.cos(ba)) ** 2 + (y - br * math.sin(ba)) ** 2
            g = np.exp(-d2 / (2 * (size * 0.62) ** 2))
            z += 0.045 * tall * g * smooth(0, 0.2, t)
            blister = np.maximum(blister, g * tall)
        z = z * (1 - smooth(0.985, 1.0, r) * 0.9)
        z += 0.006 * noise(flat, 9, s + 12, 3) * smooth(0.0, 0.1, t)

        # crust colour: pale in the creases, gold on the rise, toasted and charred on blisters
        n = noise(flat, 5.5, s + 20, 4)
        c = mix(DOUGH, GOLD, smooth(-0.45, 0.45, n + 0.7 * dome - 0.35))
        c = mix(c, TOAST, smooth(0.15, 0.9, noise(flat, 7, s + 21, 4) + 0.25 * dome) * 0.6)
        c = mix(c, TOAST, smooth(0.42, 1.05, blister + 0.34 * noise(flat, 12, s + 23, 3)) * 0.85)
        c = mix(c, TOAST, smooth(0.80, 1.0, t) * 0.55)
        char = np.zeros_like(r)
        for ba, br, size in self.spots:
            d = np.hypot(x - br * math.cos(ba), y - br * math.sin(ba)) / size
            char = np.maximum(char, 1 - smooth(0.45, 1.25, d + 0.42 * noise(flat, 26, s + 31, 2)))
        c = mix(c, CHAR, char * smooth(0.10, 0.3, t) * 0.92)
        rough = np.full_like(r, 0.62)

        # filling: sauce with pools of melted cheese
        inside = 1 - smooth(-0.035, 0.012, r - inner - 0.018 * noise(flat, 11, s + 40, 2))
        n1 = noise(flat, 4.2, s + 50, 4)
        fine = noise(flat, 24, s + 51, 3)
        sauce = mix(self.sauce_colour, self.sauce_dark, smooth(-0.1, 0.9, n1 + 0.4 * fine))
        pool = smooth(0.0, 0.20, noise(flat, 3.7, s + 60, 4) + self.cheese - 0.75 * smooth(0.66, 0.84, r))
        warm = smooth(-0.35, 0.6, noise(flat, 8, s + 61, 3))
        cheese = mix(CHEESE, self.tint, warm * 0.75)
        cheese = mix(cheese, self.sauce_colour, (1 - smooth(0.25, 0.95, pool)) * 0.55)
        toasted = smooth(0.06, 0.50, noise(flat, 9, s + 62, 4) + 0.10 * fine) * smooth(0.6, 1, pool)
        cheese = mix(cheese, CHEESE_BROWN, toasted * 0.80)
        fill = mix(sauce if self.sauce else c, cheese, pool)
        c = mix(c, fill, inside)
        rough = rough * (1 - inside) + inside * (0.30 + 0.10 * pool)
        z += inside * (0.016 * pool + 0.010 * n1 + 0.004 * fine + 0.010 * toasted)
        return z, c, rough, wobble

    def height(self, x, y):
        r, a = np.atleast_1d(math.hypot(x, y)), np.atleast_1d(math.atan2(y, x))
        return float(self._field(r, a)[0][0])


# ---------------------------------------------------------------- toppings: each returns [prototype, ...]


def pepperoni(radius=0.128, colour="#a01f10", dark="#5c0c06", fat="#e08a5a", cup=0.030, seed=70, variants=4):
    out = []
    for k in range(variants):
        def fn(u, v, k=k):
            a = v * TAU
            top = np.clip(u / 0.86, 0, 1)
            edge = 1 + 0.035 * noise(np.stack([np.cos(a), np.sin(a), 0 * a], -1), 2.1, seed + k, 2)
            r = np.where(u < 0.86, top, 1.0) * radius * edge
            p = np.stack([r * np.cos(a), r * np.sin(a), 0 * r], -1)
            n = noise(p, 26, seed + k, 3)
            z = cup * top**3 + 0.0035 * n + 0.006 * noise(p, 7, seed + 9 + k, 2)
            p[:, 2] = np.where(u < 0.86, z + 0.016, z + 0.016 - (u - 0.86) / 0.14 * 0.030)
            c = mix(rgb(colour), rgb(dark), smooth(-0.3, 0.8, n))
            c = mix(c, rgb(fat), smooth(0.36, 0.52, noise(p * [1, 1, 0], 34, seed + 20 + k, 2)) * 0.62)
            c = mix(c, rgb("#3a0704"), smooth(0.84, 1.0, top) * 0.72)
            return p, c, None
        out.append(surface("pepperoni", fn, 34, 96, material("pepperoni", None, 0.28, bump=0.15, bump_scale=70, coat=0.25)))
    return out


def salami():
    return pepperoni(radius=0.215, colour="#b8392a", dark="#8a1c16", fat="#f3c9ae", cup=0.020, seed=170)


def basil():
    out = []
    for k, bend in enumerate((0.10, 0.05, 0.14)):
        def fn(u, v, bend=bend, k=k):
            t, w = u, v * 2 - 1
            width = 0.108 * np.sin(np.pi * t**0.72) ** 0.85 * (1 - 0.25 * t)
            x, y = (t - 0.5) * 0.36, w * width
            vein = np.abs(np.sin((t * 7 - np.abs(w) * 1.7) * np.pi)) ** 0.5
            z = 0.045 + bend * (0.25 - (t - 0.45) ** 2) + 0.030 * np.abs(w) ** 1.4 - 0.05 * (np.abs(w) ** 3)
            z += 0.007 * vein * (1 - np.abs(w)) + 0.010 * np.sin(t * 9 + k) * np.abs(w)
            c = mix(rgb("#2f7a1c"), rgb("#16500f"), np.clip(1 - vein, 0, 1) * 0.6 + 0.25 * np.abs(w))
            c = mix(c, rgb("#8bbd57"), (1 - smooth(0.0, 0.07, np.abs(w))) * 0.8 * (1 - t))
            return np.stack([x, y, z], -1), c, None
        out.append(surface("basil", fn, 60, 41, material("basil", None, 0.32, coat=0.2, sss=0.08), wrap=False))
    return out


def rocket():
    out = []
    for k in range(3):
        def fn(u, v, k=k):
            t, w = u, v * 2 - 1
            lobes = 0.55 + 0.45 * np.abs(np.sin(t * (8 + k) + 0.6)) ** 0.7
            width = 0.020 + 0.082 * smooth(0.22, 0.75, t) * lobes * np.sqrt(np.clip(1 - ((t - 0.70) / 0.30).clip(0, 1) ** 2, 0, 1))
            x, y = (t - 0.5) * 0.52, w * width + 0.05 * np.sin(t * 3 + k)
            z = 0.050 + 0.10 * np.sin(np.pi * t) * (0.6 + 0.3 * k) + 0.02 * np.abs(w) + 0.012 * np.sin(t * 14 + w * 2)
            c = mix(rgb("#4b9422"), rgb("#2a6a14"), np.abs(w))
            c = mix(c, rgb("#c3dc92"), (1 - smooth(0, 0.16, np.abs(w))) * 0.8)
            return np.stack([x, y, z], -1), c, None
        out.append(surface("rocket", fn, 80, 17, material("rocket", None, 0.4, sss=0.08), wrap=False))
    return out


def slab(outline, thickness, colour, mat, rings=14, z0=0.02, dome=0.006):
    """A flat shape from an outline (n, 2) star-shaped about its centroid, with slightly rounded faces."""
    o = np.asarray(outline)
    centre = o.mean(0)
    def fn(u, v):
        i = (v * len(o)).round().astype(int) % len(o)
        top = u < 0.8
        s = np.where(top, u / 0.8, 1.0)
        p = centre + (o[i] - centre) * s[:, None]
        z = np.where(top, z0 + thickness + dome * (1 - s**6), z0 + thickness * (1 - (u - 0.8) / 0.2))
        return np.stack([p[:, 0], p[:, 1], z], -1), colour(p, s), None
    return surface("slab", fn, rings, len(o), mat)


def mushroom():
    out = []
    for k, size in enumerate((0.118, 0.105, 0.128)):
        a = np.linspace(0, TAU, 220, endpoint=False)
        # half-moon cap with a stem below it
        pts = []
        for t in np.linspace(math.pi * 1.04, -math.pi * 0.04, 90):
            pts.append((math.cos(t) * 1.0, 0.12 + math.sin(t) * 0.74))
        for t in np.linspace(0, 1, 18):
            pts.append((0.97 - 0.66 * t, 0.02 - 0.12 * math.sin(math.pi * t)))
        for t in np.linspace(0, 1, 16):
            pts.append((0.31 - 0.03 * t + 0.03 * k * t, 0.0 - 0.78 * t))
        for t in np.linspace(0, math.pi, 16):
            pts.append((0.29 * math.cos(t), -0.78 - 0.10 * math.sin(t)))
        for t in np.linspace(0, 1, 16):
            pts.append((-0.29 - 0.03 * t, -0.78 + 0.78 * t))
        for t in np.linspace(0, 1, 18):
            pts.append((-0.31 - 0.66 * t, 0.02 - 0.12 * math.sin(math.pi * (1 - t))))
        o = np.array(pts) * size * 1.15
        def colour(p, s, size=size, k=k):
            x, y = p[:, 0] / size / 1.15, p[:, 1] / size / 1.15
            n = noise(np.stack([x, y, 0 * x + k], -1), 3.2, 5 + k, 3)
            c = mix(rgb("#dcb27a"), rgb("#9c5f2c"), smooth(-0.5, 0.7, n))
            gill = np.exp(-((y - 0.10 + 0.12 * x**2) / 0.085) ** 2) * smooth(0.20, 0.36, np.abs(x)) * (np.abs(x) < 0.94)
            c = mix(c, rgb("#3c1d0c"), gill * 0.9)
            return mix(c, rgb("#4f260e"), smooth(0.66, 0.96, s) * 0.92)
        out.append(slab(o, 0.030, colour, material("mushroom", None, 0.42, bump=0.12, bump_scale=60, sss=0.1), rings=18))
    return out


def ring(outer, thick, height, colour, inner_colour, roughness=0.25, wobble=0.06, seed=5, coat=0.4, name="ring"):
    def fn(u, v):
        a, b = u * TAU, v * TAU
        n = noise(np.stack([np.cos(a), np.sin(a), 0 * a], -1), 0.9, seed, 1)
        r = outer * (1 + wobble * n) - thick + thick * np.cos(b)
        p = np.stack([r * np.cos(a), r * np.sin(a), 0.028 + height + height * np.sin(b)], -1)
        c = mix(rgb(colour), rgb(inner_colour), smooth(-0.1, -0.7, np.cos(b)) * 0.9)
        return p, c, None
    return surface(name, fn, 72, 24, material(name, None, roughness, coat=coat, sss=0.05))


def olives():
    return [ring(0.062, 0.017, 0.019, "#1d1216", "#4a3034", seed=s, wobble=0.05, name="olive") for s in (3, 4)]


def chilli():
    out = []
    for s in (6, 7, 8):
        out.append(ring(0.060, 0.0135, 0.016, "#c8120a", "#ef6a30", seed=s, wobble=0.16, name="chilli"))
    return out


def onion():
    out = []
    for k, (rad, span) in enumerate(((0.15, 2.2), (0.12, 2.7), (0.17, 1.7))):
        t = np.linspace(-span / 2, span / 2, 40)
        path = np.stack([rad * np.cos(t) - rad * 0.7, rad * np.sin(t), 0.045 + 0.012 * np.cos(t * 3 + k)], -1)
        radii = 0.0145 * np.sin(np.linspace(0.12, math.pi - 0.12, 40)) ** 0.4
        out.append(tube("onion", path, radii, material("onion", None, 0.25, coat=0.3, sss=0.15),
                        lambda q, a: mix(rgb("#f3dcea"), rgb("#8d2468"), smooth(-0.2, 0.75, np.cos(a - 0.4)))))
    return out


def pepper():
    out = []
    for k, col in enumerate(("#d9230f", "#f0a312", "#3f8f1f")):
        t = np.linspace(-0.9, 0.9, 36)
        path = np.stack([0.17 * np.cos(t) - 0.13, 0.17 * np.sin(t), 0.045 + 0.010 * np.cos(t * 4)], -1)
        radii = 0.021 * np.sin(np.linspace(0.25, math.pi - 0.25, 36)) ** 0.35
        out.append(tube("pepper", path, radii, material("pepper", None, 0.2, coat=0.5, sss=0.08),
                        lambda q, a, col=col: mix(rgb(col), rgb(col) * 0.55 + 0.12, smooth(0.2, 0.9, -np.cos(a)))))
    return out


def corn():
    c = lambda d, n: mix(rgb("#f9c62b"), rgb("#e09a12"), smooth(-0.2, 0.9, -d[:, 2] + 0.4 * n))
    m = material("corn", None, 0.25, coat=0.4, sss=0.25)
    return [blob("corn", (0.034, 0.026, 0.022), m, c, seed=s, rough=0.10, detail=18, squash=0.85) for s in (1, 2, 3)]


def pineapple():
    out = []
    for k in range(3):
        a = np.linspace(-0.42, 0.42, 26)
        pts = [(0.19 * math.cos(t) - 0.12, 0.19 * math.sin(t)) for t in a] + [(0.085 * math.cos(t) - 0.12, 0.085 * math.sin(t)) for t in a[::-1]]
        dense = []
        for i in range(len(pts)):
            p, q = np.array(pts[i]), np.array(pts[(i + 1) % len(pts)])
            for s in np.linspace(0, 1, max(1, int(np.hypot(*(q - p)) / 0.007)), endpoint=False):
                dense.append(p + (q - p) * s)
        def colour(p, s, k=k):
            ang, rad = np.arctan2(p[:, 1], p[:, 0] + 0.12), np.hypot(p[:, 0] + 0.12, p[:, 1])
            fib = np.sin(ang * 46 + 3 * np.sin(rad * 40))
            c = mix(rgb("#ffd84d"), rgb("#efae22"), smooth(-0.4, 1, fib))
            return mix(c, rgb("#b3681a"), smooth(0.86, 1.0, s) * 0.5 + smooth(0.5, 1, noise(np.stack([p[:, 0], p[:, 1], 0 * s], -1), 14, k, 2)) * 0.45)
        out.append(slab(np.array(dense), 0.040, colour, material("pineapple", None, 0.25, bump=0.2, bump_scale=50, coat=0.35, sss=0.2), rings=16))
    return out


def prawn():
    out = []
    for k, bend in enumerate((3.7, 3.3)):
        n = 90
        t = np.linspace(0, 1, n)
        a = -0.6 + bend * t
        rad = 0.112 - 0.030 * t
        path = np.stack([rad * np.cos(a), rad * np.sin(a), 0.070 - 0.022 * t], -1)
        seg = 1 + 0.07 * np.abs(np.sin(t * math.pi * 6))
        radii = 0.058 * (1 - 0.72 * t**1.25) * seg * smooth(-0.06, 0.09, t)
        def colour(q, b):
            stripe = smooth(0.15, 0.85, np.abs(np.sin(q * math.pi * 6)))
            c = mix(rgb("#f0672c"), rgb("#fbdcc4"), stripe * 0.85)
            return mix(c, rgb("#fff0e2"), smooth(0.2, 1.0, -np.cos(b)) * 0.6)
        m = material("prawn", None, 0.28, coat=0.45, sss=0.25)
        body = tube("prawn", path, radii, m, colour, sides=28)
        # tail fan
        end, d = path[-1], path[-1] - path[-4]
        yaw = math.atan2(d[1], d[0])
        verts, faces, cols = [], [], []
        for j, off in enumerate((-0.45, 0.0, 0.45)):
            for i in range(8):
                s = i / 7
                w = 0.020 * math.sin(math.pi * min(0.95, 0.15 + s * 0.8))
                for side in (-1, 1):
                    x, y = s * 0.075, side * w
                    ca, sa = math.cos(yaw + off), math.sin(yaw + off)
                    verts.append((end[0] + ca * x - sa * y, end[1] + sa * x + ca * y, end[2] + 0.010 * s + 0.006 * (side == 1)))
                    cols.append(mix(rgb("#e8511c"), rgb("#c22e0c"), np.array(s)))
                if i:
                    b0 = len(verts) - 4
                    faces.append((b0, b0 + 1, b0 + 3, b0 + 2))
        tail = mesh("tail", verts, faces, m, np.array(cols))
        out.append([body, tail])
    return out


def beef():
    out = []
    for s in range(4):
        def fn(u, v, s=s):
            x, y = (u - 0.5) * 0.27, (v - 0.5) * 0.105
            p = np.stack([x, y, 0 * x + s], -1)
            n = noise(p, 9, 40 + s, 4)
            edge = 1 + 0.65 * noise(np.stack([x, np.sign(y), 0 * x + s], -1), 11, 44 + s, 3)
            z = 0.055 + 0.034 * np.sin(x * 30 + s * 2) + 0.026 * np.sin(y * 40 + s) + 0.024 * n
            c = mix(rgb("#9a5526"), rgb("#4a1f0b"), smooth(-0.5, 0.6, n))
            c = mix(c, rgb("#c98a4a"), smooth(0.2, 0.7, noise(p, 22, 48 + s, 2)) * 0.7)
            return np.stack([x, y * edge, z], -1), c, None
        o = surface("beef", fn, 60, 30, material("beef", None, 0.27, bump=0.35, bump_scale=60, coat=0.45), wrap=False)
        sol = o.modifiers.new("s", "SOLIDIFY")
        sol.thickness = 0.022
        out.append(o)
    return out


def spring_onion():
    return [ring(0.030, 0.006, 0.012, "#5da32a", "#d7ecae", seed=s, wobble=0.2, name="scallion") for s in (1, 2)]


def cheese_blob():
    c = lambda d, n: mix(rgb("#fff8e6"), rgb("#f6dfa6"), smooth(-0.1, 0.9, n))
    m = material("mozzarella", None, 0.26, coat=0.35, sss=0.35)
    return [blob("mozz", (0.135, 0.118, 0.026), m, c, seed=s, rough=0.24, freq=1.7) for s in (11, 12, 13)]


def blue_cheese():
    c = lambda d, n: mix(rgb("#f3ecd4"), rgb("#4d6a78"), smooth(0.25, 0.65, noise(d, 4.5, 77, 3)))
    m = material("gorgonzola", None, 0.5, bump=0.3, bump_scale=40, sss=0.2)
    return [blob("blue", (0.052, 0.045, 0.028), m, c, seed=s, rough=0.35, freq=2.4, detail=30) for s in (1, 2, 3)]


def flakes(colour, size, seeds=(1, 2)):
    m = material("flake", None, 0.6)
    return [blob("flake", size, m, rgb(colour), seed=s, rough=0.3, detail=8) for s in seeds]


def garlic():
    out = []
    for k in range(2):
        a = np.linspace(0, TAU, 60, endpoint=False)
        o = np.stack([0.062 * np.cos(a), 0.036 * np.sin(a) * (1 + 0.3 * np.cos(a))], -1)
        out.append(slab(o, 0.010, lambda p, s: mix(rgb("#f6e3b4"), rgb("#bd7426"), smooth(0.62, 1.0, s) * 0.9),
                        material("garlic", None, 0.35, coat=0.2, sss=0.2), rings=12))
    return out


def tomato_half():
    c = lambda d, n: mix(rgb("#d8260e"), rgb("#8a1206"), smooth(0.1, 0.9, n))
    m = material("cherry", None, 0.18, bump=0.1, bump_scale=20, coat=0.6, sss=0.12)
    return [blob("cherry", (0.074, 0.070, 0.050), m, c, seed=s, rough=0.07, freq=1.5) for s in (21, 22)]


# ---------------------------------------------------------------- placing


def support(base, x, y, reach):
    heights = [base.height(x + reach * i, y + reach * j) for i, j in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))]
    return max(heights) if math.hypot(x, y) + reach < 0.80 else heights[0]


def place(base, prototypes, points, rng, lift=0.0, tilt=0.10, scale=(0.94, 1.08), reach=0.08, yaw=None, stack=0.0):
    protos = [p if isinstance(p, list) else [p] for p in prototypes]
    for i, (x, y) in enumerate(points):
        z = support(base, x, y, reach) - 0.02 + lift + stack * i
        turn = rng.random() * TAU if yaw is None else yaw[i % len(yaw)]
        lean = (tilt * (rng.random() - 0.5) * 2, tilt * (rng.random() - 0.5) * 2)
        s = scale[0] + (scale[1] - scale[0]) * rng.random()
        for part in protos[i % len(protos)]:
            copy(part, (x, y, z), turn, lean, s)
    for p in protos:
        discard(*p)
