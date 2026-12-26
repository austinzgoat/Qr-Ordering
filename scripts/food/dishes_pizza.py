"""Recipes for the pizzas and the add-on topping layers."""
import math

import bpy
import numpy as np

import pizza as P
from kit import rgb, scatter, studio

FRAME = dict(elevation=64, width=2.24, target=(0.02, -0.02, 0.0))


def _rng(seed):
    return np.random.default_rng(seed)


def flecks(base, colour, count, seed, size=(0.012, 0.006, 0.004), radius=0.72):
    r = _rng(seed)
    P.place(base, P.flakes(colour, size), scatter(r, count, radius, 0.03), r, lift=0.030, tilt=0.4, scale=(0.6, 1.4))


def margherita():
    b, r = P.Base(seed=1, cheese=0.02), _rng(1)
    P.place(b, P.cheese_blob(), [(-0.38, 0.30), (0.34, 0.38), (-0.12, -0.02), (0.44, -0.12), (-0.42, -0.30), (0.12, -0.46)], r, tilt=0.03, scale=(0.95, 1.25))
    P.place(b, P.basil(), [(0.05, 0.27), (-0.27, -0.16), (0.27, -0.20)], r, lift=0.018, tilt=0.12, scale=(1.05, 1.2), yaw=[0.9, 2.5, 0.35])


def pepperoni():
    b, r = P.Base(seed=2, cheese=0.24), _rng(8)
    P.place(b, P.pepperoni(), scatter(r, 16, 0.68, 0.27), r, lift=0.012, tilt=0.09, reach=0.10, scale=(1.0, 1.12))


def mushroom():
    b, r = P.Base(seed=3, cheese=0.42, cream=rgb("#efd9ae")), _rng(4)
    P.place(b, P.mushroom(), scatter(r, 18, 0.68, 0.25), r, lift=0.012, tilt=0.13, scale=(1.05, 1.3))
    flecks(b, "#4f7a26", 70, 5, (0.014, 0.005, 0.004))


def hot_honey():
    b, r = P.Base(seed=4, cheese=0.20), _rng(3)
    P.place(b, P.salami(), scatter(r, 7, 0.56, 0.42), r, lift=0.014, tilt=0.05, reach=0.17)
    P.place(b, P.chilli(), scatter(r, 15, 0.68, 0.22), r, lift=0.050, tilt=0.25, scale=(1.1, 1.35))
    flecks(b, "#8a1408", 40, 6, (0.009, 0.006, 0.004))


def marinara():
    b, r = P.Base(seed=5, cheese=-2.0), _rng(6)
    P.place(b, P.tomato_half(), scatter(r, 9, 0.64, 0.33), r, lift=0.030, tilt=0.1, scale=(1.1, 1.4))
    P.place(b, P.olives(), scatter(r, 15, 0.70, 0.20), r, tilt=0.18, scale=(1.1, 1.3))
    P.place(b, P.garlic(), scatter(r, 13, 0.64, 0.17), r, lift=0.012, tilt=0.18)
    P.place(b, P.basil(), [(0.08, 0.34), (-0.34, -0.08), (0.24, -0.28)], r, lift=0.045, tilt=0.1, scale=(1.0, 1.1), yaw=[0.5, 2.2, 5.6])
    flecks(b, "#5d7a2c", 90, 9, (0.010, 0.006, 0.004))


def four_cheese():
    b, r = P.Base(seed=6, cheese=1.4, cream=rgb("#f3dfae"), cheese_tint=rgb("#eea42e")), _rng(7)
    P.place(b, P.cheese_blob(), scatter(r, 5, 0.52, 0.42), r, tilt=0.03, scale=(0.8, 1.05))
    P.place(b, P.blue_cheese(), scatter(r, 22, 0.66, 0.15), r, lift=0.020, tilt=0.3, scale=(0.8, 1.35))
    flecks(b, "#3a2a18", 50, 11, (0.007, 0.006, 0.005))


def prawn():
    b, r = P.Base(seed=7, cheese=0.12), _rng(10)
    P.place(b, P.prawn(), [(0.0, 0.46), (0.46, 0.16), (0.30, -0.40), (-0.24, -0.46), (-0.50, 0.04), (-0.32, 0.38), (0.02, 0.0)], r, tilt=0.08, scale=(1.25, 1.42))
    P.place(b, P.chilli(), scatter(r, 9, 0.64, 0.24), r, lift=0.02, tilt=0.25)
    flecks(b, "#3f7f22", 80, 12, (0.016, 0.009, 0.004))


