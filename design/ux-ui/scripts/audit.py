#!/usr/bin/env python3
"""Index source frames, check published copies and collect static review evidence."""
import argparse
import csv
import re
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

import yaml
from PIL import Image

from review_cases import CASES
from export_screens import BASE, CODE_RE, parse_geom

DOC = BASE.parents[1] / 'nephos-platform/docs/design'
TABS = 'G11 O1 C11 S3 N3 N7 M2.10 M2.13 M3.7 M3.10'.split()
# Only positive evidence. A backdrop can supply a match, and absence proves nothing.
CUES = {
    2: 'saving|loading|progress|started|created|copied|pending',
    3: 'loading|progress|queued|pending|in progress|[0-9]+%',
    4: 'unavailable|out of date|last updated|retry|try again',
    5: 'running|stopped|unknown|queued|pending|failed|creating|deleting',
    6: 'keep working|background|track|view operation|operations',
    7: 'try again|retry|request id|fix|choose another|check the',
    8: 'advanced|more|optional|custom|show details',
    9: 'automatic|default|suggested|any node',
    10: 'rows per page|clear filters|selected|sort by',
    11: 'confirm|can.t be undone|cannot be undone|type .* to|permanent',
    12: 'unsaved|discard|keep editing|save changes|clear filters',
    14: 'toast|keep working|dismiss',
    15: 'activity|audit|events|operations|logs|history',
    17: 'rows per page|next page|load more|show more',
}


def luminance(rgb):
    def linear(c):
        v = c / 255
        return v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
    return sum(linear(c) * k for c, k in zip(rgb, (.2126, .7152, .0722)))


def panel_insets(cells):
    """Check nested full-width panels against the F2 inner gutter."""
    panels = []
    for x, y, w, h, cell in cells:
        style = cell.get('style', '')
        if not cell.get('value') and 'arcSize=12;' in style and (
            'strokeColor=#E2E5EA;' in style or 'strokeColor=#2E3135;' in style
        ):
            panels.append((x, y, w, h))
    for x, y, w, h in panels:
        for a, b, width, height in panels:
            if a == x + 16 and width == w - 32 and y < b < y + h:
                gap = y + h - (b + height)
                if gap < 16:
                    yield f'nested panel at {a:g},{b:g} has {gap:g}px bottom inset'


def inspect_frame(image, cells):
    flags = Counter(panel_insets(cells))
    worst = (99, '')
    with Image.open(image) as png:
        rgb = png.convert('RGB')
    if rgb.size not in ((1444, 904), (1440, 900)):
        flags[f'{rgb.width}×{rgb.height}'] += 1
    # A modal scrim dims an inert background. Check its base design separately.
    # Still check the bounds and family of every label, including obscured layers.
    scrims = []
    for x, y, w, h, cell in reversed(cells):
        if not cell.get('value'):
            if 'opacity=' in cell.get('style', '') and w >= 1440 and h >= 852:
                scrims.append((x, y, w, h))
            continue
        if min(x, y) < -1 or x+w > 1441 or y+h > 901:
            flags['bounds'] += 1
        style = dict(part.split('=', 1) for part in cell.get('style', '').split(';') if '=' in part)
        if style.get('fontFamily') not in ('Inter', 'IBM Plex Mono'):
            flags['font'] += 1
        if any(a <= x and b <= y and x+w <= a+width and y+h <= b+height
               for a, b, width, height in scrims):
            continue
        color = style.get('fontColor', '')
        if not re.fullmatch('#[0-9a-fA-F]{6}', color):
            continue
        fg = tuple(bytes.fromhex(color[1:]))
        # Require actual ink in the matching PNG and a dominant local background.
        inset = 0 if rgb.size == (1440, 900) else 2
        box = tuple(round(n+inset) for n in (x, y, x+w, y+h))
        patch = rgb.crop(box)
        colors = patch.getcolors(4096)
        if not colors or dict((c,n) for n,c in colors).get(fg,0) < 3:
            continue
        count, bg = max(colors)
        if count < .55 * patch.width * patch.height or bg == fg:
            continue
        low, high = sorted(map(luminance, (fg, bg)))
        size = float(style.get('fontSize', 12))
        large = size >= 24 or (size >= 19 and style.get('fontStyle') == '1')
        ratio = (high+.05)/(low+.05)
        if ratio < (3 if large else 4.5):
            worst = min(worst, (ratio, f'{ratio:.2f} at {x:.0f},{y:.0f}'))
            flags['contrast'] += 1
    summary = ', '.join(f'{k} ×{v}' if v > 1 else k for k,v in flags.items())
    return summary + (f' ({worst[1]})' if worst[1] else '')


