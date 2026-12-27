"""Extract searchable screen text and flow edges from the editable draw.io exports."""
from collections import defaultdict
from html import unescape
from pathlib import Path
import argparse
import re
import xml.etree.ElementTree as ET

DESIGN = Path(__file__).resolve().parents[2] / 'docs/design'

def text(cell):
    raw = re.sub(r'<(?:br|/div|/p)\b[^>]*>', ' · ', cell.get('value',''), flags=re.I)
    plain = unescape(re.sub('<[^>]*>', '', raw))
    return ' '.join(plain.split()).strip(' ·').replace('|',r'\|').replace('<','&lt;')

NODE_TABS = {'A5': 'Overview', 'A75': 'Workloads', 'A76': 'Storage', 'A77': 'Activity'}

def flows(source, flow_draft=None):
    links = defaultdict(set)
    lines = ['# MVP 1 user flows', '', 'Each row follows one arrow from the source diagram. A dash indicates an unlabeled connection.']
    for number, page in enumerate(ET.parse(source).findall('diagram'),1):
        image, = (DESIGN/'flows').glob(f'{number:02}-*.png')
        lines.extend(['', f'## Flow {number}', '', f"[{page.get('name')}]({image.name})", ''])
        if number == 7:
            lines.extend(['Open a node from A1 or A3. Switching tabs keeps the node selected. '
                          'Workloads and storage span projects and are read-only. '
                          'A6 keeps the A5 Overview, range, allocations and six charts. Show an outage banner and leave gaps for missing samples.', '',
                          ' · '.join(f'[{name}](../screens/admin/README.md#{code.lower()})'
                                     for code, name in NODE_TABS.items()), ''])
            for code in NODE_TABS:
                links[code].add(number)
        nodes = {c.get('id'):text(c) for c in page.iter('mxCell')}
        lines.extend(['From | Label | To', '---|---|---'])
        for cell in page.iter('mxCell'):
            if cell.get('edge')!='1': continue
            if not cell.get('source') and not cell.get('target'): continue  # legend samples
            left = nodes[cell.get('source')]
            right = nodes[cell.get('target')]
            lines.append(f"{left} | {text(cell) or '—'} | {right}")
            for code in re.findall(r'\b[A-Z]\d+\b',left+' '+right):
                links[code].add(number)
    # The reviewed flow index also contains manual branches, tab links and a naming diagram.
    # Write the raw edge list separately so a regeneration cannot erase that material.
    if flow_draft is not None:
        if flow_draft.resolve() == (DESIGN/'flows/README.md').resolve():
            raise ValueError('Choose a draft path separate from the reviewed flow index')
        flow_draft.write_text('\n'.join(lines)+'\n')
    return links

def boards(source):
    for page in ET.parse(source).findall('diagram'):
        cells=[]
        frames=set()
        labels=[]
        for cell in page.findall("mxGraphModel/root/mxCell[@parent='1']"):
            geo=cell.find('mxGeometry')
            if geo is None: continue
            x,y,w,h=(float(geo.get(key,0)) for key in ('x','y','width','height'))
            if abs(w-1440)<1 and abs(h-900)<1:
                frames.add((x,y))
            value=text(cell)
            if not value: continue
            cells.append((x+w/2,y+h/2,value))
            if abs(w-1440)<10 and re.match(r'^[A-Z]\d+ ',value):
                labels.append((x,y,value))
        for x,y in sorted(frames):
            titles=[(y-ty,value) for tx,ty,value in labels if abs(tx-x)<5 and 0<=y-ty<=120]
            if not titles: continue
            code,title=min(titles)[1].split(' ',1)
            values=[value for cx,cy,value in cells if x-2<=cx<=x+1442 and y-2<=cy<=y+902]
            yield code,title,list(dict.fromkeys(values))

def screen_notes(path):
    """Keep hand-written guidance alongside regenerated screen text."""
    if not path.exists():
        return {}
    notes = {}
    for section in path.read_text().split('\n## ')[1:]:
        code, _, body = section.partition('\n')
        # The image link comes first, then optional editorial sections,
        # the single transcript paragraph and any visual guidance.
        blocks = body.strip().split('\n\n')[1:]
        after = [block for block in blocks if block.startswith('**Visual guidance**')]
        before = [block for block in blocks if block not in after][:-1]
        notes['## '+code] = ('\n\n'.join(before), after)
    return notes

def generate(source, flow_draft=None):
    links=flows(source/'nephos-user-flow-mvp1.drawio', flow_draft)
    images={p.name.split('-')[0]:p for p in (DESIGN/'screens').glob('*/*.png')}
    rows=defaultdict(list)
    for code,title,values in boards(source/'nephos-ui-hifi-mvp1.drawio'):
        image=images.pop(code)
        navigation=' · '.join(f'[Flow {i}](../../flows/README.md#flow-{i})' for i in sorted(links[code]))
        if code in NODE_TABS:
            navigation += ' · ' + ' · '.join(f'[{name}](#{key.lower()})' for key, name in NODE_TABS.items())
        order = (5, list(NODE_TABS).index(code)) if code in NODE_TABS else (int(code[1:]), 0)
        rows[image.parent].append((order,f'## {code}',f'[{title}]({image.name})',navigation,' · '.join(values)))
    if images: raise ValueError(f'Unmatched screens: {list(images)}')
    for directory, entries in rows.items():
        lines=['# '+directory.name.title(),'','Text extracted from design cells, including sample data and background layers. Check the linked image for visibility, position, state and icons.']
        if directory.name == 'account':
            lines.extend(['', '[Project sharing guide and contact sheet](project-sharing.pdf) · '
                          '[Editable screens](project-sharing.drawio) · [Guide source](project-sharing.tex)'])
        path = directory/'README.md'
        notes = screen_notes(path)
        for _,heading,image,nav,content in sorted(entries):
            before, after = notes.get(heading, ('', []))
            lines.extend(['',heading,'',image+(' · '+nav if nav else '')])
            if before:
                lines.extend(['', before])
            lines.extend(['', content])
            for note in after:
                lines.extend(['', note])
        path.write_text('\n'.join(lines)+'\n')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path,help='Directory containing both MVP 1 draw.io files')
    parser.add_argument('--flow-draft', type=Path, help='Optional path for the raw diagram transcript')
    args = parser.parse_args()
    generate(args.source, args.flow_draft)
