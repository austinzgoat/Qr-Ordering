"""Render menu images: python build.py OUT_DIR [--size N] [--samples N] name ...

Names are `pizza/margherita`, `layer/olives`, `topping/olives`, `dish/tiramisu`, `scene/dine-in`. No names renders everything.
"""
import argparse, pathlib, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import dishes_pizza as DP
import kit
from dishes_other import DISHES
from scenes import SCENES


def everything():
    return ([f"pizza/{n}" for n in DP.PIZZAS] + [f"layer/{n}" for n in DP.LAYERS]
            + [f"topping/{n}" for n in DP.LAYERS] + [f"dish/{n}" for n in DISHES] + [f"scene/{n}" for n in SCENES])


def build(name):
    kind, item = name.split("/")
    if kind == "pizza":
        DP.PIZZAS[item]()
        kit.studio(**DP.FRAME)
    elif kind == "layer":
        DP.layer(item)
        kit.studio(**DP.FRAME, ground=False)
    elif kind == "topping":
        kit.studio(**DP.topping(item))
    else:
        kit.studio(**(DISHES if kind == "dish" else SCENES)[item]())


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("out", type=pathlib.Path)
    ap.add_argument("names", nargs="*")
    ap.add_argument("--size", type=int, default=960)
    ap.add_argument("--samples", type=int, default=96)
    ap.add_argument("--threads", type=int, default=0)
    args = ap.parse_args()
    for name in args.names or everything():
        started = time.time()
        kit.reset()
        if args.threads:
            kit.limit_threads(args.threads)
        build(name)
        target = args.out / f"{name}.png"
        target.parent.mkdir(parents=True, exist_ok=True)
        kit.render(target.resolve(), args.size, args.samples)
        print(f"{name} {time.time() - started:.0f}s", flush=True)
