"""Sides, desserts and drinks. Each function builds one dish and returns its camera framing."""
import math

import bpy
import numpy as np

import pizza as P
from kit import (TAU, blob, copy, discard, lathe, material, mix, noise, rgb, rounded_box, scatter, smooth, surface, thin_glass, tube)


def _rng(seed):
    return np.random.default_rng(seed)


class Table:
    """Something flat to place toppings on."""

    def __init__(self, z=0.0):
        self.z = z

    def height(self, x, y):
        return self.z


def ceramic(name="ceramic", colour="#f6f1e6"):
    return material(name, rgb(colour), 0.18, coat=0.5)


def plate(radius=0.95, colour="#f6f1e6"):
    r = radius
    return lathe("plate", [(0, 0.02), (r * .62, 0.02), (r * .70, 0.035), (r * .97, 0.095), (r, 0.105), (r * .995, 0.09),
                           (r * .72, 0.012), (r * .60, 0), (0, 0)], ceramic(colour=colour), subdivide=8)


def bowl(radius=0.8, depth=0.5, colour="#f6f1e6", thick=0.035):
    t = np.linspace(0.0, 1, 30)
    outer = [(radius * (0.42 + 0.58 * math.sin(x * math.pi / 2) ** 0.9), depth * x**1.7) for x in t]
    inner = [(q - thick, z + thick) for q, z in outer]
    rim = [(radius - thick * 0.2, depth + thick * 0.55), (radius - thick * 0.8, depth + thick)]
    return lathe("bowl", [(0, 0)] + outer + rim + inner[::-1][1:] + [(0, thick)], ceramic("bowl", colour), subdivide=2)


def liquid_disc(radius, z, mat, colour=None, freq=3, amp=0.012, seed=1):
    def fn(u, v):
        r, a = u * radius, v * TAU
        p = np.stack([r * np.cos(a), r * np.sin(a), 0 * r], -1)
        n = noise(p, freq, seed, 3)
        p[:, 2] = z + amp * n * (1 - u**6)
        return p, colour(p, n), None
    return surface("liquid", fn, 90, 200, mat)


def herbs(z, radius, count, seed, colour="#4c7a26", size=(0.014, 0.007, 0.004)):
    r = _rng(seed)
    P.place(Table(z + 0.02), P.flakes(colour, size), scatter(r, count, radius, 0.02), r, lift=0.004, tilt=0.5, scale=(0.6, 1.4))


# ---------------------------------------------------------------- sides


def focaccia():
    r = _rng(5)
    dimples = [(-0.27 + 0.27 * i + 0.03 * r.normal(), -0.30 + 0.30 * j + 0.03 * r.normal()) for i in range(3) for j in range(3)]
    def piece(name, seed):
        def fn(u, v):
            a = v * TAU
            c, s = np.cos(a), np.sin(a)
            k = 1 / (np.abs(c) ** 7 + np.abs(s) ** 7) ** (1 / 7)
            top = np.minimum(u / 0.72, 1)
            x, y = c * k * top * 0.62, s * k * top * 0.44
            side = np.clip((u - 0.72) / 0.28, 0, 1)
            q = np.stack([x, y, side + seed], -1)
            n = noise(q, 3.4, seed, 4)
            z = 0.34 * (1 - 0.35 * top**9) + 0.03 * n
            dip = np.zeros_like(x)
            for dx, dy in dimples:
                dip = np.maximum(dip, np.exp(-((x - dx * 1.5) ** 2 + (y - dy) ** 2) / (2 * 0.055**2)))
            z -= 0.115 * dip
            z = np.where(side > 0, 0.221 * (1 - side), z)
            col = mix(rgb("#e39a3e"), rgb("#b45a14"), smooth(-0.4, 0.6, n))
            col = mix(col, rgb("#f3d48e"), dip * 0.85)
            col = mix(col, rgb("#7d3a10"), smooth(0.45, 0.9, n) * 0.7)
            col = mix(col, rgb("#f0d29a"), smooth(0.05, 0.4, side) * 0.85)
            return np.stack([x * (1 + 0.03 * n), y * (1 + 0.03 * n), z], -1), col, None
        return surface(name, fn, 150, 420, material(name, None, 0.38, bump=0.45, bump_scale=26, coat=0.18, sss=0.15))
    a, b, c = piece("f1", 3), piece("f2", 9), piece("f3", 14)
    copy(a, (0.10, 0.34, 0.0), 0.22), copy(b, (-0.26, -0.24, 0.10), -0.42, (0.16, -0.10)), copy(c, (0.40, -0.34, 0.16), 0.75, (0.20, 0.14))
    discard(a, b, c)
    spots = [(-0.40, -0.10), (-0.14, -0.34), (-0.42, -0.36), (0.35, -0.2), (0.5, -0.44), (0.24, -0.46), (0.0, 0.42), (0.3, 0.42), (0.55, 0.44)]
    needles = P.flakes("#33631f", (0.055, 0.009, 0.008), (1, 2, 3))
    pts = [(x + 0.05 * r.normal(), y + 0.05 * r.normal()) for x, y in spots for _ in range(5)]
    bpy.context.view_layer.update()
    drop(needles, pts, r)
    drop(P.flakes("#fffdf6", (0.012, 0.012, 0.010), (4, 5)), [(x + 0.11 * r.normal(), y + 0.10 * r.normal()) for x, y in spots for _ in range(7)], r)
    return dict(elevation=50, width=2.36, target=(0.06, -0.02, 0.12))