def frames(source):
    for page in ET.parse(source).findall('diagram'):
        cells = []
        origins = set()
        labels = {}
        for cell in page.findall("mxGraphModel/root/mxCell[@parent='1']"):
            geom = parse_geom(cell)
            if not geom:
                continue
            x,y,w,h = geom
            if (w,h) == (1440,900):
                origins.add((x,y))
            value = ' '.join(cell.get('value','').split())
            style = cell.get('style', '')
            scrim = (w >= 1440 and h >= 852 and 'fillColor=#0B1220;' in style
                     and 'opacity=' in style)
            if not value and not scrim and 'arcSize=12;' not in style:
                continue
            cells.append((x,y,w,h,cell))
            title = CODE_RE.match(value)
            if title and abs(w-1440)<10:
                labels[x,y] = title[1]
        for x,y in sorted(origins, key=lambda p: p[::-1]):
            if source.name == 'rename.drawio':
                code = 'rename-'+page.get('id')
            else:
                code = min((y-b,k) for (a,b),k in labels.items()
                           if abs(a-x)<5 and 0<=y-b<=120)[1]
            yield code, [(a-x,b-y,w,h,c) for a,b,w,h,c in cells
                         if x<=a+w/2<=x+1440 and y<=b+h/2<=y+900]


def check_copy(path, required):
    matches = list(DOC.rglob(path.name))
    if required and not matches:
        raise ValueError(f'Missing published copy of {path}')
    for match in matches:
        if match.read_bytes() != path.read_bytes():
            raise ValueError(f'Divergent copies of {path}')
    return matches[0] if matches else None


def contracts():
    api = DOC.parents[1] / 'api'
    with (api / 'src/hifi-screens.tsv').open() as f:
        stages = {row['code']: 'mvp'+row['mvp'] for row in csv.DictReader(f, delimiter='\t')}
    operations = defaultdict(list)
    checks = defaultdict(set)
    spec = yaml.safe_load((api / 'nephos-api.yaml').read_text())
    for route in spec['paths'].values():
        for method, op in route.items():
            if isinstance(op, dict) and 'operationId' in op:
                for code in op.get('x-ui', []):
                    operations[code].append(op['operationId'])
                    if method == 'delete':
                        checks[code].add('DELETE')
                    for status in ('202', '412'):
                        if status in op['responses']:
                            checks[code].add(status)
    return stages, operations, checks


def transition_refs():
    source = (DOC / 'flows/transitions.md').read_text()
    section = source.split('## Shared tab views', 1)[1].split('\n## ', 1)[0]
    tabs = set(re.findall(r'^\| \[?([A-Z]\d+(?:\.\d+)?)\b', section, re.M))
    missing = set(TABS) - tabs
    if missing:
        raise ValueError(f'Missing shared tab contracts for {sorted(missing)}')
    owners = {}
    for line in source.split('## Flow inheritance', 1)[1].splitlines():
        if not line.startswith(('| MVP ', '| Rename ')):
            continue
        _, _, codes, owner, _ = line.split('|')
        label, target = owner.strip()[1:-1].split('](')
        if target.startswith('#'):
            target = 'transitions.md' + target
        for code in codes.strip().split(', '):
            if code in owners:
                raise ValueError(f'Multiple flow owners for {code}')
            owners[code] = f'[{label}](../flows/{target})'
    return owners, tabs


