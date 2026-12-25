"""Bake the first-pass screen results into /listen (section "Screened so far").

Reads one or more stage-1 reports written by run_survey.py (results/*.json under the
staging root) and writes:

    site/listen/screen/screen.json          per-star rows + totals the page renders
    site/listen/screen/figures/<id>.webp    each candidate's ON-vs-OFF waterfall, shrunk

A candidate whose cadence verdict is PASSES is a would-be survivor: its frequency, drift
and figure are withheld here (shown as "held for review"), the same rule as Plan A.

    python scripts/bake_screen.py <report.json> [<report.json> ...]
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "site" / "listen" / "screen"
FIG_DIR = OUT_DIR / "figures"
HELD = {"PASSES"}
FIG_WIDTH = 900

# Plain-words meaning of each verdict, for the page legend and row titles.
VERDICTS = {
    "PASSES": "on in every ON scan, absent from every OFF: held for review",
    "PARTIAL": "in some ON scans but not all, and no OFF: fades in and out, so not a steady beacon",
    "ONE-OFF": "seen in one ON scan only, never again: a transient, not a beacon",
    "INCOMPLETE": "the cadence was missing scans, so the test couldn't finish",
    "NOT-RECOVERED": "the follow-up couldn't find it again in the ON scans",
    "RFI": "also present when the telescope looked away: local interference",
    "UNTESTED": "no OFF scans in this cadence, so it can't be tested",
}


def band(freq_mhz: float) -> str:
    if freq_mhz < 2000:
        return "L"
    if freq_mhz < 4000:
        return "S"
    return "C+"


def shrink(src: Path, dst: Path):
    """Write a smaller webp of src; return its (width, height), or None if it can't."""
    try:
        from PIL import Image
    except ImportError:
        return None
    if not src.is_file():
        return None
    im = Image.open(src).convert("RGB")
    if im.width > FIG_WIDTH:
        im = im.resize((FIG_WIDTH, round(im.height * FIG_WIDTH / im.width)), Image.LANCZOS)
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, "WEBP", quality=72, method=6)
    return im.size


def star_row(cad: dict, source: str) -> dict:
    hdr = cad.get("header") or {}
    fch1 = hdr.get("fch1_mhz") or hdr.get("fch1")
    cands = []
    for i, c in enumerate(cad.get("candidates", []), 1):
        verdict = c.get("cadence_verdict", "UNTESTED")
        row = {"rank": i, "verdict": verdict, "detail": c.get("cadence_detail", ""),
               "kind": c.get("classification", "")}
        if verdict in HELD:
            row["held"] = True
        else:
            row.update(freq_mhz=round(c["peak_freq_mhz"], 4),
                       drift_hz_s=round(c.get("drift_rate_hz_s", 0.0), 2),
                       weirdness=round(c.get("total_weirdness_score", 0.0), 1))
            src = Path(c.get("plot_path", ""))
            fig = f"{cad['cadence_id']}_r{i:02d}.webp"
            size = shrink(src, FIG_DIR / fig)
            if size:
                row["fig"] = f"screen/figures/{fig}"
                row["fig_w"], row["fig_h"] = size
        cands.append(row)
    freqs = [c["peak_freq_mhz"] for c in cad.get("candidates", [])] or [fch1 or 0]
    return {
        "id": cad["cadence_id"],
        "name": cad.get("target_name", cad["cadence_id"]),
        "set": source,
        "band": band(sum(freqs) / len(freqs)),
        "mjd": round((cad.get("header") or {}).get("tstart_mjd", 0), 3) or None,
        "scans": len((cad.get("cadence_check") or {}).get("scans", [])) or None,
        "streamed_mb": round(cad.get("raw_bytes_processed_mb", 0.0)),
        "channels": cad.get("n_channels_evaluated"),
        "rfi_vetoed_tiles": cad.get("rfi_vetoed_tiles"),
        "verdicts": dict(Counter(c["verdict"] for c in cands)),
        "candidates": cands,
    }


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("reports", nargs="+")
    a = ap.parse_args(argv)

    rows, benches, seen = [], [], set()
    for rp in a.reports:
        rep = json.load(open(rp))
        source = "pilot" if Path(rp).name == "survey_report.json" else "open-archive sample"
        benches.append({"report": Path(rp).name, "generated_at": rep.get("generated_at"),
                        "synthetic_benchmark": (rep.get("benchmark") or {}).get("passed"),
                        "cadence_benchmark": (rep.get("cadence_benchmark") or {}).get("passed")})
        for cad in rep["cadences"]:
            if cad["cadence_id"] in seen:
                continue
            seen.add(cad["cadence_id"])
            rows.append(star_row(cad, source))

    tot = Counter()
    for r in rows:
        tot.update(r["verdicts"])
    out = {
        "baked_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "engine": "stage-1 screen (weirdness engine + ON/OFF cadence test), not the calibrated Plan A ladder",
        "stars": len(rows),
        "candidates": sum(len(r["candidates"]) for r in rows),
        "streamed_gb": round(sum(r["streamed_mb"] for r in rows) / 1024, 1),
        "channels": sum(r["channels"] or 0 for r in rows),
        "verdict_totals": dict(tot),
        "held_for_review": tot.get("PASSES", 0),
        "verdict_meaning": VERDICTS,
        "benchmarks": benches,
        "rows": rows,
    }
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "screen.json").write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    print(f"baked {out['stars']} stars, {out['candidates']} candidates, "
          f"{out['streamed_gb']} GB streamed; verdicts {dict(tot)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