def drop(prototypes, points, rng, lift=0.006):
    """Let pieces land on whatever is modelled below them."""
    scene, deps = bpy.context.scene, bpy.context.evaluated_depsgraph_get()
    hits = [(x, y, scene.ray_cast(deps, (x, y, 5), (0, 0, -1))) for x, y in points]
    for i, (x, y, (ok, at, *_)) in enumerate(hits):
        if ok and at.z > 0.03:
            copy(prototypes[i % len(prototypes)], (x, y, at.z + lift), rng.random() * TAU, (0.3 * rng.normal(), 0.3 * rng.normal()), 0.8 + 0.4 * rng.random())
    discard(*prototypes)


def caprese():
    plate(0.98)
    def tomato(p, s):
        a = np.arctan2(p[:, 1], p[:, 0])
        d = np.hypot(p[:, 0], p[:, 1]) / 0.25
        lobes = smooth(0.35, 0.75, np.abs(np.sin(a * 2.5 + 0.4))) * smooth(0.26, 0.38, d) * (1 - smooth(0.70, 0.82, d))
        c = mix(rgb("#e0341b"), rgb("#f07a45"), lobes * 0.75)
        seed = smooth(0.55, 0.7, noise(np.stack([p[:, 0], p[:, 1], 0 * d], -1), 34, 4, 2)) * lobes
        c = mix(c, rgb("#f8d58a"), seed)
        return mix(c, rgb("#b81a08"), smooth(0.88, 1.0, s))
    a = np.linspace(0, TAU, 160, endpoint=False)
    o = np.stack([np.cos(a), np.sin(a)], -1) * (0.25 * (1 + 0.02 * np.cos(5 * a)))[:, None]
    t = P.slab(o, 0.055, tomato, material("tomato", None, 0.14, coat=0.6, sss=0.12), rings=60, z0=0, dome=0.004)
    m = P.slab(o * 1.02, 0.065, lambda p, s: mix(rgb("#fffaf0"), rgb("#f2e4c6"), smooth(-0.1, 0.8, noise(np.stack([p[:, 0], p[:, 1], 0 * s], -1), 9, 3, 3))),
               material("mozz", None, 0.3, coat=0.3, sss=0.4), rings=30, z0=0, dome=0.012)
    n = 12
    for i in range(n):
        w = i / n * TAU + 0.2
        copy(t if i % 2 else m, (0.47 * math.cos(w), 0.47 * math.sin(w), 0.10 + 0.012 * (i % 2)), w, (0.30 * math.sin(w + 1.35), -0.30 * math.cos(w + 1.35)), 0.98)
    copy(m, (0.0, 0.0, 0.10), 0, (0.05, 0.04), 0.95), copy(t, (0.05, 0.04, 0.17), 0.5, (0.12, -0.06), 0.85)
    discard(t, m)
    r = _rng(2)
    P.place(Table(0.27), P.basil(), [(0.02, 0.10), (-0.10, -0.06), (0.14, -0.05)], r, tilt=0.25, scale=(0.95, 1.05), yaw=[1.7, 3.6, 5.8])
    P.place(Table(0.20), P.basil(), [(0.50, 0.30), (-0.52, 0.22), (0.02, -0.55)], r, tilt=0.25, scale=(0.7, 0.8))
    bpy.context.view_layer.update()
    oil = [blob("oil", (0.05, 0.04, 0.012), material("oil", rgb("#b8a02a"), 0.05, transmission=0.6, coat=1), rgb("#b8a02a"), seed=3, rough=0.2, detail=16)]
    drop(oil, scatter(r, 16, 0.75, 0.2), r, lift=0.0)
    drop(P.flakes("#2a2018", (0.008, 0.007, 0.006)), scatter(r, 90, 0.72, 0.03), r, lift=0.004)
    return dict(elevation=58, width=2.2, target=(0.02, -0.02, 0.03))


def fries():
    cup = lathe("cup", [(0.0, 0.0), (0.40, 0.0), (0.42, 0.02), (0.56, 0.62), (0.575, 0.64), (0.55, 0.64), (0.41, 0.05), (0, 0.05)],
                material("cup", rgb("#a9281a"), 0.35, coat=0.4), subdivide=6)
    m = material("fry", None, 0.42, bump=0.3, bump_scale=34, coat=0.15, sss=0.2)
    protos = []
    for k in range(5):
        def fn(u, v, k=k):
            a = v * TAU
            c, s = np.cos(a), np.sin(a)
            q = 1 / (np.abs(c) ** 6 + np.abs(s) ** 6) ** (1 / 6)
            cap = np.sqrt(np.clip(1 - np.clip((np.abs(u - 0.5) - 0.465) / 0.035, 0, 1) ** 2, 0, 1))
            L = 0.80 + 0.07 * k
            x = (u - 0.5) * L
            p = np.stack([0.052 * c * q * cap, 0.052 * s * q * cap, x], -1)
            n = noise(p + k, 7, k, 3)
            p[:, 0] += (0.05 - 0.02 * k) * (x / L * 2) ** 2
            c1 = mix(rgb("#ffd765"), rgb("#ec9f25"), smooth(-0.4, 0.8, n))
            c1 = mix(c1, rgb("#a65c12"), smooth(0.86, 1.0, np.abs(u - 0.5) * 2) * 0.8 + smooth(0.5, 0.9, n) * 0.4)
            return p * [1 + 0.0, 1, 1], c1, None
        protos.append(surface("fry", fn, 60, 40, m))
    r = _rng(4)
    for i, (x, y) in enumerate(scatter(r, 44, 0.40, 0.082)):
        lean = 0.62
        copy(protos[i % 5], (x * 1.0, y * 1.0, 0.56 + 0.15 * r.random() + 0.12 * (1 - math.hypot(x, y) / 0.4)), r.random() * TAU, (-y * lean + 0.07 * r.normal(), x * lean + 0.07 * r.normal()), 1.0)
    copy(protos[0], (0.62, -0.34, 0.05), 0.0, (math.pi / 2, 0.0)).rotation_euler = (math.pi / 2, 0, 1.0)
    copy(protos[2], (-0.50, -0.52, 0.05), 0.0, (math.pi / 2, 0.0)).rotation_euler = (math.pi / 2, 0, -0.7)
    discard(*protos)
    return dict(elevation=36, width=2.06, target=(0.03, -0.02, 0.42))


