"""Check actual font assignments in a single-page, vector A4 join screen proof."""
import argparse
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET


def check(proof: Path):
    xml = subprocess.check_output([
        'pdftohtml', '-xml', '-i', '-stdout', '-hidden', str(proof),
    ])
    page, = ET.fromstring(xml).findall('page')
    fonts = {f.attrib['id']: f.attrib['family'].split('+')[-1].replace(' ', '')
             for f in page.findall('fontspec')}
    # Chromium splits a command into words and sometimes separates the first glyph.
    # Merge adjacent runs only on the same baseline and with the same rendered font.
    lines = []
    for run in page.findall('text'):
        content = ''.join(run.itertext())
        if not content.strip():
            continue
        family = fonts[run.attrib['font']]
        top, left, width = (int(run.attrib[k]) for k in ('top', 'left', 'width'))
        if lines and (top, family) == lines[-1][:2] and -2 <= left - lines[-1][2] <= 12:
            _, _, end, prefix = lines.pop()
            content = prefix + (' ' if left - end > 2 else '') + content
        lines.append((top, family, left + width, content))
    seen = set()
    for _, family, _, text in lines:
        for marker, expected in [('sudo stratad join', 'IBMPlexMono'),
                                 ('--token', 'IBMPlexMono'), ('--disk', 'IBMPlexMono'),
                                 ('/dev/', 'IBMPlexMono'), ('Join command', 'Inter'),
                                 ('Add node', 'Inter')]:
            if marker in text:
                if not family.startswith(expected):
                    raise SystemExit(f'{marker} expected {expected}, rendered with {family}')
                seen.add(marker)
    if len(seen) != 6:
        raise SystemExit('Missing join text. Use the individual vector proof with selectable text.')
    print('Verified IBM Plex Mono on join command, flags and device paths and Inter on labels.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('proof', type=Path)
    check(parser.parse_args().proof)
