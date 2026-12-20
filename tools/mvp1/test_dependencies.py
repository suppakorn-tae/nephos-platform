"""Simulate cross-repository links, GitHub capacity, retries and verification."""
from collections import Counter
import subprocess
import unittest
from unittest.mock import patch

import dependencies as d


class DependencyTest(unittest.TestCase):
    def test_full_plan_and_rerun(self):
        rows, expected, live, reads, paths = {}, {}, {}, [], {}
        counts = Counter()
        urls = {}
        ids = {key: 7100000000+i for i, key in enumerate(d.order)}
        for key in d.order:
            repo = d.cards[key]['repo']
            path = f'repos/{d.OWNER}/{repo}/issues'
            issues = rows.setdefault(path, [])
            number = len(issues) + 1
            urls[key] = f'https://github.com/{d.OWNER}/{repo}/issues/{number}'
            links = ' '.join(f'[{dep}]({urls[dep]})' for dep in d.cards[key]['deps'])
            issues.append(dict(html_url=urls[key], id=ids[key], node_id='I_'+str(ids[key]), number=number,
                               body=f'<!-- nx-mvp1:{key} -->\nPrerequisite issues · {links}'))
            if d.cards[key]['deps']:
                endpoint = f'{path}/{number}/dependencies/blocked_by'
                paths[issues[-1]['node_id']] = endpoint
                expected[endpoint] = {ids[k] for k in d.cards[key]['deps']}
                live[endpoint] = {99}

        def api(*args):
            if args == ('api', 'user'):
                return dict(login=d.OWNER)
            if '--paginate' in args:
                return [rows[args[-1].split('?')[0]]]
            self.assertEqual(args[:2], ('api', 'graphql'))
            nodes = []
            for arg in args:
                if arg.startswith('ids[]='):
                    node = arg.split('=', 1)[1]
                    if 'query=' + d.COUNT_QUERY in args:
                        nodes.append(dict(id=node, blocking=dict(totalCount=counts[int(node[2:])])))
                        continue
                    links = [dict(id='I_'+str(i)) for i in live[paths[node]]]
                    nodes.append(dict(id=node, blockedBy=dict(
                        nodes=links, pageInfo=dict(hasNextPage=False))))
            if "query=" + d.QUERY in args:
                reads.append(len(nodes))
            return dict(data=dict(nodes=nodes))

        def post(args, **kwargs):
            self.assertEqual(args[:3], ['gh', 'api', '--include'])
            self.assertEqual(args[4:7], ['-X', 'POST', '-F'])
            issue_id = int(args[7].removeprefix('issue_id='))
            self.assertNotIn(issue_id, live[args[3]])
            self.assertLess(counts[issue_id], 100)
            counts[issue_id] += 1
            live[args[3]].add(issue_id)

        with patch('github_board.gh', api), patch.object(d, 'gh', api), \
                patch('subprocess.check_output', side_effect=post) as writes, \
                patch('time.sleep'), patch('builtins.print') as log:
            with self.assertRaises(SystemExit):
                d.run(False)
            writes.assert_not_called()
            d.run(True)
            first_run = writes.call_count
            d.run(True)
            self.assertEqual(writes.call_count, first_run)
            d.run(False)
            with self.assertRaises(SystemExit):
                d.run(False, strict=True)
            log.assert_called_with('5091 planned: 4474 native, 617 body-only, 0 missing.')
        self.assertEqual(writes.call_count, 4474)
        self.assertLessEqual(max(reads), 50)
        for path, wanted in expected.items():
            self.assertIn(99, live[path])
            self.assertLessEqual(live[path] - {99}, wanted)
            for dep in wanted - live[path]:
                self.assertEqual(counts[dep], 100)

    def setUp(self):
        self.batch = {'S01-02': dict(number=5, node_id='B')}
        self.issues = {**self.batch, 'S01-01': dict(id=7, node_id='A', html_url='https://example.org/1')}
        self.empty = {'S01-02': set()}

    def test_throttled_write_rechecks_before_retry(self):
        error = subprocess.CalledProcessError(1, 'gh', stderr='HTTP 429',
            output='HTTP/2 429 Too Many Requests\r\nRetry-After: 75\r\n\r\n')
        writer = d.Writer()
        with patch.object(d, 'snapshot', side_effect=[self.empty, {'S01-02': {'A'}}]), \
                patch('subprocess.check_output', side_effect=error) as post, \
                patch('time.sleep') as sleep, patch('builtins.print'):
            self.assertEqual(d.reconcile(self.batch, self.issues, writer, {}, Counter()), {'S01-02': []})
            post.assert_called_once()
            sleep.assert_called_once_with(75)
            self.assertEqual(writer.interval, 2)

    def test_rejected_edge_reported_after_verification(self):
        error = subprocess.CalledProcessError(1, 'gh', stderr='HTTP 422')
        with patch.object(d, 'snapshot', return_value=self.empty), \
                patch('subprocess.check_output', side_effect=error), patch('builtins.print'):
            self.assertEqual(d.reconcile(self.batch, self.issues, d.Writer(), {}, Counter()), {'S01-02': ['S01-01']})

    def test_limit_discovered_once_and_skipped_across_batches(self):
        error = subprocess.CalledProcessError(1, 'gh', stderr=(
            'gh: Validation failed: Target issue cannot have more than 100 blocking relations (HTTP 422)'))
        self.batch['S01-02']['body'] = 'Prerequisite issues · [S01-01](https://example.org/1)'
        counts, overflow = {}, Counter()
        with patch.object(d, 'snapshot', return_value=self.empty), patch('builtins.print'), \
                patch('subprocess.check_output', side_effect=error) as post:
            for _ in range(2):
                gaps = d.reconcile(self.batch, self.issues, d.Writer(), counts, overflow)
                self.assertEqual(gaps, {'S01-02': []})
            post.assert_called_once()
        self.assertEqual(overflow, {'S01-01': 2})

    def test_resume_full_prerequisite_preserves_native_and_adds_other_deps(self):
        cards = {'S01-02': {'repo': 'strata', 'deps': ['S01-01', 'other']}}
        self.issues['other'] = dict(node_id='C', id=8)
        counts, overflow = {'S01-01': 100}, Counter()
        with patch.object(d, 'cards', cards), patch.object(d, 'snapshot', side_effect=[
                {'S01-02': {'A'}}, {'S01-02': {'A', 'C'}}]), patch.object(d.Writer, 'add') as add:
            self.assertEqual(d.reconcile(self.batch, self.issues, d.Writer(), counts, overflow),
                             {'S01-02': []})
            add.assert_called_once_with(d.endpoint('S01-02', self.batch['S01-02']), 8)
        self.assertEqual(overflow, {})

    def test_full_prerequisite_requires_exact_link(self):
        counts = {'S01-01': 100}
        self.batch['S01-02']['body'] = '[S01-01](https://example.org/11)'
        with patch.object(d, 'snapshot', return_value=self.empty), \
                patch('subprocess.check_output') as post:
            self.assertEqual(d.reconcile(self.batch, self.issues, d.Writer(), counts, Counter()),
                             {'S01-02': ['S01-01']})
            post.assert_not_called()

    def test_pacing_credits_elapsed_time_and_recovers(self):
        writer = d.Writer()
        writer.interval = 2
        with patch('time.monotonic', side_effect=[10, 11, 12, 13]), \
                patch('subprocess.check_output'), patch('time.sleep') as sleep:
            writer.add('path', 1)
            writer.add('path', 2)
            self.assertAlmostEqual(sleep.call_args.args[0], 0.98)
            self.assertLess(writer.interval, 1.98)

    def test_reset(self):
        error = subprocess.CalledProcessError(1, 'gh', output=(
            'HTTP/2 403\nX-RateLimit-Remaining: 0\nX-RateLimit-Reset: 800\n\n'))
        with patch('time.time', return_value=100):
            self.assertEqual(d.retry_after(error), 701)

    def test_long_list(self):
        node = dict(id='B', blockedBy=dict(nodes=[], pageInfo=dict(hasNextPage=True)))
        with patch.object(d, 'gh', side_effect=[dict(data=dict(nodes=[node])),
                                               [[], [dict(node_id='A')]]]):
            self.assertEqual(d.snapshot(self.batch), {'S01-02': {'A'}})