def arancini():
    plate(0.98)
    def crumb(d, n):
        f = noise(d, 22, 9, 2)
        return mix(mix(rgb("#d98a2e"), rgb("#9d4f12"), smooth(-0.5, 0.7, n)), rgb("#efc070"), smooth(0.15, 0.7, f) * 0.7)
    m = material("crumb", None, 0.7, bump=1.0, bump_scale=55)
    balls = []
    for s in range(3):
        def fn(u, v, s=s):
            th, ph = u * math.pi, v * TAU
            d = np.stack([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th)], -1)
            n = noise(d, 2, s, 3)
            f = noise(d, 20, s + 5, 3)
            return d * (0.27 * (1 + 0.05 * n + 0.045 * np.maximum(f, -0.1)))[:, None], crumb(d + s, n), None
        balls.append(surface("ball", fn, 160, 320, m))
    for i, (x, y) in enumerate([(-0.34, 0.22), (0.22, 0.34), (-0.12, -0.24), (0.02, 0.10)]):
        copy(balls[i % 3], (x, y, 0.28 if i < 3 else 0.60), i * 1.3, (i * 0.7, 0.4), 1.0)
    discard(*balls)
    b = bowl(0.25, 0.17, "#a9281a", 0.018)
    b.location = (0.50, -0.26, 0.03)
    s = liquid_disc(0.215, 0.16, material("dip", None, 0.2, coat=0.5, bump=0.3), lambda p, n: mix(P.SAUCE, P.SAUCE_DARK, smooth(-0.3, 0.8, n)), 14, 0.008)
    s.location = (0.50, -0.26, 0.03)
    r = _rng(3)
    P.place(Table(0.20), P.basil(), [(0.50, -0.25)], r, scale=(0.55, 0.56), yaw=[0.8])
    bpy.context.view_layer.update()
    drop(P.flakes("#3f7a22", (0.016, 0.009, 0.004)), scatter(r, 60, 0.72, 0.05), r, lift=0.004)
    return dict(elevation=46, width=2.2, target=(0.02, -0.02, 0.16))


def meatballs():
    bowl(0.92, 0.42, "#f6f1e6")
    liquid_disc(0.80, 0.33, material("sauce", None, 0.34, bump=0.3, bump_scale=24, coat=0.1),
                lambda p, n: mix(P.SAUCE, P.SAUCE_DARK, smooth(-0.4, 0.8, n + 0.5 * noise(p, 18, 3, 2))), 6, 0.035)
    c = lambda d, n: mix(mix(rgb("#8a4a22"), rgb("#4a200c"), smooth(-0.5, 0.6, n)), rgb("#b97a40"), smooth(0.2, 0.7, noise(d, 9, 4, 2)) * 0.5)
    m = material("meat", None, 0.32, bump=0.7, bump_scale=30, coat=0.35)
    balls = [blob("mb", (0.215, 0.21, 0.19), m, c, seed=s, rough=0.075, freq=3.4, detail=70) for s in (1, 2, 3)]
    r = _rng(3)
    for i, (x, y) in enumerate([(0.0, 0.42), (0.43, 0.16), (0.30, -0.36), (-0.24, -0.42), (-0.46, 0.06), (-0.02, 0.0)]):
        copy(balls[i % 3], (x, y, 0.42 + 0.04 * (i == 5)), i * 1.1, (0.3 * i, 0.2), 1.0)
    discard(*balls)
    bpy.context.view_layer.update()
    glaze = [blob("glaze", (0.10, 0.08, 0.022), material("glaze", None, 0.18, coat=0.5), lambda d, n: mix(P.SAUCE, P.SAUCE_DARK, smooth(-0.2, 0.8, n)), seed=s, rough=0.3, detail=26) for s in (1, 2)]
    drop(glaze, [(0.02, 0.40), (0.40, 0.14), (0.30, -0.33), (-0.22, -0.40), (-0.44, 0.08)], r, lift=-0.004)
    bpy.context.view_layer.update()
    drop(P.flakes("#fff3cf", (0.030, 0.012, 0.006), (1, 2, 3)), scatter(r, 150, 0.60, 0.03), r, lift=0.006)
    P.place(Table(0.62), P.basil(), [(0.03, 0.05), (-0.10, -0.08)], r, tilt=0.2, scale=(0.9, 1.0), yaw=[0.7, 2.7])
    return dict(elevation=52, width=2.14, target=(0.02, 0.0, 0.18))


