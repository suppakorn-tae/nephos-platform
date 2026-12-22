"""Audit or backfill native GitHub blockers for the published MVP 1 plan."""
import argparse
from collections import Counter
from email.parser import Parser
import re
import subprocess
import time

import gates
from github_board import OWNER, cards, collect_issues, gh, order, repos


LIMIT = 100
ATTEMPTS = 8
COUNT_QUERY = """query($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Issue { id blocking(first: 1) { totalCount } }
  }
}"""


def blocking_counts(issues):
    """Include existing manual and cross-repository relations in the limit."""
    keys = list(gates.SOURCES)
    counts = {}
    for start in range(0, len(keys), 50):
        ids = {issues[key]['node_id']: key for key in keys[start:start + 50]}
        data = read(gh, 'api', 'graphql', '-f', 'query=' + COUNT_QUERY,
                    *(arg for node in ids for arg in ('-F', 'ids[]=' + node)))
        nodes = {node['id']: node for node in data['data']['nodes'] if node}
        if data.get('errors') or nodes.keys() != ids.keys():
            raise SystemExit('Incomplete blocking counts.')
        for node, key in ids.items():
            counts[key] = nodes[node]['blocking']['totalCount']

    return counts


QUERY = """query($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Issue {
      id
      blockedBy(first: 100) { nodes { id } pageInfo { hasNextPage } }
    }
  }
}"""


def snapshot(batch):
    """Read up to 50 issues at once. Fall back to REST for long lists."""
    ids = [issue['node_id'] for issue in batch.values()]
    data = gh('api', 'graphql', '-f', 'query=' + QUERY,
              *(arg for node in ids for arg in ('-F', 'ids[]=' + node)))
    nodes = {node['id']: node['blockedBy'] for node in data['data']['nodes'] if node}
    if data.get('errors') or set(nodes) != set(ids):
        raise SystemExit('Incomplete dependency query. Check access to both repositories.')
    result = {}
    for key, issue in batch.items():
        links = nodes[issue['node_id']]
        if links['pageInfo']['hasNextPage']:
            result[key] = rest_blockers(key, issue)
        else:
            result[key] = {item['id'] for item in links['nodes']}
    return result


def endpoint(key, issue):
    repo = gates.REPO if key in gates.GATES else cards[key]['repo']
    return (f"repos/{OWNER}/{repo}/issues/{issue['number']}"
            "/dependencies/blocked_by")


def rest_blockers(key, issue):
    pages = gh('api', '--paginate', '--slurp', endpoint(key, issue) + '?per_page=100')
    return {item['node_id'] for page in pages for item in page}


def retry_after(error):
    output = (error.stdout or '').replace('\r\n', '\n')
    headers = Parser().parsestr(output.partition('\n')[2].partition('\n\n')[0])
    message = (error.stderr or '').lower()
    if headers.get('X-RateLimit-Remaining') == '0' and 'X-RateLimit-Reset' in headers:
        return max(1, int(headers['X-RateLimit-Reset']) - time.time() + 1,
                   int(headers.get('Retry-After', 0)))
    if 'Retry-After' in headers:
        return int(headers['Retry-After'])
    if any(term in message for term in ('rate limit', 'rate_limit', 'http 429')):
        return 60
    return None


def wait_for_retry(error, attempt, action):
    if attempt == ATTEMPTS - 1:
        return False
    delay = retry_after(error)
    if delay is not None:
        delay = max(delay, min(3600, 60 * 2**attempt) if attempt else 0)
        reason = 'GitHub throttled the request'
    else:
        message = (error.stderr or '').lower()
        status = (error.stdout or '').partition('\n')[0].lower()
        transient_http = re.search(r'\bhttp(?:/[\d.]+)?\s+(?:500|502|503|504)\b', message + '\n' + status)
        transient_network = any(term in message for term in (
            'tls handshake timeout', 'i/o timeout', 'timeout awaiting response headers',
            'context deadline exceeded', 'connection reset by peer', 'unexpected eof',
        ))
        if not (transient_http or transient_network):
            return False
        delay = min(30, 2**(attempt + 1))
        reason = 'Transient GitHub request failure'
    print(f'{reason}. {action} in {delay:.0f}s ({attempt + 1}/{ATTEMPTS - 1} retries).', flush=True)
    time.sleep(delay)
    return True


def read(request, *args):
    for attempt in range(ATTEMPTS):
        try:
            return request(*args)
        except subprocess.CalledProcessError as error:
            if not wait_for_retry(error, attempt, 'Retrying read'):
                raise


