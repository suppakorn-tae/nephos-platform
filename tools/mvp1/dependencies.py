"""Audit or backfill native GitHub blockers for the published MVP 1 plan."""
import argparse
from email.parser import Parser
import subprocess
import time

from github_board import OWNER, cards, collect_issues, gh, order, repos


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
            pages = gh('api', '--paginate', '--slurp', endpoint(key, issue) + '?per_page=100')
            result[key] = {item['node_id'] for page in pages for item in page}
        else:
            result[key] = {item['id'] for item in links['nodes']}
    return result


def endpoint(key, issue):
    return (f"repos/{OWNER}/{cards[key]['repo']}/issues/{issue['number']}"
            "/dependencies/blocked_by")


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


class Writer:
    def __init__(self):
        self.interval = 1.0
        self.ready = 0.0

    def add(self, path, issue_id):
        # Reads and verification can run during the cooldown between writes.
        wait = self.ready - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        try:
            subprocess.check_output(
                ['gh', 'api', '--include', path, '-X', 'POST', '-F', f'issue_id={issue_id}'],
                text=True, stderr=subprocess.PIPE)
        except subprocess.CalledProcessError as error:
            if retry_after(error) is not None:
                self.interval = min(16, self.interval * 2)
                raise
            if 'HTTP 422' not in (error.stderr or ''):
                raise
            print('Rejected', path, issue_id, error.stderr.strip(), flush=True)
        else:
            self.interval = max(1.0, self.interval * 0.99)
        finally:
            self.ready = time.monotonic() + self.interval


def reconcile(batch, issues, writer):
    required = {key: {issues[d]['node_id']: d for d in cards[key]['deps']} for key in batch}
    attempted = set()
    for attempt in range(8):
        try:
            live = snapshot(batch)
            changed = {}
            if writer:
                for key, deps in required.items():
                    for node, dep in deps.items():
                        if node in live[key] or (key, dep) in attempted:
                            continue
                        writer.add(endpoint(key, batch[key]), issues[dep]['id'])
                        attempted.add((key, dep))
                        changed[key] = batch[key]
                if changed:
                    live.update(snapshot(changed))
            return {key: sorted(deps[node] for node in deps.keys() - live[key])
                    for key, deps in required.items()}
        except subprocess.CalledProcessError as error:
            delay = retry_after(error)
            if delay is None or attempt == 7:
                raise
            delay = max(delay, min(3600, 60 * 2**attempt) if attempt else 0)
            print(f'Throttled. Rechecking batch in {delay:.0f}s.', flush=True)
            time.sleep(delay)


def run(apply):
    if gh('api', 'user')['login'] != OWNER:
        raise SystemExit('Check gh account')
    issues = {}
    for repo in repos:
        collect_issues(issues, repo, f'repos/{OWNER}/{repo}')
    absent = cards.keys() - issues.keys()
    if absent:
        raise SystemExit(f'Missing {len(absent)} issues including {min(absent)}. No writes made.')
    writer = Writer() if apply else None
    total = missing = 0
    keys = [key for key in order if cards[key]['deps']]
    for start in range(0, len(keys), 50):
        batch = {key: issues[key] for key in keys[start:start + 50]}
        for key, gaps in reconcile(batch, issues, writer).items():
            total += len(cards[key]['deps'])
            missing += len(gaps)
            if gaps:
                print(key, 'missing', ', '.join(gaps), flush=True)
        print(f'{start + len(batch)}/{len(keys)} dependent issues checked, '
              f'{missing} missing links', flush=True)
    print(f'Verified {total - missing}/{total} blockers. Missing {missing}.')
    if missing:
        raise SystemExit(1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='Add missing links and verify them')
    try:
        run(parser.parse_args().apply)
    except subprocess.CalledProcessError as error:
        print(error.stderr or '')
        raise SystemExit('GitHub request failed. Rerun to resume from live relationships.')