def salad():
    bowl(0.92, 0.46, "#f6f1e6")
    r = _rng(8)
    for ring, (z, rad, count) in enumerate([(0.24, 0.62, 34), (0.36, 0.62, 38), (0.46, 0.48, 28), (0.55, 0.30, 14)]):
        P.place(Table(z), P.rocket(), scatter(r, count, rad, 0.06), r, tilt=0.55, scale=(1.05, 1.5))
    bpy.context.view_layer.update()
    P.place(Table(0.56), P.tomato_half(), [(0.36, 0.22), (-0.30, 0.34), (-0.42, -0.14), (0.10, -0.42), (0.02, 0.10), (0.46, -0.20)], r, tilt=0.4, scale=(1.5, 1.7))
    def shaving(k):
        def fn(u, v):
            x, y = (u - 0.5) * 0.36, (v - 0.5) * 0.15
            n = noise(np.stack([x, y, 0 * x + k], -1), 6, k, 3)
            return np.stack([x, y * (1 + 0.5 * n), 0.02 + 0.045 * np.cos(x * 9 + k) + 0.012 * n], -1), mix(rgb("#fff0c2"), rgb("#efcf83"), smooth(-0.2, 0.8, n)), None
        o = surface("parmesan", fn, 40, 20, material("parmesan", None, 0.45, bump=0.2, bump_scale=40, sss=0.2), wrap=False)
        o.modifiers.new("s", "SOLIDIFY").thickness = 0.012
        return o
    P.place(Table(0.66), [shaving(k) for k in (1, 2, 3)], [(0.20, -0.10), (-0.18, 0.10), (0.05, 0.38), (-0.12, -0.24), (0.44, 0.04), (-0.44, 0.16)], r, tilt=0.4)
    return dict(elevation=52, width=2.14, target=(0.02, 0.0, 0.22))


# ---------------------------------------------------------------- desserts


def tiramisu():
    plate(0.98)
    layers = [(0.10, "sponge"), (0.13, "cream"), (0.10, "sponge"), (0.15, "cream")]
    def block():
        total = sum(h for h, _ in layers)
        def fn(u, v):
            a = v * TAU
            c, s = np.cos(a), np.sin(a)
            k = 1 / (np.abs(c) ** 14 + np.abs(s) ** 14) ** (1 / 14)
            top = np.minimum(u / 0.45, 1)
            side = np.clip((u - 0.45) / 0.55, 0, 1)
            x, y = c * k * top * 0.50, s * k * top * 0.42
            q = np.stack([x, y, side * total], -1)
            n = noise(q, 7, 3, 3)
            z = total * (1 - side)
            edge, base, bulge, col = np.zeros_like(z), 0.0, np.zeros_like(z), np.tile(rgb("#fff3d6"), (len(z), 1))
            for h, kind in layers:
                inside = (z >= base - 1e-6) & (z <= base + h)
                t = np.clip((z - base) / h, 0, 1)
                if kind == "cream":
                    bulge = np.where(inside, 0.022 * np.sin(np.pi * t) + 0.012 * n, bulge)
                    col[inside] = mix(rgb("#fff6df"), rgb("#f3dfb2"), smooth(-0.3, 0.9, n))[inside]
                else:
                    bulge = np.where(inside, 0.010 * noise(q, 22, 6, 2), bulge)
                    col[inside] = mix(rgb("#a8693a"), rgb("#4d2813"), smooth(-0.5, 0.6, n))[inside]
                base += h
            f = 1 + np.where(side > 0, bulge * 2.2, 0)
            cocoa = smooth(0.02, 0.0, side)
            col = mix(col, mix(rgb("#4a2412"), rgb("#2a1108"), smooth(-0.4, 0.8, noise(q, 30, 8, 2))), cocoa)
            z = z + np.where(side == 0, 0.016 * n + 0.012 * noise(q, 3, 2, 2), 0) - 0.02 * smooth(0.9, 1, top) * (side == 0)
            return np.stack([x * f, y * f, z + 0.03], -1), col, None
        return surface("tiramisu", fn, 260, 500, material("tiramisu", None, 0.6, bump=0.35, bump_scale=60, sss=0.12))
    o = block()
    o.rotation_euler = (0, 0, 0.62)
    r = _rng(5)
    bpy.context.view_layer.update()
    drop(P.flakes("#3a1a0c", (0.010, 0.009, 0.006)), scatter(r, 160, 0.78, 0.03), r, lift=0.004)
    bean = blob("bean", (0.060, 0.042, 0.032), material("bean", None, 0.25, coat=0.4), lambda d, n: mix(rgb("#4a230f"), rgb("#1d0c05"), 1 - smooth(0.05, 0.16, np.abs(d[:, 1] + 0.1 * np.sin(d[:, 0] * 3)))), detail=30)
    for x, y, w in [(-0.05, 0.02, 0.4), (0.07, 0.10, 1.9), (0.08, -0.07, 3.0)]:
        copy(bean, (x, y, 0.545), w)
    discard(bean)
    return dict(elevation=38, width=2.14, target=(0.02, -0.02, 0.20))


def berries(points, z, scale=1.0):
    r = _rng(2)
    ras = []
    m = material("raspberry", None, 0.35, coat=0.25, sss=0.2)
    drupe = blob("drupe", (0.026, 0.026, 0.026), m, lambda d, n: mix(rgb("#d3153c"), rgb("#8a0a24"), smooth(-0.2, 1, -d[:, 2])), detail=12)
    parts = []
    for row in range(6):
        t = row / 5
        rr, zz = 0.082 * math.sin(math.pi * (0.22 + 0.68 * t)) , 0.150 * (1 - t) - 0.01
        n = max(3, int(TAU * rr / 0.040))
        for i in range(n):
            a = (i + 0.5 * (row % 2)) / n * TAU
            parts.append((rr * math.cos(a), rr * math.sin(a), zz + 0.02))
    blue = blob("blueberry", (0.070, 0.070, 0.062), material("blueberry", None, 0.5, coat=0.1), lambda d, n: mix(mix(rgb("#3b4a86"), rgb("#1c2450"), smooth(-0.3, 0.7, n)), rgb("#0d1026"), smooth(0.90, 0.97, d[:, 2])), detail=30)
    for i, (x, y) in enumerate(points):
        if i % 3 == 2:
            copy(blue, (x, y, z + 0.06 * scale), 0, (0.4 * r.normal(), 0.4 * r.normal()), scale)
        else:
            for px, py, pz in parts:
                copy(drupe, (x + px * scale, y + py * scale, z + pz * scale), 0, scale=scale)
    discard(drupe, blue)


