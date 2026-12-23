"""Check design sources, generated contracts and screen coverage in isolation."""
import csv
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile

import yaml
from google.protobuf import descriptor_pb2, timestamp_pb2

ROOT = Path(__file__).resolve().parent
API = ROOT / 'api'


def check(condition, message):
    if not condition:
        raise ValueError(message)


def verify_mvp1(doc, stages):
    """Check MVP 1 role, retry, state, routing and dependency invariants."""
    components = doc['components']
    schemas = components['schemas']
    params = components['parameters']
    owners = {'updateProject', 'deleteProject', 'addMember', 'changeMemberRole',
              'removeMember', 'setQuotas', 'shareVpc', 'unshareVpc'}
    read_posts = {'queryMetrics', 'queryClusterMetrics', 'previewAlertPolicy', 'waitOperation'}
    ops = {}
    for path, methods in doc['paths'].items():
        for method, op in methods.items():
            if op['x-mvp'] != 1:
                continue
            name = op['operationId']
            ops[name] = op
            role = op['x-min-role']
            responses = op['responses']
            check(any(stages[x] == 1 for x in op['x-ui']), name)
            check(op.get('x-db') or op.get('x-strata'), name)
            check(role in {'public', 'self', 'viewer', 'member', 'owner', 'admin'}, name)
            check((role == 'public') == (op.get('security', doc['security']) == []), name)
            if path.startswith('/admin/'):
                check(role == 'admin', name)
            if name in owners:
                check(role == 'owner', name)
            write = (method != 'get' and name not in read_posts) or name == 'finishOidc'
            check(op['x-write'] == write, name)
            if write:
                check('503' in responses and role != 'viewer', name)
            parameters = [params[p['$ref'].split('/')[-1]] if '$ref' in p else p
                          for p in op.get('parameters', [])]
            keys = [(p['in'], p['name']) for p in parameters]
            check(len(keys) == len(set(keys)), name)
            check(sorted(re.findall(r'{([^}]+)}', path)) ==
                  sorted(p['name'] for p in parameters if p['in'] == 'path' and p.get('required')), name)
            for header, status in [('If-Match', '412'), ('If-None-Match', '304'),
                                   ('Idempotency-Key', '422')]:
                if ('header', header) in keys:
                    check(status in responses, (name, header))
            if ('header', 'Idempotency-Key') in keys:
                check('idempotency_key' in op['x-db'], name)
            if ('query', 'validate_only') in keys:
                check('200' in responses, name)
            if op.get('x-lro'):
                check(write and '202' in responses and 'job' in op['x-db'], name)
    check(ops['openOrbConsole']['x-min-role'] == 'viewer', 'Console viewer')
    check('generated_private_key' not in schemas['CreateResult']['required'], 'Secret replay')
    check('409' in ops['createJoinToken']['responses'], 'Token replay')
    check(set(schemas['Operation']['properties']['state']['enum']) ==
          {'queued', 'running', 'succeeded', 'failed', 'cancelled'}, 'Operation states')
    labels = schemas['Labels']
    for key, value, valid in [('a' * 63, '', True), ('1tier', 'web', False),
                              ('tier', 'web.app', False), ('a' * 64, 'web', False)]:
        matches = re.fullmatch(labels['propertyNames']['pattern'], key) and re.fullmatch(
            labels['additionalProperties']['pattern'], value)
        check(bool(matches) == valid, key)
    print(f'MVP 1: {len(ops)} operations, {sum(o["x-write"] for o in ops.values())} writes, '
          f'{sum(bool(o.get("x-lro")) for o in ops.values())} asynchronous operations.')


def verify(temp):
    database = ROOT / 'database'
    subprocess.run([sys.executable, database / 'schema_check.py'], check=True)
    subprocess.run([sys.executable, database / 'src/coverage.py',
                    ROOT / 'architecture/strata-nephos-design.tex', database,
                    temp / 'coverage.tex'], check=True)
    for name in ('coverage.tex', 'coverage-counts.tex'):
        check((temp / name).read_bytes() == (database / 'src' / name).read_bytes(),
              f'Regenerate database/src/{name} with database/src/coverage.py')

    shutil.copytree(API / 'src', temp / 'src')
    subprocess.run([sys.executable, temp / 'src/gen_openapi.py'], check=True)
    spec = (API / 'nephos-api.yaml').read_bytes()
    check(spec == (temp / 'nephos-api.yaml').read_bytes(), 'Regenerate OpenAPI')
    doc = yaml.safe_load(spec)
    for pointer in set(re.findall(r"\$ref: ['\"]?#/([^'\s\"]+)", spec.decode())):
        target = doc
        for key in pointer.split('/'):
            target = target[key]

    build = temp / 'build'
    build.mkdir()
    imports = descriptor_pb2.FileDescriptorSet()
    timestamp_pb2.DESCRIPTOR.CopyToProto(imports.file.add())
    (build / 'imports.pb').write_bytes(imports.SerializeToString())
    compiler = os.environ.get('PROTOC') or shutil.which('protoc')
    command = [compiler] if compiler else [sys.executable, '-m', 'grpc_tools.protoc']
    output = build / 'strata.pb'
    subprocess.run(command + ['-I.', '--experimental_allow_proto3_optional',
                   f'--descriptor_set_in={build / "imports.pb"}', '--include_imports',
                   f'--descriptor_set_out={output}', *sorted(Path('strata/v1', p.name)
                   for p in (API / 'strata/v1').glob('*.proto'))], cwd=API, check=True)
    files = descriptor_pb2.FileDescriptorSet.FromString(output.read_bytes()).file
    rpcs = {f'{s.name}.{m.name}' for f in files for s in f.service for m in s.method}
    db = sqlite3.connect(':memory:')
    db.executescript((ROOT / 'database/schema.sql').read_text())
    tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type IN ('table','view')")}
    with (API / 'src/hifi-screens.tsv').open() as source:
        screens = list(csv.DictReader(source, delimiter='\t'))
    stages = {row['code']: int(row['mvp']) for row in screens}
    check(len(stages) == len(screens), 'Duplicate screen ID')
    for code, stage in stages.items():
        folder = ROOT / f'ux-ui/mvp{stage}/screens'
        check(len(list(folder.glob(f'{code}-*.png'))) == 1, code)
    ops = {}
    for path in doc['paths'].values():
        for op in path.values():
            name = op['operationId']
            check(name not in ops, name)
            ops[name] = op
            for code in op.get('x-ui', []):
                check(stages[code] >= op['x-mvp'], (name, code))
            for field, valid in [('x-strata', rpcs), ('x-db', tables)]:
                missing = set(op.get(field, [])) - valid
                check(not missing, (name, field, missing))
            for status in re.findall(r'\b[45]\d\d\b', op.get('description', '')):
                check(status in op['responses'], (name, status))
    verify_mvp1(doc, stages)
    check('401' in ops['login']['responses'], 'Login error contract')
    schemas = doc['components']['schemas']
    check(schemas['OrbUpdate']['properties']['device']['type'] == 'null', 'Detach')
    check('device' not in schemas['CubeUpdate']['properties'], 'Cube update')
    subprocess.run([sys.executable, temp / 'src/gen_tex_tables.py'], check=True)
    for table in (temp / 'tex').glob('*.tex'):
        check(table.read_bytes() == (API / 'tex' / table.name).read_bytes(), table.name)
    check(r'\nmissing}{0}' in (temp / 'tex/coverage-counts.tex').read_text(), 'Missing screens')
    print(f'Checked {len(ops)} operations, {len(rpcs)} RPCs and {len(stages)} screens.')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as directory:
        verify(Path(directory))
