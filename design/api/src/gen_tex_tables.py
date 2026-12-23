#!/usr/bin/env python3
"""Builds the generated tables of nephos-api-design.tex from the contracts.

Reads nephos-api.yaml, the compiled Strata descriptor set and
src/hifi-screens.tsv; writes tex/*.tex. Run from nephos-design/api/:
  python3 -m grpc_tools.protoc -I . --include_imports --descriptor_set_out=build/strata.pb strata/v1/*.proto
  python3 -I src/gen_tex_tables.py
"""
import collections, csv, os, re
import yaml
from google.protobuf import descriptor_pb2

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
OUT = os.path.join(ROOT, 'tex')
os.makedirs(OUT, exist_ok=True)

def tex(sx):
    return (sx.replace('\\', r'\textbackslash{}').replace('&', r'\&').replace('%', r'\%').replace('_', r'\_')
              .replace('#', r'\#').replace('{', r'\{').replace('}', r'\}').replace('~', r'\textasciitilde{}')
              .replace('→', r'$\to$').replace('≤', r'$\le$').replace('·', r'$\cdot$'))

def path_tex(p):
    p = p.replace('/projects/{project}', '/P')
    return r'\code{' + tex(p).replace('/', r'/\allowbreak{}') + '}'

spec = yaml.safe_load(open(os.path.join(ROOT, 'nephos-api.yaml')))
ops = []
for p, d in spec['paths'].items():
    for m, o in d.items():
        ops.append((p, m.upper(), o))
screens = list(csv.DictReader(open(os.path.join(HERE, 'hifi-screens.tsv')), delimiter='\t'))

# ---------------- counts
fds = descriptor_pb2.FileDescriptorSet()
fds.ParseFromString(open(os.path.join(ROOT, 'build', 'strata.pb'), 'rb').read())
sfiles = [f for f in fds.file if f.name.startswith('strata/')]
nrpc = sum(len(s.method) for f in sfiles for s in f.service)
nsvc = sum(len(f.service) for f in sfiles)
nmsg = sum(len(f.message_type) for f in sfiles)
mvpc = collections.Counter(o['x-mvp'] for _, _, o in ops)
lro = sum(1 for _, _, o in ops if o.get('x-lro'))
with open(os.path.join(OUT, 'counts.tex'), 'w') as f:
    f.write(f'\\newcommand{{\\nops}}{{{len(ops)}}}\\newcommand{{\\npaths}}{{{len(spec["paths"])}}}'
            f'\\newcommand{{\\nschemas}}{{{len(spec["components"]["schemas"])}}}\\newcommand{{\\nlro}}{{{lro}}}'
            f'\\newcommand{{\\nmvpone}}{{{mvpc[1]}}}\\newcommand{{\\nmvptwo}}{{{mvpc[2]}}}\\newcommand{{\\nmvpthree}}{{{mvpc[3]}}}'
            f'\\newcommand{{\\nrpc}}{{{nrpc}}}\\newcommand{{\\nsvc}}{{{nsvc}}}\\newcommand{{\\nmsg}}{{{nmsg}}}'
            f'\\newcommand{{\\nprotofiles}}{{{len(sfiles)}}}\\newcommand{{\\nscreens}}{{{len(screens)}}}\n')

# ---------------- MVP by tag
bytag = collections.OrderedDict()
for t in spec['tags']:
    bytag[t['name']] = collections.Counter()
for _, _, o in ops:
    bytag[o['tags'][0]][o['x-mvp']] += 1
with open(os.path.join(OUT, 'mvp-by-tag.tex'), 'w') as f:
    for name, c in bytag.items():
        if not c: continue
        cells = [str(c[k]) if c[k] else '' for k in (1, 2, 3)]
        f.write(f'{tex(name)} & {cells[0]} & {cells[1]} & {cells[2]} \\\\\n')
    f.write(r'\midrule' + f'\n\\textbf{{Total}} & \\textbf{{{mvpc[1]}}} & \\textbf{{{mvpc[2]}}} & \\textbf{{{mvpc[3]}}} \\\\\n')

# ---------------- later-MVP operations
with open(os.path.join(OUT, 'later-mvp.tex'), 'w') as f:
    for mv in (2, 3):
        groups = collections.OrderedDict()
        for p, m, o in ops:
            if o['x-mvp'] == mv:
                groups.setdefault(o['tags'][0], []).append(o['operationId'])
        for tg, ids in groups.items():
            f.write(f'MVP {mv} & {tex(tg)} & {tex(", ".join(ids))} \\\\\n')

# ---------------- screen coverage
ui = collections.defaultdict(list)
for p, m, o in ops:
    for code in o.get('x-ui', []):
        ui[code].append(o['operationId'])