def panna_cotta():
    plate(0.98)
    lathe("panna", [(0, 0.47), (0.27, 0.47), (0.315, 0.455), (0.335, 0.42), (0.37, 0.22), (0.41, 0.04), (0.405, 0.02), (0, 0.02)],
          material("panna", rgb("#fff4e2"), 0.22, coat=0.5, sss=0.6), subdivide=5)
    coulis = material("coulis", None, 0.08, coat=0.8, transmission=0.12)
    red = lambda p, n: mix(rgb("#c20f2c"), rgb("#7d0619"), smooth(-0.3, 0.8, n))
    def pool(radius, z, seed, wobble):
        def fn(u, v):
            a = v * TAU
            edge = 1 + wobble * noise(np.stack([np.cos(a), np.sin(a), 0 * a], -1), 1.8, seed, 2)
            r = u * radius * edge
            h = 0.026 * np.sqrt(np.clip(1 - u**6, 0, 1))
            p = np.stack([r * np.cos(a), r * np.sin(a), z + h], -1)
            return p, red(p, noise(p, 4, seed, 2)), None
        return surface("coulis", fn, 50, 200, coulis)
    pool(0.60, 0.015, 4, 0.22), pool(0.24, 0.468, 6, 0.24)
    for a, l in [(-1.9, 0.30), (-1.2, 0.20), (-0.5, 0.26), (-2.6, 0.18), (0.4, 0.2)]:
        t = np.linspace(0, 1, 24)
        rad = np.interp(t, [0, 0.3, 1], [0.22, 0.325, 0.33 + 0.10 * l])
        z = np.interp(t, [0, 0.3, 1], [0.488, 0.462, 0.46 - l])
        tube("drip", np.stack([rad * math.cos(a), rad * math.sin(a), z], -1), np.interp(t, [0, 0.7, 0.93, 1], [0.03, 0.022, 0.034, 0.004]), coulis, lambda q, b: np.tile(rgb("#b30d27"), (len(q), 1)))
    berries([(-0.05, 0.03), (0.10, 0.07), (0.05, -0.09)], 0.49, 0.95)
    berries([(0.62, -0.22), (0.50, -0.40), (0.68, -0.02), (-0.58, -0.30)], 0.05, 0.95)
    P.place(Table(0.62), P.basil(), [(-0.02, 0.02)], _rng(1), scale=(0.55, 0.56), yaw=[1.1])
    return dict(elevation=40, width=2.14, target=(0.02, -0.02, 0.18))


def lava_cake():
    plate(0.98)
    def fn(u, v):
        a = v * TAU
        prof_r = np.interp(u, [0, 0.42, 0.50, 0.56, 0.97, 1], [0, 0.36, 0.395, 0.41, 0.44, 0.43])
        prof_z = np.interp(u, [0, 0.42, 0.50, 0.56, 0.97, 1], [0.44, 0.45, 0.43, 0.39, 0.05, 0.02])
        q = np.stack([prof_r * np.cos(a), prof_r * np.sin(a), prof_z], -1)
        n, f = noise(q, 5, 4, 4), noise(q, 20, 7, 3)
        crack = smooth(0.0, 0.10, np.abs(noise(q, 4, 21, 2)))
        q[:, 2] += (u < 0.5) * (0.012 * n - 0.018 * (1 - crack))
        q[:, :2] *= (1 + 0.02 * n + 0.01 * f)[:, None]
        c = mix(rgb("#4b2110"), rgb("#26100a"), smooth(-0.4, 0.6, n + 0.3 * f))
        c = mix(c, rgb("#fff8ee"), (u < 0.5) * smooth(-0.35, 0.5, noise(q, 26, 9, 3)) * crack * 0.55 * smooth(0.15, 0.3, np.hypot(q[:, 0], q[:, 1] )))
        return q, c, None
    surface("cake", fn, 220, 360, material("cake", None, 0.72, bump=0.6, bump_scale=46))
    choc = material("choc", None, 0.09, coat=0.9)
    dark = lambda p, n: mix(rgb("#3a1508"), rgb("#1c0803"), smooth(-0.3, 0.8, n))
    def pool(radius, z, seed, wobble, at=(0, 0), h=0.03):
        def g(u, v):
            a = v * TAU
            e = 1 + wobble * noise(np.stack([np.cos(a), np.sin(a), 0 * a], -1), 1.7, seed, 2)
            r = u * radius * e
            p = np.stack([at[0] + r * np.cos(a), at[1] + r * np.sin(a), z + h * np.sqrt(np.clip(1 - u**5, 0, 1))], -1)
            return p, dark(p, noise(p, 4, seed, 2)), None
        return surface("sauce", g, 50, 180, choc)
    pool(0.22, 0.44, 3, 0.25), pool(0.36, 0.02, 5, 0.3, (-0.12, -0.50))
    t = np.linspace(0, 1, 40)
    for a, w in [(-1.85, 0.085), (-1.55, 0.055), (-2.25, 0.045)]:
        rad = np.interp(t, [0, 0.35, 0.45, 1], [0.12, 0.39, 0.425, 0.50])
        z = np.interp(t, [0, 0.35, 0.45, 1], [0.455, 0.455, 0.42, 0.03])
        tube("run", np.stack([rad * math.cos(a), rad * math.sin(a), z], -1), np.full(40, w) * (0.9 + 0.1 * np.cos(t * 7)), choc, lambda q, b: np.tile(rgb("#2c0f06"), (len(q), 1)))
    berries([(0.52, -0.30), (0.60, -0.08), (0.66, -0.26)], 0.05, 1.0)
    P.place(Table(0.18), P.basil(), [(0.50, -0.14)], _rng(1), scale=(0.6, 0.61), yaw=[0.6])
    return dict(elevation=40, width=2.14, target=(0.02, -0.02, 0.16))


