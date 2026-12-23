#!/usr/bin/env python3
"""Split each 1440x900 screen from mvp{1,2,3}/nephos-ui-hifi-mvp*.drawio
and export it to mvp{1,2,3}/screens/<code>-<slug>.png using draw.io CLI.

Usage:
  python3 design/ux-ui/scripts/export_screens.py             # all boards (incl. P/F/I/D)
  python3 design/ux-ui/scripts/export_screens.py --mvp mvp3  # only MVP 3
  python3 design/ux-ui/scripts/export_screens.py --dry-run   # list matches without exporting
"""
import argparse
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

DRAWIO = "/Applications/draw.io.app/Contents/MacOS/draw.io"
BASE = Path(__file__).resolve().parent.parent
CODE_RE = re.compile(r"^(M[23]\.\d+|[A-Z]\d+)\s+(.+)$")


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "screen"


def parse_geom(cell):
    g = cell.find("mxGeometry")
    if g is None:
        return None
    try:
        return (
            float(g.get("x", 0)),
            float(g.get("y", 0)),
            float(g.get("width", 0)),
            float(g.get("height", 0)),
        )
    except ValueError:
        return None


def export_mvp(mvp: str, dry_run: bool = False) -> int:
    src = BASE / mvp / f"nephos-ui-hifi-{mvp}.drawio"
    out_dir = BASE / mvp / "screens"
    if not dry_run:
        out_dir.mkdir(parents=True, exist_ok=True)
    root = ET.parse(src).getroot()
    count = 0

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        for diagram in root.findall("diagram"):
            gm = diagram.find("mxGraphModel")
            if gm is None:
                continue
            cells_root = gm.find("root")
            if cells_root is None:
                continue
            top_cells = [c for c in cells_root.findall("mxCell") if c.get("parent") == "1"]

            # Deduplicate 1440x900 frames by (x, y) so modal backdrops collapse onto their screen
            seen_xy = set()
            frames = []
            titles = []
            for c in top_cells:
                geom = parse_geom(c)
                if not geom:
                    continue
                x, y, w, h = geom
                if abs(w - 1440) < 1 and abs(h - 900) < 1:
                    key = (round(x), round(y))
                    if key not in seen_xy:
                        seen_xy.add(key)
                        frames.append((x, y, w, h))
                val = re.sub(r"\s+", " ", (c.get("value") or "").replace("\xa0", " ")).strip()
                m = CODE_RE.match(val)
                if m and abs(w - 1440) < 10:
                    titles.append((x, y, m.group(1), m.group(2)))

            for fx, fy, fw, fh in frames:
                best = min(
                    (t for t in titles if abs(t[0] - fx) < 5 and 0 <= fy - t[1] <= 120),
                    key=lambda t: fy - t[1],
                    default=None,
                )
                if not best:
                    continue
                _, _, code, title = best
                out_png = out_dir / f"{code}-{slugify(title)}.png"
                count += 1
                if dry_run:
                    print(f"[{mvp}] {out_png.name}")
                    continue

                mxfile = ET.Element("mxfile")
                diag = ET.SubElement(mxfile, "diagram", {"id": code, "name": code})
                ngm = ET.SubElement(
                    diag,
                    "mxGraphModel",
                    {"page": "1", "pageWidth": "1440", "pageHeight": "900", "grid": "0"},
                )
                nroot = ET.SubElement(ngm, "root")
                ET.SubElement(nroot, "mxCell", {"id": "0"})
                ET.SubElement(nroot, "mxCell", {"id": "1", "parent": "0"})

                for c in top_cells:
                    geom = parse_geom(c)
                    if not geom:
                        continue
                    cx, cy, cw, ch = geom
                    mx, my = cx + cw / 2, cy + ch / 2
                    if fx - 2 <= mx <= fx + fw + 2 and fy - 2 <= my <= fy + fh + 2:
                        if re.search(r'\b[DHQAP]-\d+\b', c.get('value', '')):
                            raise ValueError(f"Internal reference in UI cell {c.get('id')}")
                        clone = ET.fromstring(ET.tostring(c))
                        ng = clone.find("mxGeometry")
                        ng.set("x", f"{cx - fx:g}")
                        ng.set("y", f"{cy - fy:g}")
                        nroot.append(clone)

                tmp_drawio = tmp_path / f"{code}.drawio"
                ET.ElementTree(mxfile).write(tmp_drawio, encoding="utf-8", xml_declaration=True)
                subprocess.run(
                    [DRAWIO, "--export", "--format", "png", "--crop", "--border", "0", "--output", str(out_png), str(tmp_drawio)],
                    check=True,
                )
                print(f"[{mvp}] {out_png.name}")

    return count


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mvp", choices=("mvp1", "mvp2", "mvp3"))
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    mvps = (args.mvp,) if args.mvp else ("mvp1", "mvp2", "mvp3")
    total = sum(export_mvp(m, dry_run=args.dry_run) for m in mvps)
    print(f"{'Matched' if args.dry_run else 'Exported'} {total} screens.")


if __name__ == "__main__":
    main()
