"""Build 2-by-2 sheets, starting each MVP on its own sheet."""
from pathlib import Path
import re
import subprocess
import tempfile

guides = Path(__file__).resolve().parents[1] / 'guides'
name = 'nephos-ui-contact-sheets'
pages = subprocess.check_output(['pdftotext', '-layout', 'nephos-ui.pdf', '-'],
                                cwd=guides, text=True).rstrip().split('\f')
sections = [(int(match[1]), i) for i, page in enumerate(pages, 1)
            if (match := re.match(r'\s*NEPHOS\s*/\s*MVP\s+([123])\b', page))]
if sorted(set(stage for stage, _ in sections)) != [1, 2, 3] or sections != sorted(sections):
    raise ValueError('Check the MVP headings in the guide')
starts = [1, *(next(i for stage, i in sections if stage == n) for n in (2, 3)), len(pages)+1]
with tempfile.TemporaryDirectory() as tmp:
    for n in (1, 2, 3, 0):
        stages = [n] if n else [1, 2, 3]
        job = name + (f'-mvp{n}' if n else '')
        ranges = ''.join(r'\sheets{%d}{%d}{%d}' % (s, starts[s-1], starts[s]-1) for s in stages)
        command = r'\def\ranges{%s}\def\edition{%s}\input{%s.tex}' % (ranges, f'MVP {n}' if n else 'All MVPs', name)
        subprocess.run(['pdflatex', '-halt-on-error', '-interaction=nonstopmode',
                        '-output-directory='+tmp, '-jobname='+job, command], cwd=guides, check=True)
        pdf = Path(tmp) / (job+'.pdf')
        info = subprocess.check_output(['pdfinfo', pdf], text=True)
        expected = sum((starts[s]-starts[s-1]+3)//4 for s in stages)
        if int(re.search(r'Pages:\s+(\d+)', info)[1]) != expected:
            raise ValueError('Unexpected page count for '+job)
        (guides / pdf.name).write_bytes(pdf.read_bytes())