def gelato():
    lathe("coupe", [(0, 0), (0.34, 0), (0.345, 0.02), (0.10, 0.05), (0.055, 0.12), (0.055, 0.22), (0.16, 0.30), (0.46, 0.46), (0.60, 0.70), (0.61, 0.71),
                    (0.585, 0.71), (0.44, 0.49), (0.14, 0.335), (0, 0.32)], ceramic("coupe", "#f4e6c8"), subdivide=6)
    def scoop(at, base, speck, seed, speck_amount=0.5):
        def fn(u, v):
            th, ph = u * math.pi, v * TAU
            d = np.stack([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th)], -1)
            swirl = noise(np.stack([d[:, 0] * 1.2, d[:, 1] * 1.2, d[:, 2] * 5], -1), 1.8, seed, 4)
            skirt = np.exp(-((d[:, 2] + 0.45) / 0.16) ** 2)
            r = 0.30 * (1 + 0.045 * swirl + 0.10 * skirt * (1 + 0.9 * noise(d, 5, seed + 3, 2)))
            c = mix(rgb(base), rgb(base) * 0.72, smooth(-0.2, 0.9, swirl))
            c = mix(c, rgb(speck), smooth(speck_amount, speck_amount + 0.10, noise(d, 15, seed + 8, 2)))
            return d * r[:, None] + at, c, None
        return surface("scoop", fn, 180, 360, material("scoop", None, 0.45, bump=0.4, bump_scale=34, sss=0.3, coat=0.1))
    scoop((-0.24, -0.10, 0.78), "#f2a7b0", "#b3123a", 3)
    scoop((0.25, -0.08, 0.78), "#a9c46c", "#4f6d1e", 7)
    scoop((0.0, 0.10, 1.06), "#fff0cd", "#4a2a14", 12, 0.62)
    t = np.linspace(0, 1, 30)
    tube("wafer", np.stack([0.22 + 0.22 * t, 0.12 + 0.06 * t, 1.0 + 0.62 * t], -1), np.full(30, 0.050), material("wafer", None, 0.5, bump=0.2),
         lambda q, a: mix(rgb("#e4a551"), rgb("#8a4514"), smooth(0.2, 0.7, np.sin(q * 60 + a * 1.0))))
    P.place(Table(1.36), P.basil(), [(-0.04, 0.06)], _rng(1), scale=(0.62, 0.63), yaw=[2.3])
    return dict(elevation=24, width=2.05, target=(0.0, 0, 0.80))


# ---------------------------------------------------------------- drinks


def tumbler(radius=0.42, height=1.25, taper=0.86):
    r, h = radius, height
    lathe("glass", [(0, 0), (r * taper - .02, 0), (r * taper, 0.03), (r, h), (r - .010, h + .014), (r - .024, h)], thin_glass(), subdivide=4, segments=160)
    return lambda z: (r * taper + (r - r * taper) * z / h) - 0.026


def fill(inner, top, mat, bottom=0.07):
    zs = np.linspace(bottom, top, 12)
    lathe("drink", [(0, bottom)] + [(inner(z), z) for z in zs] + [(inner(top) - 0.01, top + 0.002), (0, top)], mat, segments=160)


def ice(points, size=0.20, seed=3):
    m = thin_glass("ice", "#eef8ff", 0.80)
    c = rounded_box("ice", (size, size, size), m, 0.035)
    r = _rng(seed)
    for x, y, z in points:
        copy(c, (x, y, z), r.random() * TAU, (0.6 * r.normal(), 0.6 * r.normal()), 0.9 + 0.2 * r.random())
    discard(c)


def citrus(at, yaw=0.0, tilt=(0, 0), radius=0.27, rind="#f2c21a", flesh="#fbe680", scale=1.0):
    a = np.linspace(0, TAU, 200, endpoint=False)
    def colour(p, s):
        ang, d = np.arctan2(p[:, 1], p[:, 0]), s
        seg = np.abs(((ang / TAU * 9) % 1) - 0.5) * 2
        pith = np.maximum(smooth(0.80, 0.86, d), np.maximum(smooth(0.86, 0.96, seg), 1 - smooth(0.05, 0.12, d)))
        c = mix(rgb(flesh), rgb(flesh) * 0.80, smooth(-0.2, 0.8, np.sin(ang * 60) * 0.5 + noise(np.stack([p[:, 0], p[:, 1], 0 * d], -1), 20, 2, 2)))
        c = mix(c, rgb("#fff6cf"), pith)
        return mix(c, rgb(rind), smooth(0.92, 0.95, d))
    o = P.slab(np.stack([np.cos(a), np.sin(a)], -1) * radius, 0.035, colour, material("citrus", None, 0.2, coat=0.4, sss=0.25), rings=60, z0=-0.02, dome=0.004)
    copy(o, at, yaw, tilt, scale)
    discard(o)


def straw(colour="#a9281a", x=-0.12, lean=-0.22, top=1.85):
    t = np.linspace(0, 1, 40)
    tube("straw", np.stack([x + lean * t, 0.10 + 0.10 * t, 0.3 + (top - 0.3) * t], -1), np.full(40, 0.034), material("straw", None, 0.35, coat=0.3),
         lambda q, a: mix(rgb(colour), rgb("#fffaf0"), smooth(0.45, 0.55, (q * 9 + a / TAU) % 1.0)))


