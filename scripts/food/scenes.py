"""Pictures for the dine in / take away choice, shared by every restaurant."""
import math

import bpy
import numpy as np
from mathutils import Matrix

import dishes_pizza as DP
from dishes_other import plate
from kit import copy, lathe, material, mesh, rgb, rounded_box, tube


def shrink(objects, scale, lift):
    for o in objects:
        o.matrix_world = Matrix.Translation((0, 0, lift)) @ Matrix.Scale(scale, 4) @ o.matrix_world


def cutlery():
    steel = material("steel", rgb("#cfd2d6"), 0.22, metallic=1.0)
    t = np.linspace(0, 1, 40)
    # fork
    x = -1.28
    tube("handle", np.stack([np.full(40, x), -0.75 + 0.95 * t, 0.05 + 0.03 * np.sin(t * math.pi)], -1), 0.050 - 0.026 * t, steel)
    tube("neck", np.stack([np.full(40, x), 0.18 + 0.20 * t, 0.05 + 0.02 * t], -1), 0.024 + 0.066 * np.sin(t * math.pi / 2) ** 2, steel)
    for i in range(4):
        dx = (i - 1.5) * 0.052
        tube("tine", np.stack([np.full(40, x + dx), 0.36 + 0.36 * t, 0.07 + 0.03 * np.sin(t * math.pi)], -1), 0.019 - 0.008 * t, steel)
    # knife
    x = 1.28
    tube("handle", np.stack([np.full(40, x), -0.75 + 0.75 * t, np.full(40, 0.05)], -1), 0.052 - 0.012 * t, steel)
    edge = [(0.045 - 0.045 * s**3, s) for s in np.linspace(0, 1, 24)]
    verts = [(x + 0.055 - 0.02, 0.74 * s, 0.05) for _, s in edge] + [(x - w - 0.045 * math.sin(math.pi * min(1, 0.25 + s * 0.75)), 0.74 * s, 0.05) for w, s in edge]
    n = len(edge)
    blade = mesh("blade", verts, [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)], steel)
    solid = blade.modifiers.new("s", "SOLIDIFY")
    solid.thickness = 0.022


def dine_in():
    DP.margherita()
    shrink(list(bpy.data.objects), 0.80, 0.075)
    plate(1.02)
    cutlery()
    return dict(elevation=56, width=2.86, target=(0.0, -0.03, 0.0))


def take_away():
    DP.pepperoni()
    shrink(list(bpy.data.objects), 0.90, 0.035)
    card = material("card", rgb("#c8935a"), 0.75, bump=0.12, bump_scale=30)
    inside = material("inside", rgb("#f3e3c6"), 0.7)
    print_red = material("print", rgb("#b0280f"), 0.6)
    s, h, k = 1.02, 0.30, 0.028

    def panel(size, at, m, spin=None):
        o = rounded_box("panel", size, m, 0.012, 3)
        o.matrix_world = (spin or Matrix.Identity(4)) @ Matrix.Translation(at)
        return o

    def tray(spin=None, up=1):
        panel((2 * s, 2 * s, k), (0, 0, k / 2), inside, spin)
        panel((2 * s + 0.02, 2 * s + 0.02, k), (0, 0, -k / 2), card, spin)
        for sx, sy, size in ((1, 0, (k, 2 * s, h)), (-1, 0, (k, 2 * s, h)), (0, 1, (2 * s, k, h)), (0, -1, (2 * s, k, h))):
            panel(size, (sx * (s - k / 2), sy * (s - k / 2), h / 2), inside, spin)
            panel(size, (sx * (s + k / 2), sy * (s + k / 2), h / 2 - 0.004), card, spin)

    tray()
    # lid: the same tray, hinged along the back edge and leaning open
    hinge = Matrix.Translation((0, s, h)) @ Matrix.Rotation(math.radians(66), 4, "X") @ Matrix.Translation((0, s, 0))
    tray(hinge)
    disc = lathe("print", [(0, k + 0.004), (0.58, k + 0.004), (0.58, k + 0.001)], print_red)
    disc.matrix_world = hinge
    ring = lathe("ring", [(0.66, k + 0.002), (0.66, k + 0.004), (0.71, k + 0.004), (0.71, k + 0.002)], print_red)
    ring.matrix_world = hinge
    slice_line = material("cream", rgb("#f3e3c6"), 0.7)
    for i in range(4):
        bar = rounded_box("cut", (1.2, 0.022, 0.004), slice_line, 0.001, 1)
        bar.matrix_world = hinge @ Matrix.Translation((0, 0, k + 0.006)) @ Matrix.Rotation(i * math.pi / 4, 4, "Z")
    turn = Matrix.Rotation(math.radians(24), 4, "Z")
    bpy.context.view_layer.update()
    for o in bpy.data.objects:
        o.matrix_world = turn @ o.matrix_world
    return dict(elevation=38, width=4.2, target=(-0.22, 0.30, 1.16))


SCENES = {"dine-in": dine_in, "take-away": take_away}
