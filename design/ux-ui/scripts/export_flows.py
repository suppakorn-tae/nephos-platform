#!/usr/bin/env python3
"""Export every page of mvp{1,2,3}/nephos-user-flow-mvp*.drawio to PNG
under mvp{1,2,3}/flows/<index>-<slug>.png using draw.io CLI.

Usage:
  python3 design/ux-ui/scripts/export_flows.py
  python3 design/ux-ui/scripts/export_flows.py --mvp mvp3
  python3 design/ux-ui/scripts/export_flows.py --dry-run
"""
import argparse
import re
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

DRAWIO = "/Applications/draw.io.app/Contents/MacOS/draw.io"
BASE = Path(__file__).resolve().parent.parent


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "flow"


def export_mvp(mvp: str, dry_run: bool = False) -> int:
    src = BASE / mvp / f"nephos-user-flow-{mvp}.drawio"
    out_dir = BASE / mvp / "flows"
    if not dry_run:
        out_dir.mkdir(parents=True, exist_ok=True)
    root = ET.parse(src).getroot()
    diagrams = root.findall("diagram")

    for idx, diag in enumerate(diagrams):
        name = diag.get("name") or f"page-{idx + 1}"
        # Strip leading "1 · " style numbering so filenames aren't double-numbered
        clean = re.sub(r"^\d+\s*[·.-]\s*", "", name).strip()
        out_png = out_dir / f"{idx + 1:02d}-{slugify(clean)}.png"
        if dry_run:
            print(f"[{mvp}] {out_png.name}")
            continue

        subprocess.run(
            [
                DRAWIO,
                "--export",
                "--format", "png",
                "--page-index", str(idx + 1),
                "--crop",
                "--border", "16",
                "--output", str(out_png),
                str(src),
            ],
            check=True,
        )
        print(f"[{mvp}] {out_png.name}")

    return len(diagrams)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mvp", choices=("mvp1", "mvp2", "mvp3"))
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    mvps = (args.mvp,) if args.mvp else ("mvp1", "mvp2", "mvp3")
    total = sum(export_mvp(m, dry_run=args.dry_run) for m in mvps)
    print(f"{'Matched' if args.dry_run else 'Exported'} {total} flow pages.")


if __name__ == "__main__":
    main()
