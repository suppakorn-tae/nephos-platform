"""Maintain the eight GitHub-only coordination issues without loading the task compiler."""
import json
import re
import subprocess
import time

OWNER = 'suppakorn-tae'
REPO = 'nephos-platform'
PATH = f'repos/{OWNER}/{REPO}'
LABEL = 'mvp1-coordination'
SOURCES = {'N01-06': 12, 'N02-07': 18, 'Q01-04': 25, 'N07-04': 178}
# Only the original tasks carry nx-mvp1 markers. The picker never sees a gate.
GROUPS = (
    ('API', 'API contract fixtures', 'B', ('N01-06',), 2),
    ('UI', 'Dashboard screens', 'U', ('N02-07',), 3),
    ('LIVE', 'Integration checks', 'I', ('N07-04', 'Q01-04'), 3),
)
GATES = {f'{prefix}-{i}': sources
         for prefix, _, _, sources, count in GROUPS for i in range(1, count + 1)}


def api(path, *args):
    out = subprocess.check_output(['gh', 'api', path, *args], text=True)
    return json.loads(out or 'null')


def identify(rows):
    gates = {}
    for row in rows:
        if 'pull_request' in row:
            continue
        match = re.match(r'<!-- nx-mvp1-gate:([A-Z]+-[0-9]+) -->', row.get('body') or '')
        labeled = any(label['name'] == LABEL for label in row['labels'])
        if not labeled and (not match or row['user']['login'] != OWNER):
            continue
        if not match or not labeled or match[1] not in GATES or row['user']['login'] != OWNER:
            raise ValueError(f"Unexpected coordination issue #{row['number']}. Check marker, label and author.")
        if match[1] in gates:
            raise ValueError(f'Duplicate coordination marker {match[1]}')
        gates[match[1]] = row
    return gates


def create_missing(gates, sizes):
    if not gates:
        labels = api(PATH + '/labels?per_page=100', '--paginate', '--slurp')
        if not any(label['name'] == LABEL for page in labels for label in page):
            api(PATH + '/labels', '-f', 'name=' + LABEL, '-f', 'color=57606A',
                '-f', 'description=Automatic prerequisite tracking. Do not assign.')
            time.sleep(1)
    for prefix, title, _, sources, count in GROUPS:
        for i in range(1, count + 1):
            key = f'{prefix}-{i}'
            if key in gates:
                continue
            links = ', '.join(f'#{SOURCES[d]} ({d})' for d in sources)
            body = (f'<!-- nx-mvp1-gate:{key} -->\n'
                    f'Coordinates {sizes[key]} tasks in **{title}**.\n\n'
                    f'Prerequisites: {links}.\n\n'
                    'Automation closes this issue when all prerequisites are complete and reopens it '
                    'when any prerequisite reopens. Do not assign or implement it. '
                    'Use the original task briefs and picker to select work.')
            row = api(PATH + '/issues', '-f', f'title=[MVP1 coordination] {title} · {i} of {count}',
                      '-f', 'body=' + body, '-f', 'labels[]=' + LABEL)
            if key not in identify([row]):
                raise ValueError(f'Could not verify created gate {key}')
            gates[key] = row
            print('Created', key, row['html_url'], flush=True)
            time.sleep(1)


def sources():
    rows = {}
    for key, number in SOURCES.items():
        row = api(f'{PATH}/issues/{number}')
        if 'pull_request' in row or f'<!-- nx-mvp1:{key} -->' not in (row['body'] or ''):
            raise ValueError(f'Expected {key} on #{number}')
        rows[key] = row
    return rows


def complete(issue):
    return (issue['state'] == 'closed' and issue.get('state_reason') == 'completed'
            and not any(label['name'].lower() == 'blocked' for label in issue['labels']))


def sync(gates, parents, apply):
    stale = []
    for key, issue in gates.items():
        ready = all(complete(parents[d]) for d in GATES[key])
        if (ready and complete(issue)) or (not ready and issue['state'] == 'open'):
            continue
        state, reason = ('closed', 'completed') if ready else ('open', 'reopened')
        print(f"{key} #{issue['number']} -> {state}", flush=True)
        if not apply:
            stale.append(key)
            continue
        updated = api(f"{PATH}/issues/{issue['number']}", '-X', 'PATCH',
                      '-f', 'state=' + state, '-f', 'state_reason=' + reason)
        if updated['state'] != state or (ready and not complete(updated)):
            raise ValueError(f'Failed to synchronize {key}')
        gates[key] = updated
        time.sleep(1)
    return stale


def load():
    pages = api(f'{PATH}/issues?state=all&labels={LABEL}&per_page=100', '--paginate', '--slurp')
    return identify(row for page in pages for row in page)


if __name__ == '__main__':
    gates = load()
    if gates:
        sync(gates, sources(), True)
        if gates.keys() != GATES.keys():
            raise SystemExit('Incomplete coordination set. Resume dependencies.py --apply.')
        print('Verified all eight coordination issues.')