UI_ONLY = {
    'A35': 'image actions menu and clipboard', 'A2': 'menu', 'C14': 'menu; Copy ID is client-side', 'G7': 'menu (static list)', 'G12': 'menu; links to docs and the API reference', 'M2.6': 'menu',
    'M2.1': 'menu', 'M3.1': 'menu', 'M3.9': 'menu', 'T1': 'navigation', 'T2': 'navigation', 'T3': 'navigation', 'T4': 'navigation',
    'T5': 'navigation', 'T6': 'navigation', 'T10': 'any list: 5xx or network error, Retry', 'T11': 'any write: 403 PERMISSION\\_DENIED',
    'T12': 'any read: 404 NOT\\_FOUND', 'T15': 'client state', 'T16': 'client state'}
UI_ONLY.update(dict.fromkeys(['G27', 'C51', 'C52', 'C53', 'S35', 'S36', 'S37', 'N13', 'N21', 'N32', 'O20', 'O21', 'O27', 'A39', 'A45', 'A49', 'A56', 'A67', 'M2.29', 'M2.38', 'M3.12', 'M3.16'], 'local controls'))
missing = []
with open(os.path.join(OUT, 'coverage.tex'), 'w') as f:
    page = None
    for sc in screens:
        if sc['page'] != page:
            page = sc['page']
            f.write(f'\\addlinespace[2pt]\\multicolumn{{3}}{{@{{}}l}}{{\\textbf{{{tex(page)}}}{" (MVP " + sc["mvp"] + ")" if sc["mvp"] != "1" else ""}}} \\\\*\n')
        code = sc['code']
        if code in ui:
            cell = tex(', '.join(dict.fromkeys(ui[code])))
        elif code in UI_ONLY:
            cell = r'\emph{UI only: ' + UI_ONLY[code] + '}'
        else:
            cell = r'\textbf{missing}'; missing.append(code)
        f.write(f'{tex(code)} & {tex(sc["title"])} & {cell} \\\\\n')
with open(os.path.join(OUT, 'coverage-counts.tex'), 'w') as f:
    f.write(f'\\newcommand{{\\ncovered}}{{{sum(1 for s in screens if s["code"] in ui)}}}\\newcommand{{\\nuionly}}{{{sum(1 for s in screens if s["code"] in UI_ONLY and s["code"] not in ui)}}}\\newcommand{{\\nmissing}}{{{len(missing)}}}\n')
if missing:
    raise SystemExit(f'screens with no operation: {missing}')

# ---------------- endpoint index
ROLE = {'public': 'public', 'self': 'self', 'viewer': 'viewer', 'member': 'member', 'owner': 'owner', 'admin': 'admin'}
with open(os.path.join(OUT, 'endpoints.tex'), 'w') as f:
    tag = None
    for p, m, o in sorted(ops, key=lambda x: ([t['name'] for t in spec['tags']].index(x[2]['tags'][0]), x[0], x[1])):
        if o['tags'][0] != tag:
            tag = o['tags'][0]
            f.write(f'\\addlinespace[2pt]\\multicolumn{{5}}{{@{{}}l}}{{\\textbf{{{tex(tag)}}}}} \\\\*\n')
        flags = []
        if o.get('x-lro'): flags.append('op')
        f.write(f'{m} & {path_tex(p)} & {o["x-mvp"]} & {ROLE[o["x-min-role"]]} & {tex(o["summary"])}{" (op)" if o.get("x-lro") else ""} \\\\\n')

# ---------------- RPC index
CALLER = {'OrderService': 'Nephos, leader Strata, stratactl', 'StatusService': 'Nephos', 'MetricsService': 'Nephos',
          'ConsoleService': 'Nephos, leader Strata, stratactl', 'StoreService': 'Nephos (local)', 'ClusterService': 'Nephos, stratactl',
          'PeerService': 'Strata nodes', 'JoinService': 'new node (token)', 'BootstrapService': 'stratactl (root, socket)',
          'NodeAdminService': 'stratactl (root, socket)'}
with open(os.path.join(OUT, 'rpcs.tex'), 'w') as f:
    for fl in sfiles:
        for sv in fl.service:
            f.write(f'\\addlinespace[2pt]\\multicolumn{{3}}{{@{{}}l}}{{\\textbf{{{sv.name}}} \\quad {{\\footnotesize\\code{{{tex(fl.name)}}} $\\cdot$ called by {tex(CALLER[sv.name])}}}}} \\\\*\n')
            for md in sv.method:
                kind = ('bidi stream' if md.client_streaming and md.server_streaming else
                        'client stream' if md.client_streaming else 'server stream' if md.server_streaming else 'unary')
                f.write(f'\\code{{{md.name}}} & {kind} & \\code{{{tex(md.input_type.split(".")[-1])}}} $\\to$ \\code{{{tex(md.output_type.split(".")[-1])}}} \\\\\n')
print(f'ops={len(ops)} rpcs={nrpc} screens={len(screens)} covered={sum(1 for s in screens if s["code"] in ui)} missing={missing}')