DRINK = dict(elevation=22, width=2.10, target=(-0.03, 0, 0.92), plain_reflections=True)


def cola():
    inner = tumbler()
    fill(inner, 1.06, material("cola", rgb("#3a0f04"), 0.04, coat=0.7))
    ice([(-0.14, -0.10, 1.09), (0.14, -0.14, 1.08), (0.02, 0.14, 1.10)], 0.23)
    citrus((0.36, -0.05, 1.27), 0, (math.pi / 2 - 0.2, 0.25))
    straw()
    return DRINK


def lemonade():
    inner = tumbler()
    fill(inner, 1.06, material("lemonade", rgb("#f7e08a"), 0.10, sss=0.6, coat=0.4))
    ice([(-0.14, -0.10, 1.09), (0.15, -0.12, 1.08), (0.0, 0.15, 1.10)], 0.23)
    citrus((0.36, -0.05, 1.27), 0, (math.pi / 2 - 0.2, 0.25))
    P.place(Table(1.22), P.basil(), [(-0.05, -0.08), (-0.16, 0.05), (0.06, 0.05)], _rng(3), tilt=0.5, scale=(0.85, 1.0), yaw=[3.9, 2.4, 1.2])
    straw("#e0a51a")
    return DRINK


def peach_tea():
    inner = tumbler()
    fill(inner, 1.06, material("tea", rgb("#c75c12"), 0.06, sss=0.3, coat=0.5))
    ice([(-0.14, -0.10, 1.09), (0.14, -0.14, 1.08), (0.02, 0.15, 1.10)], 0.23)
    a = np.linspace(-1.2, 1.2, 40)
    for k, (x, y, z, w) in enumerate([(0.30, -0.12, 1.24, 0.3), (0.16, -0.02, 1.27, 0.9), (0.34, 0.08, 1.25, -0.2)]):
        path = np.stack([0.18 * np.cos(a), 0 * a, 0.18 * np.sin(a)], -1)
        o = tube("peach", path, 0.075 * np.sin(np.linspace(0.05, math.pi - 0.05, 40)) ** 0.7, material("peach", None, 0.25, coat=0.4, sss=0.3),
                 lambda q, b: mix(rgb("#ffb03a"), rgb("#d9481c"), smooth(-0.1, 0.9, np.cos(b))))
        o.location, o.rotation_euler = (x - 0.08, y, z), (0.1, 0.5, w)
    P.place(Table(1.24), P.basil(), [(-0.14, -0.04), (-0.20, 0.10)], _rng(3), tilt=0.5, scale=(0.85, 0.95), yaw=[3.9, 2.4])
    straw("#c96a1c")
    return DRINK


def water():
    g = material("bottle", rgb("#4fae9c"), 0.05, coat=0.9)
    lathe("bottle", [(0, 0.0), (0.27, 0), (0.30, 0.03), (0.30, 0.86), (0.27, 1.02), (0.13, 1.28), (0.105, 1.40), (0.105, 1.56), (0, 1.56)], g, subdivide=5, segments=160)
    lathe("cap", [(0.0, 1.66), (0.112, 1.66), (0.122, 1.645), (0.122, 1.53), (0.105, 1.525)], material("cap", rgb("#a9281a"), 0.3, coat=0.4), subdivide=2)
    lathe("label", [(0.303, 0.30), (0.306, 0.30), (0.306, 0.70), (0.303, 0.70)], material("label", rgb("#fffaf0"), 0.5), segments=160)
    lathe("band", [(0.307, 0.47), (0.309, 0.47), (0.309, 0.53), (0.307, 0.53)], material("band", rgb("#a9281a"), 0.5), segments=160)
    b = blob("bubble", (0.013, 0.013, 0.013), material("bubble", rgb("#ffffff"), 0.1), rgb("#ffffff"), detail=8)
    r = _rng(4)
    for _ in range(70):
        a, z = -math.pi / 2 + 1.3 * (r.random() - 0.5) * 2, 0.06 + 0.85 * r.random()
        if not 0.28 < z < 0.72:
            copy(b, (0.302 * math.cos(a), 0.302 * math.sin(a), z), scale=0.6 + 0.7 * r.random())
    discard(b)
    return dict(elevation=14, width=1.84, target=(0, 0, 0.82), plain_reflections=True)


def saucer(radius=0.78):
    r = radius
    lathe("saucer", [(0, 0.03), (r * .40, 0.03), (r * .50, 0.045), (r * .96, 0.125), (r, 0.135), (r * .99, 0.115), (r * .5, 0.012), (0, 0)], ceramic("saucer"), subdivide=8)


def cup(radius, height, z0=0.03, handle=True):
    r, h = radius, height
    t = np.linspace(0, 1, 24)
    outer = [(r * (0.52 + 0.48 * math.sin(x * math.pi / 2) ** 0.8), z0 + h * x**1.35) for x in t]
    lathe("cup", [(0, z0)] + outer + [(r - 0.012, z0 + h + 0.012), (r - 0.028, z0 + h)] + [(q - 0.035, z + 0.02) for q, z in outer[::-1][1:]] + [(0, z0 + 0.03)], ceramic("cup"), subdivide=2)
    if handle:
        a = np.linspace(-1.35, 1.35, 40)
        path = np.stack([r * 0.90 + 0.21 * h / 0.5 * np.cos(a), 0 * a, z0 + h * 0.55 + 0.17 * h / 0.5 * np.sin(a)], -1)
        o = tube("handle", path, np.full(40, 0.036), ceramic("handle"))
        o.rotation_euler = (0, 0, -0.5)