def projection():
    """Build a GitHub-only graph. Keep original dependencies in both task indexes."""
    native = {k: set(cards[k]['deps']) for k in order}
    via = {}
    for prefix, _, lane, sources, count in gates.GROUPS:
        children = sorted(k for k in order if k.startswith(lane) and set(sources) <= native[k])
        if not children or len(children) > LIMIT * count:
            raise ValueError(f'Review {prefix} gate sizing')
        for index, key in enumerate(children):
            gate = f'{prefix}-{1 + index * count // len(children)}'
            if key in via or cards[key]['repo'] != gates.REPO:
                raise ValueError(f'Unexpected coordination target {key}')
            via[key] = gate
            native[key].difference_update(sources)
            native[key].add(gate)
    native.update({gate: set(deps) for gate, deps in gates.GATES.items()})
    fanout = Counter(dep for deps in native.values() for dep in deps)
    if max(fanout.values()) > LIMIT or max(map(len, native.values())) > LIMIT:
        raise ValueError('Projected graph exceeds GitHub capacity')
    return native, via


class Writer:
    def __init__(self):
        self.interval = 1.0
        self.ready = 0.0

    def add(self, path, issue_id):
        self.write(path, 'POST', '-F', f'issue_id={issue_id}')

    def remove(self, path, issue_id):
        self.write(f'{path}/{issue_id}', 'DELETE')

    def write(self, path, method, *args):
        # Reads and verification can run during the cooldown between writes.
        wait = self.ready - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        try:
            subprocess.check_output(
                ['gh', 'api', '--include', path, '-X', method, *args],
                text=True, stderr=subprocess.PIPE)
        except subprocess.CalledProcessError as error:
            if retry_after(error) is not None:
                self.interval = min(16, self.interval * 2)
            raise
        else:
            self.interval = max(1.0, self.interval * 0.99)
        finally:
            self.ready = time.monotonic() + self.interval


def reconcile(batch, issues, writer, wanted, replacements=None):
    """Reread live state before retrying a batch with an uncertain write."""
    remove = replacements is not None
    for attempt in range(ATTEMPTS):
        try:
            live = snapshot(batch)
            changed = {}
            verify_with_rest = set()
            for key, issue in batch.items():
                if remove and issues[replacements[key]]['node_id'] not in live[key]:
                    raise SystemExit(f'Missing replacement for {key}. Rerun to resume.')
                for dep in sorted(wanted[key]):
                    present = issues[dep]['node_id'] in live[key]
                    if present == remove:
                        method = writer.remove if remove else writer.add
                        try:
                            method(endpoint(key, issue), issues[dep]['id'])
                        except subprocess.CalledProcessError as error:
                            message = (error.stderr or '').lower()
                            if remove or 'http 422' not in message or 'target issue has already been taken' not in message:
                                raise
                            live[key] = rest_blockers(key, issue)
                            if issues[dep]['node_id'] not in live[key]:
                                raise
                            verify_with_rest.add(key)
                            print(f'Confirmed existing dependency {key} <- {dep}.', flush=True)
                        changed[key] = issue
            graphql_changes = {key: issue for key, issue in changed.items() if key not in verify_with_rest}
            if graphql_changes:
                live.update(snapshot(graphql_changes))
            for key in sorted(verify_with_rest):
                live[key] = rest_blockers(key, changed[key])
            for key in batch:
                for dep in wanted[key]:
                    if (issues[dep]['node_id'] in live[key]) == remove:
                        raise SystemExit(f'Could not verify change to {key} <- {dep}. Rerun to resume.')
            return live
        except subprocess.CalledProcessError as error:
            if not wait_for_retry(error, attempt, 'Rechecking batch'):
                raise


def batches(keys, issues):
    keys = list(keys)
    for start in range(0, len(keys), 50):
        yield {key: issues[key] for key in keys[start:start + 50]}


def change(issues, writer, wanted, replacements=None):
    live = {}
    for batch in batches(wanted, issues):
        live.update(reconcile(batch, issues, writer, wanted, replacements))
        print(f'Checked {len(live)}/{len(wanted)} issues', flush=True)
    return live


