"""Dump layouts from NTF307/seed's seedfinder.py as JSON, for use as a test oracle.

    python -I tools/seedfinder_oracle.py path/to/seedfinder.py seeds.json out.json

seedfinder.py is not part of this project (it has no license); this script loads it
from a separate checkout. seeds.json is a JSON list of seed strings.
"""
import importlib.util
import json
import sys


def main():
    module_path, seeds_path, out_path = sys.argv[1:4]
    spec = importlib.util.spec_from_file_location("seedfinder", module_path)
    sf = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(sf)

    with open(seeds_path, encoding="utf-8") as f:
        seeds = json.load(f)

    out = []
    for seed in seeds:
        lay = sf.Layout(seed)
        tiles = sorted([x, y, name] for (x, y), name in lay.tiles.items())
        out.append({"seed": seed, "key2": lay.key2, "tiles": tiles})

    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f)


if __name__ == "__main__":
    main()
