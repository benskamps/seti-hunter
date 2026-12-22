"""Assemble GBT ABACAD cadences from the Breakthrough Listen open-data listing.

Reads a JSON listing from http://seti.berkeley.edu/opendata/api/query-files (GBT, HDF5),
keeps the mid-resolution products (*.gpuspec.0002.h5, ~230 MB), groups them by session
(file directory + compute-node prefix + MJD day), orders by scan number and finds runs of
six consecutive scans where scans 1, 3, 5 share one target and 2, 4, 6 are other targets.
Writes a catalog in the STAGE1_CADENCES shape that run_survey.py --catalog reads.

    python scripts/assemble_gbt_cadences.py listing.json out.json --n 20 --seed 7
"""
from __future__ import annotations

import argparse
import json
import random
import re
from collections import defaultdict

SCAN_RE = re.compile(r"guppi_(\d+)_(\d+)_(.+)_(\d{4})\.gpuspec\.0002\.h5$")


def norm(target: str) -> str:
    return target.upper().replace("_OFF", "")


def sessions(files):
    groups = defaultdict(list)
    for f in files:
        name = f["url"].rsplit("/", 1)[-1]
        m = SCAN_RE.search(name)
        if not m:
            continue
        mjd_day, _sec, _tgt, scan = m.groups()
        node = name.split("_guppi_")[0]
        key = (f["url"].rsplit("/", 1)[0], node, mjd_day)
        groups[key].append((int(scan), f))
    for key, rows in groups.items():
        rows.sort(key=lambda r: r[0])
        yield key, rows


def find_cadences(rows):
    out = []
    i = 0
    while i + 6 <= len(rows):
        win = rows[i:i + 6]
        scans = [r[0] for r in win]
        tg = [norm(r[1]["target"]) for r in win]
        consecutive = scans == list(range(scans[0], scans[0] + 6))
        on_same = tg[0] == tg[2] == tg[4]
        offs_differ = all(t != tg[0] for t in (tg[1], tg[3], tg[5]))
        if consecutive and on_same and offs_differ:
            out.append(win)
            i += 6
        else:
            i += 1
    return out


def to_entry(win):
    on = win[0][1]
    tgt = norm(on["target"])
    mjd = int(on["mjd"])
    scans = []
    for k, (scan, f) in enumerate(win):
        role = "ON" if k % 2 == 0 else "OFF"
        scans.append({
            "role": role,
            "label": f"{role}_{k // 2 + 1} ({f['target']}, Scan {scan:04d})",
            "url": f["url"],
            "size_mb": round(f["size"] / 2**20, 1),
        })
    return {
        "cadence_id": f"{tgt.lower()}_gbt_{mjd}_{win[0][0]:04d}",
        "name": f"{tgt} (GBT, MJD {mjd})",
        "category": "BL open data: nearby-star cadence (smattering)",
        "description": f"GBT ABACAD cadence on {tgt}, scans {win[0][0]:04d}-{win[-1][0]:04d}, "
                       f"centre {on['center_freq']:.0f} MHz, mid-res gpuspec.0002.",
        "cadence": "ABACAD",
        "known_rfi": [],
        "scans": scans,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("listing")
    ap.add_argument("out")
    ap.add_argument("--n", type=int, default=20)
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()

    files = [f for f in json.load(open(a.listing))["data"]
             if f.get("telescope") == "GBT" and f["url"].endswith("gpuspec.0002.h5")]
    by_target = {}
    for _key, rows in sessions(files):
        for win in find_cadences(rows):
            by_target.setdefault(norm(win[0][1]["target"]), win)  # one cadence per star

    rng = random.Random(a.seed)
    picks = rng.sample(sorted(by_target), min(a.n, len(by_target)))
    # spread across receivers/bands, then by name for a stable order
    entries = sorted((to_entry(by_target[t]) for t in picks), key=lambda e: e["cadence_id"])
    json.dump(entries, open(a.out, "w"), indent=1)
    total_gb = sum(s["size_mb"] for e in entries for s in e["scans"]) / 1024
    print(f"{len(by_target)} stars with a full ABACAD cadence; picked {len(entries)} "
          f"({total_gb:.1f} GB to stream)")
    for e in entries:
        print(" ", e["cadence_id"], "|", e["description"])


if __name__ == "__main__":
    main()
