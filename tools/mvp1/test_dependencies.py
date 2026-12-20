import subprocess
import unittest
from unittest.mock import patch

import dependencies as d


class DependencyTest(unittest.TestCase):
    def test_full_plan_and_rerun(self):
        rows, expected, live, reads, paths = {}, {}, {}, [], {}
        ids = {key: 7100000000+i for i, key in enumerate(d.order)}
        for key in d.order:
            repo = d.cards[key]['repo']
            path = f'repos/{d.OWNER}/{repo}/issues'
            issues = rows.setdefault(path, [])
            number = len(issues) + 1
            issues.append(dict(id=ids[key], node_id='I_'+str(ids[key]), number=number,
                               body=f'<!-- nx-mvp1:{key} -->'))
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
                    links = [dict(id='I_'+str(i)) for i in live[paths[node]]]
                    nodes.append(dict(id=node, blockedBy=dict(
                        nodes=links, pageInfo=dict(hasNextPage=False))))
            reads.append(len(nodes))
            return dict(data=dict(nodes=nodes))

        def post(args, **kwargs):
            self.assertEqual(args[:3], ['gh', 'api', '--include'])
            self.assertEqual(args[4:7], ['-X', 'POST', '-F'])
            issue_id = int(args[7].removeprefix('issue_id='))
            self.assertNotIn(issue_id, live[args[3]])
            live[args[3]].add(issue_id)

        with patch('github_board.gh', api), patch.object(d, 'gh', api), \
                patch('subprocess.check_output', side_effect=post) as writes, \
                patch('time.sleep'), patch('builtins.print'):
            with self.assertRaises(SystemExit):
                d.run(False)
            writes.assert_not_called()
            d.run(True)
            d.run(True)
        self.assertEqual(writes.call_count, 5091)
        self.assertEqual(len(reads), 27 + 54 + 27)
        self.assertEqual(max(reads), 50)
        self.assertEqual(live, {k: v | {99} for k, v in expected.items()})

    def setUp(self):
        self.batch = {'S01-02': dict(number=5, node_id='B')}
        self.issues = {**self.batch, 'S01-01': dict(id=7, node_id='A')}
        self.empty = {'S01-02': set()}

    def test_throttled_write_rechecks_before_retry(self):
        error = subprocess.CalledProcessError(1, 'gh', stderr='HTTP 429',
            output='HTTP/2 429 Too Many Requests\r\nRetry-After: 75\r\n\r\n')
        writer = d.Writer()
        with patch.object(d, 'snapshot', side_effect=[self.empty, {'S01-02': {'A'}}]), \
                patch('subprocess.check_output', side_effect=error) as post, \
                patch('time.sleep') as sleep, patch('builtins.print'):
            self.assertEqual(d.reconcile(self.batch, self.issues, writer), {'S01-02': []})
            post.assert_called_once()
            sleep.assert_called_once_with(75)
            self.assertEqual(writer.interval, 2)

    def test_rejected_edge_reported_after_verification(self):
        error = subprocess.CalledProcessError(1, 'gh', stderr='HTTP 422')
        with patch.object(d, 'snapshot', return_value=self.empty), \
                patch('subprocess.check_output', side_effect=error), patch('builtins.print'):
            self.assertEqual(d.reconcile(self.batch, self.issues, d.Writer()), {'S01-02': ['S01-01']})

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