def migrate(issues, writer, native, via):
    # Attach the new blockers first. No direct edge is removed until its
    # dependent has a verified link to its own coordination issue.
    print('Connecting tasks to coordination issues', flush=True)
    live = change(issues, writer, {key: {gate} for key, gate in via.items()})
    existing = read(snapshot, {key: issues[key] for key in gates.GATES})
    counts = blocking_counts(issues)
    obsolete = {key: {d for d in gates.GATES[gate] if issues[d]['node_id'] in live[key]}
                for key, gate in via.items()}
    # A full prerequisite needs a few slots before we can connect the gates.
    room = {}
    for dep, count in counts.items():
        needed = sum(dep in deps and issues[dep]['node_id'] not in existing[gate]
                     for gate, deps in gates.GATES.items())
        free = max(0, count + needed - LIMIT)
        candidates = [key for key, deps in obsolete.items() if dep in deps]
        if free > len(candidates):
            raise SystemExit(f'No safe way to free capacity on {dep}. Manual links preserved.')
        for key in candidates[:free]:
            room.setdefault(key, set()).add(dep)
            obsolete[key].remove(dep)
    if room:
        change(issues, writer, room, replacements=via)
    change(issues, writer, gates.GATES)
    print('Removing superseded direct links', flush=True)
    change(issues, writer, {k: v for k, v in obsolete.items() if v}, replacements=via)
    print('Checking the remaining task dependencies', flush=True)
    live = change(issues, writer, {k: native[k] for k in order if native[k]})
    prune_partitions(issues, writer, via, live)


def superseded(issues, gate, links):
    # Only sibling partitions with identical prerequisites are interchangeable.
    return {other for other, sources in gates.GATES.items()
            if other != gate and sources == gates.GATES[gate]
            and issues[other]['node_id'] in links}


def prune_partitions(issues, writer, via, live):
    stale = {key: superseded(issues, gate, live[key]) for key, gate in via.items()}
    change(issues, writer, {key: deps for key, deps in stale.items() if deps}, replacements=via)


def audit(issues, native, via):
    missing = extra = total = 0
    print('Auditing planned dependency links', flush=True)
    for batch in batches((k for k, deps in native.items() if deps), issues):
        for key, links in read(snapshot, batch).items():
            total += len(native[key])
            gaps = [d for d in native[key] if issues[d]['node_id'] not in links]
            missing += len(gaps)
            if gaps:
                print(key, 'missing', ', '.join(sorted(gaps)))
            if key in via:
                stale = superseded(issues, via[key], links)
                if stale:
                    print(key, 'superseded', ', '.join(sorted(stale)))
                extra += len(stale)
                extra += sum(issues[d]['node_id'] in links for d in gates.GATES[via[key]])
    print(f'{total - missing}/{total} native links verified, {missing} missing, {extra} superseded.')
    return missing == extra == 0


def run(apply, fill_missing=False, sync=False):
    if read(gh, 'api', 'user')['login'] != OWNER:
        raise SystemExit('Check gh account')
    native, via = projection()
    issues = {}
    coordination = {}
    for repo in repos:
        rows = read(collect_issues, issues, repo, f'repos/{OWNER}/{repo}')
        if repo == gates.REPO:
            coordination = gates.identify(rows)
    absent = cards.keys() - issues.keys()
    if absent:
        raise SystemExit(f'Missing {len(absent)} issues including {min(absent)}. No writes made.')
    for key, number in gates.SOURCES.items():
        if issues[key]['number'] != number:
            raise SystemExit(f'Invalid source marker for {key}. No writes made.')
    if apply:
        gates.create_missing(coordination, Counter(via.values()))
    missing = gates.GATES.keys() - coordination.keys()
    if missing:
        raise SystemExit('Missing coordination issues: ' + ', '.join(sorted(missing)) +
                         '. Run with --apply to provision them.')
    if fill_missing or sync:
        for key, issue in issues.items():
            if (issue['user']['login'] != OWNER or
                    not (issue['body'] or '').startswith(f'<!-- nx-mvp1:{key} -->')):
                raise SystemExit(f'Unexpected publisher or marker for {key}. No writes made.')
    issues.update(coordination)
    if fill_missing or sync:
        writer = Writer()
        live = change(issues, writer, {k: deps for k, deps in native.items() if deps})
        if sync:
            prune_partitions(issues, writer, via, live)
    if apply:
        gates.sync(coordination, read(gates.sources), True)
        migrate(issues, Writer(), native, via)
        coordination = read(gates.load)
        if any(coordination.get(k, {}).get('id') != issues[k]['id'] for k in gates.GATES):
            raise SystemExit('Coordination issues changed during migration. Check labels and markers.')
    stale = gates.sync(coordination, read(gates.sources), apply)
    if not audit(issues, native, via) or stale:
        raise SystemExit(1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--fill-missing', action='store_true',
                      help='Add missing planned blockers without deleting links or changing issues')
    mode.add_argument('--sync', action='store_true',
                      help='Restore planned links and remove superseded coordination partitions')
    mode.add_argument('--apply', action='store_true', help='Create coordination issues and migrate native links')
    parser.add_argument('--strict', action='store_true', help='Retained for compatibility. All audits are strict.')
    args = parser.parse_args()
    try:
        run(args.apply, args.fill_missing, args.sync)
    except subprocess.CalledProcessError as error:
        print(error.stderr or '')
        raise SystemExit('GitHub request failed. Rerun to resume from live relationships.')