def bulgogi():
    b, r = P.Base(seed=8, cheese=0.55, cream=rgb("#c98a45")), _rng(12)
    P.place(b, P.beef(), scatter(r, 17, 0.62, 0.22), r, tilt=0.16, scale=(1.0, 1.25))
    P.place(b, P.onion(), scatter(r, 6, 0.58, 0.34), r, lift=0.045, tilt=0.12, scale=(0.8, 1.0))
    P.place(b, P.spring_onion(), scatter(r, 26, 0.66, 0.11), r, lift=0.055, tilt=0.4)
    flecks(b, "#f7e6bd", 70, 13, (0.011, 0.007, 0.005))


PIZZAS = dict(margherita=margherita, pepperoni=pepperoni, mushroom=mushroom, **{
    "hot-honey": hot_honey, "marinara": marinara, "four-cheese": four_cheese, "prawn": prawn, "bulgogi": bulgogi})

# extra toppings: rendered alone over an invisible, shadow-catching pizza so they can be laid over any of the above
LAYERS = {
    "mozzarella": lambda b, r: P.place(b, P.cheese_blob(), scatter(r, 8, 0.58, 0.34), r, lift=0.02, tilt=0.04, scale=(0.75, 1.0)),
    "pepperoni": lambda b, r: P.place(b, P.pepperoni(), scatter(r, 9, 0.60, 0.36), r, lift=0.03, tilt=0.12),
    "mushroom": lambda b, r: P.place(b, P.mushroom(), scatter(r, 9, 0.60, 0.34), r, lift=0.035, tilt=0.16, scale=(0.95, 1.1)),
    "olives": lambda b, r: P.place(b, P.olives(), scatter(r, 17, 0.64, 0.23), r, lift=0.03, tilt=0.3, scale=(0.95, 1.15)),
    "onion": lambda b, r: P.place(b, P.onion(), scatter(r, 13, 0.60, 0.27), r, lift=0.03, tilt=0.2, scale=(0.9, 1.15)),
    "peppers": lambda b, r: P.place(b, P.pepper(), scatter(r, 14, 0.60, 0.26), r, lift=0.03, tilt=0.2, scale=(0.9, 1.1)),
    "corn": lambda b, r: P.place(b, P.corn(), scatter(r, 60, 0.66, 0.10), r, lift=0.045, tilt=0.4),
    "chilli": lambda b, r: P.place(b, P.chilli(), scatter(r, 20, 0.64, 0.21), r, lift=0.04, tilt=0.3, scale=(1.0, 1.25)),
    "pineapple": lambda b, r: P.place(b, P.pineapple(), scatter(r, 11, 0.60, 0.30), r, lift=0.03, tilt=0.15, scale=(0.95, 1.1)),
    "prawn": lambda b, r: P.place(b, P.prawn(), scatter(r, 6, 0.54, 0.42), r, lift=0.02, tilt=0.1, scale=(1.15, 1.3)),
    "beef": lambda b, r: P.place(b, P.beef(), scatter(r, 11, 0.58, 0.31), r, lift=0.03, tilt=0.2, scale=(0.95, 1.15)),
    "rocket": lambda b, r: P.place(b, P.rocket(), scatter(r, 13, 0.52, 0.22), r, lift=0.03, tilt=0.25, scale=(0.85, 1.1)),
}


def layer(name):
    b = P.Base(seed=1, cheese=0.2)
    LAYERS[name](b, _rng(40 + sum(map(ord, name)) % 17))
    b.object.is_shadow_catcher = True


# topping thumbnails for the option list
def topping(name):
    """A small pile of one ingredient, seen close up."""
    r = _rng(3)

    class Flat:
        @staticmethod
        def height(x, y):
            return 0.02 + 0.05 * max(0, 1 - math.hypot(x, y) / 0.22)

    protos = dict(mozzarella=P.cheese_blob, pepperoni=P.pepperoni, mushroom=P.mushroom, olives=P.olives, onion=P.onion,
                  peppers=P.pepper, corn=P.corn, chilli=P.chilli, pineapple=P.pineapple, prawn=P.prawn, beef=P.beef,
                  rocket=P.rocket)[name]()
    count, spread, gap = dict(mozzarella=(3, .13, .13), pepperoni=(4, .13, .13), mushroom=(4, .14, .15), olives=(9, .17, .085),
                              onion=(6, .12, .09), peppers=(6, .13, .10), corn=(34, .16, .042), chilli=(10, .17, .08),
                              pineapple=(4, .13, .15), prawn=(3, .13, .20), beef=(5, .12, .11), rocket=(6, .10, .08))[name]
    P.place(Flat, protos, scatter(r, count, spread, gap), r, tilt=0.10, stack=dict(pepperoni=0.026, mozzarella=0.03, mushroom=0.022, pineapple=0.02, beef=0.03).get(name, 0.004))
    return dict(elevation=58, width=0.88 if name == "rocket" else 0.62, target=(0, 0, 0.04))
