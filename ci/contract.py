"""Validate the Nephos API and its pinned or candidate Strata contract."""
import csv
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile

import yaml
from jsonschema import Draft202012Validator
from google.protobuf import descriptor_pb2
from wire import compatible, surface

ROOT = Path(__file__).resolve().parents[1]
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


def validate_openapi(doc):
    """Check OAS structure and the JSON Schema carried by each Schema Object."""
    schema = json.loads((ROOT / "ci/openapi-3.1.json").read_text())
    # The OAI document schema only checks that Schema Objects are objects or booleans.
    schema["$defs"]["schema"]["$ref"] = Draft202012Validator.META_SCHEMA["$id"]
    Draft202012Validator(schema).validate(doc)


def verify(temp, candidate, base):
    shutil.copytree(API / 'src', temp / 'src')
    subprocess.run([sys.executable, temp / 'src/gen_openapi.py'], check=True)
    spec = (API / 'nephos-api.yaml').read_bytes()
    check(spec == (temp / 'nephos-api.yaml').read_bytes(), 'Regenerate OpenAPI')
    doc = yaml.safe_load(spec)
    validate_openapi(doc)
    for pointer in set(re.findall(r"\$ref: ['\"]?#/([^'\s\"]+)", spec.decode())):
        target = doc
        for key in pointer.split('/'):
            target = target[key]

    pin = ROOT / 'contracts/strata.pb'
    digest = hashlib.sha256(pin.read_bytes()).hexdigest()
    check((ROOT / 'contracts/strata.sha256').read_text().strip() == f'{digest}  contracts/strata.pb', 'Pin digest')
    version = (ROOT / 'contracts/strata.version').read_text().strip()
    check(re.fullmatch(r'bootstrap|v[0-9]+[.][0-9]+[.][0-9]+', version), 'Pin version')
    pinned = descriptor_pb2.FileDescriptorSet.FromString(pin.read_bytes())
    surface(pinned)
    if base:
        compatible(descriptor_pb2.FileDescriptorSet.FromString(base.read_bytes()), pinned)
    selected = pinned
    if candidate:
        selected = descriptor_pb2.FileDescriptorSet.FromString(candidate.read_bytes())
        compatible(pinned, selected)
    files = selected.file
    rpcs = {f'{s.name}.{m.name}' for f in files for s in f.service for m in s.method}
    db = sqlite3.connect(':memory:')
    db.executescript((ROOT / 'database/schema.sql').read_text())
    tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type IN ('table','view')")}
    with (API / 'src/hifi-screens.tsv').open() as source:
        screens = list(csv.DictReader(source, delimiter='\t'))
    stages = {row['code']: int(row['mvp']) for row in screens}
    check(len(stages) == len(screens), 'Duplicate screen ID')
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
    print(f'Validated {len(ops)} API operations against {len(rpcs)} RPCs and {len(tables)} SQL objects.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--candidate', type=Path)
    parser.add_argument('--base', type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as directory:
        verify(Path(directory), args.candidate, args.base)