def report(*, strict=False):
    owners, tabs = transition_refs()
    cases = CASES.copy()
    stages, operations, checks = contracts()
    icons = list((BASE/'icons/svg').glob('*.svg'))
    published_icons = (DOC.parents[1]/'brand/services').glob('*.svg')
    if not icons or {p.name for p in icons} != {p.name for p in published_icons}:
        raise ValueError('Service icon inventory differs from the design kit')
    for icon in icons:
        published = DOC.parents[1]/'brand/services'/icon.name
        if published.read_bytes() != icon.read_bytes():
            raise ValueError(f'Divergent service icon {icon.name}')
        ET.parse(icon)
    rows = ['<!-- Generated by design/ux-ui/scripts/audit.py. -->', '', '# Screen evidence', '',
            '[Rules and findings](review.md) · [How to interpret the columns](README.md#reading-the-inventory)', '']
    index = ['<!-- Generated by scripts/audit.py. -->', '', '# Source and export library', '',
             '[Review findings](../../../nephos-platform/docs/design/ux/review.md) · [Editing guide](../README.md)', '']
    for stage in ['mvp1','mvp2','mvp3','naming']:
        folder = BASE / stage
        name = stage.upper() if stage != 'naming' else 'Rename drawers'
        source = folder / ('rename.drawio' if stage=='naming' else f'nephos-ui-hifi-{stage}.drawio')
        rows.extend(['## '+name,'','Reference | Case | Flow | OpenAPI operations | API checks | Text cues by rule | Review flags','---|---|---|---|---|---|---'])
        index.extend([f'## [{name}](../{source.relative_to(BASE)})',''])
        edges = {}
        if stage != 'naming':
            flow = folder / f'nephos-user-flow-{stage}.drawio'
            index.extend([f'[Flow source](../{flow.relative_to(BASE)})',''])
            for i,page in enumerate(ET.parse(flow).findall('diagram'),1):
                path, = (folder/'flows').glob(f'{i:02}-*.png')
                check_copy(path, stage=='mvp1')
                nodes = {c.get('id'):c.get('value','') for c in page.iter('mxCell')}
                ends = [nodes[c.get(k)] for c in page.iter('mxCell') if c.get('edge')=='1'
                        and (c.get('source') or c.get('target')) for k in ('source','target')]
                edges[i] = set(re.findall(r'\b(?:M[23]\.\d+|[A-Z]\d+)\b',' '.join(ends)))
                index.append(f'- [{path.stem}](../{path.relative_to(BASE)}) · {len(ends)//2} transitions')
            index.append('')
        images = {p.stem if stage=='naming' else p.name.split('-')[0]:p
                  for p in folder.glob('rename-*.png' if stage=='naming' else 'screens/*.png')}
        if len(images) != len(list(folder.rglob('*.png'))) - len(edges):
            raise ValueError(f'Duplicate or unindexed images in {stage}')
        for code,cells in frames(source):
            if not code.startswith(('P','F','I','D','rename-')) and stages.pop(code) != stage:
                raise ValueError(f'Wrong milestone for {code}')
            path = images.pop(code)
            copy = check_copy(path, stage in ('mvp1','naming'))
            label = code + ' ' + path.stem[len(code)+1:].replace('-', ' ') if stage != 'naming' else code
            index.append(f'- [{label}](../{path.relative_to(BASE)})')
            link = f'[{label}](../{copy.relative_to(DOC)})' if copy else label
            cues = ' '.join(str(i) for i,p in CUES.items() if any(
                re.search(r'\b(?:'+p+r')', c.get('value',''), re.I) for *_,c in cells))
            refs = ', '.join(str(i) for i,ids in edges.items() if code in ids)
            flags = [inspect_frame(path, cells)]
            if strict and flags[0]:
                raise ValueError(f'{code} needs visual review: {flags[0]}')
            if not refs:
                if code not in owners:
                    raise ValueError(f'No flow or inherited state for {code}')
                refs = owners.pop(code)
            if code in tabs:
                refs += ' · [Tabs](../flows/transitions.md#shared-tab-views)'
            rows.append(' | '.join([
                link, cases.pop(code), refs or '—', ', '.join(operations.get(code, [])) or '—',
                ', '.join(sorted(checks[code])) or '—', cues or '—',
                ', '.join(filter(None, flags)) or '—',
            ]))
        if images:
            raise ValueError(f'Unmatched exports {images}')
        rows.append('')
        index.append('')
    if owners:
        raise ValueError(f'Unneeded inheritance entries {sorted(owners)}')
    if cases:
        raise ValueError(f'Unmatched review cases {cases}')
    if stages:
        raise ValueError(f'Missing registered screens {stages}')
    check_copy(BASE/'naming/index.html', True)
    check_copy(BASE/'naming/rename.drawio', True)
    check_copy(BASE/'guides/resource-names.pdf', True)
    return {DOC/'ux/inventory.md':'\n'.join(rows), BASE/'review/README.md':'\n'.join(index)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    for path,content in report(strict=args.check).items():
        if args.check:
            if path.read_text() != content:
                raise SystemExit(f'Stale review index: {path}')
        else:
            path.parent.mkdir(exist_ok=True)
            path.write_text(content)