def espresso():
    saucer(0.72)
    cup(0.36, 0.40)
    liquid_disc(0.325, 0.355, material("crema", None, 0.25, coat=0.4),
                lambda p, n: mix(rgb("#c07a30"), rgb("#6a3410"), smooth(-0.4, 0.7, n + 0.5 * noise(p, 26, 4, 2) - 0.6 * smooth(0.22, 0.33, np.hypot(p[:, 0], p[:, 1])) + 0.2)), 5, 0.004)
    bean = blob("bean", (0.070, 0.050, 0.038), material("bean", None, 0.25, coat=0.4), lambda d, n: mix(rgb("#4a230f"), rgb("#1d0c05"), 1 - smooth(0.05, 0.16, np.abs(d[:, 1] + 0.1 * np.sin(d[:, 0] * 3)))), detail=30)
    for x, y, w in [(-0.50, -0.20, 0.4), (-0.40, -0.36, 1.9)]:
        copy(bean, (x, y, 0.11), w)
    discard(bean)
    return dict(elevation=36, width=1.72, target=(0.02, -0.02, 0.18))


def cappuccino():
    saucer(0.90)
    cup(0.58, 0.46)
    def art(p, n):
        x, y = p[:, 0] / 0.54, p[:, 1] / 0.54
        y = y + 0.05
        # a rosetta: stacked leaf waves inside a leaf outline
        leaf = 1 - np.sqrt((x / 0.62) ** 2 + (y / 0.78) ** 2)
        wave = np.sin((y * 1.0 - np.abs(x) * 0.95) * 19)
        w = smooth(-0.15, 0.35, wave + 0.25 * n) * smooth(0.0, 0.08, leaf)
        w = np.maximum(w, smooth(0.035, 0.012, np.abs(x)) * smooth(0, 0.05, leaf))
        c = mix(rgb("#b06a2c"), rgb("#7f4216"), smooth(-0.3, 0.8, n) * 0.6 + 0.6 * smooth(0.8, 1.0, np.hypot(x, y - 0.05)))
        return mix(c, rgb("#fff3dc"), w)
    liquid_disc(0.535, 0.44, material("foam", None, 0.4, coat=0.15, sss=0.2), art, 4, 0.006)
    return dict(elevation=50, width=2.1, target=(0.03, -0.02, 0.18))


def iced_latte():
    inner = tumbler()
    m = material("latte", None, 0.12, coat=0.4, sss=0.4)
    def fn(u, v):
        a = v * TAU
        z = np.where(u < 0.82, 0.10 + 0.96 * u / 0.82, 1.06)
        r = np.where(u < 0.82, inner(z), inner(1.06) * (1 - (u - 0.82) / 0.18))
        p = np.stack([r * np.cos(a), r * np.sin(a), z], -1)
        n = noise(p * [1, 1, 0.55], 2.6, 5, 4)
        mixd = smooth(0.32, 0.80, z + 0.26 * n)
        c = mix(rgb("#fbead0"), rgb("#c98a52"), smooth(0.0, 0.55, mixd))
        return p, mix(c, rgb("#7a3d16"), smooth(0.5, 1.0, mixd)), None
    surface("latte", fn, 160, 200, m)
    ice([(-0.14, -0.10, 1.09), (0.14, -0.14, 1.08), (0.02, 0.14, 1.10)], 0.23)
    straw("#6a3a1c")
    return DRINK


def jasmine_tea():
    saucer(0.90)
    cup(0.56, 0.48)
    liquid_disc(0.515, 0.42, material("tea", None, 0.04, coat=0.8), lambda p, n: mix(rgb("#dba53a"), rgb("#a8650f"), smooth(0.10, 0.52, np.hypot(p[:, 0], p[:, 1])) * 0.8 + 0.1 * n), 2, 0.002)
    def petal(k):
        def fn(u, v):
            t, w = u, v * 2 - 1
            x, y = t * 0.115, w * 0.040 * np.sin(np.pi * t**0.8) ** 0.7
            return np.stack([x, y, 0.010 + 0.05 * t**2 + 0.012 * np.abs(w)], -1), mix(rgb("#fffdf4"), rgb("#f3e6b4"), 1 - smooth(0, 0.35, t)), None
        return surface("petal", fn, 20, 11, material("petal", None, 0.45, sss=0.35), wrap=False)
    p = petal(0)
    core = blob("core", (0.018, 0.018, 0.014), material("core", rgb("#e8b52c"), 0.5), rgb("#e8b52c"), detail=10)
    for (x, y, z, s) in [(-0.12, 0.10, 0.425, 1.1), (0.14, -0.08, 0.425, 0.95), (-0.62, -0.30, 0.10, 1.25)]:
        for i in range(6):
            copy(p, (x, y, z), i / 6 * TAU + s, scale=s)
        copy(core, (x, y, z + 0.022), scale=s)
    discard(p, core)
    return dict(elevation=44, width=2.1, target=(0.03, -0.02, 0.18))


DISHES = {
    "focaccia": focaccia, "caprese": caprese, "fries": fries, "arancini": arancini, "meatballs": meatballs, "salad": salad,
    "tiramisu": tiramisu, "panna-cotta": panna_cotta, "lava-cake": lava_cake, "gelato": gelato,
    "cola": cola, "lemonade": lemonade, "peach-tea": peach_tea, "water": water,
    "espresso": espresso, "cappuccino": cappuccino, "iced-latte": iced_latte, "jasmine-tea": jasmine_tea,
}
