"""Exercise the published graph, migration interruptions and GitHub-only gate state."""
from collections import Counter
import subprocess
import unittest
from unittest.mock import Mock, patch

import dependencies as d
import gates


class DependencyTest(unittest.TestCase):
    def test_equivalence(self):
        native, via = d.projection()
        self.assertEqual(len(via), 769)
        self.assertEqual(set(via.values()), set(gates.GATES))
        self.assertEqual(sum(map(len, native.values())), 5323)
        self.assertEqual(max(Counter(dep for row in native.values() for dep in row).values()), 94)
        for key in d.order:
            expanded = {source for dep in native[key] for source in gates.GATES.get(dep, (dep,))}
            self.assertEqual(expanded, set(d.cards[key]['deps']), key)

    def test_full_plan_and_rerun(self):
        native, via = d.projection()
        keys = list(native)
        ids = {key: 7100000000+i for i, key in enumerate(keys)}
        rows = {}
        paths = {}
        live = {}
        counts = Counter()
        urls = {}
        for i, key in enumerate(keys):
            gate = key in gates.GATES
            repo = gates.REPO if gate else d.cards[key]['repo']
            number = gates.SOURCES.get(key, 2000 + i)
            path = f'repos/{d.OWNER}/{repo}/issues'
            urls[key] = f'https://github.com/{d.OWNER}/{repo}/issues/{number}'
            marker = 'nx-mvp1-gate' if gate else 'nx-mvp1'
            row = dict(html_url=urls[key], id=ids[key], node_id='I_'+str(ids[key]), number=number,
                       body=f'<!-- {marker}:{key} -->', user={'login': d.OWNER},
                       state='open', labels=[dict(name=gates.LABEL)] if gate else [])
            rows.setdefault(path, []).append(row)
            endpoint = d.endpoint(key, row)
            paths[row['node_id']] = endpoint
            live[endpoint] = {99}  # unrelated manual link
            if not gate:
                for dep in d.cards[key]['deps']:
                    if counts[ids[dep]] < 100:
                        live[endpoint].add(ids[dep])
                        counts[ids[dep]] += 1
        self.assertEqual(sum(counts.values()), 4934)
        self.assertTrue(all(counts[ids[k]] == 100 for k in gates.SOURCES))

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
            self.assertLessEqual(len(nodes), 50)
            return dict(data=dict(nodes=nodes))

        interrupted = False
        def write(args, **kwargs):
            nonlocal interrupted
            self.assertEqual(args[:3], ['gh', 'api', '--include'])
            if args[5] == 'DELETE':
                path, id_text = args[3].rsplit('/', 1)
                dep = int(id_text)
                key = next(k for k in via if paths['I_'+str(ids[k])] == path)
                self.assertIn(ids[via[key]], live[path])
                sources = gates.GATES[via[key]]
                allowed = set(sources) | {k for k, deps in gates.GATES.items() if deps == sources}
                self.assertIn(dep, [ids[k] for k in allowed])
                live[path].remove(dep)
                counts[dep] -= 1
                if not interrupted:
                    interrupted = True
                    raise KeyboardInterrupt()
                return
            self.assertEqual(args[4:7], ['-X', 'POST', '-F'])
            dep = int(args[7].removeprefix('issue_id='))
            self.assertNotIn(dep, live[args[3]])
            self.assertLess(counts[dep], 100)
            counts[dep] += 1
            live[args[3]].add(dep)

        parents = {key: dict(state='open', labels=[]) for key in gates.SOURCES}
        coordination = gates.identify(rows[gates.PATH + '/issues'])
        with patch.object(gates, 'load', return_value=coordination), \
                patch('github_board.gh', api), patch.object(d, 'gh', api), \
                patch.object(gates, 'sources', return_value=parents), \
                patch('subprocess.check_output', side_effect=write) as writes, \
                patch('time.sleep'), patch('builtins.print'):
            with self.assertRaises(SystemExit):
                d.run(False)
            writes.assert_not_called()
            with self.assertRaises(KeyboardInterrupt):
                d.run(True)
            d.run(True)
            first_run = writes.call_count
            d.run(True)
            d.run(False)
            self.assertEqual(writes.call_count, first_run)
            counts.clear()
            for path in live:
                live[path] = {99}
            d.run(True)
            self.assertEqual(writes.call_count, first_run + sum(map(len, native.values())))
            first_run = writes.call_count
            counts.clear()
            for path in live:
                live[path] = {99}
            published = rows[f'repos/{d.OWNER}/nephos-platform/issues'][0]
            with patch.dict(published, user=dict(login='unexpected')):
                with self.assertRaises(SystemExit):
                    d.run(False, fill_missing=True)
            self.assertEqual(writes.call_count, first_run)
            with patch.object(d.Writer, 'remove', side_effect=AssertionError('add only')):
                d.run(False, fill_missing=True)
                d.run(False, fill_missing=True)
            self.assertEqual(writes.call_count, first_run + sum(map(len, native.values())))
            path = paths['I_'+str(ids['U14-A15'])]
            live[path].remove(ids['UI-2'])
            live[path].update({ids['UI-1'], ids['LIVE-1']})
            with self.assertRaises(SystemExit):
                d.run(False)
            before = writes.call_count
            d.run(False, sync=True)
            d.run(False, sync=True)
            self.assertEqual(writes.call_count, before + 2)
            self.assertIn(ids['LIVE-1'], live[path])
            live[path].remove(ids['LIVE-1'])
        for key, deps in native.items():
            self.assertEqual(live[paths['I_'+str(ids[key])]], {ids[d] for d in deps} | {99}, key)

    def test_creation_resume_and_identity(self):
        created = {}
        def api(path, *args):
            if '/labels?' in path:
                return [[]]
            if path.endswith('/labels'):
                return {}
            body = next(a[5:] for a in args if a.startswith('body='))
            self.assertNotIn('<!-- nx-mvp1:', body)
            return dict(number=len(created)+1, body=body, html_url='test',
                        labels=[dict(name=gates.LABEL)], user=dict(login=d.OWNER))
        with patch.object(gates, 'api', side_effect=api) as calls, patch('time.sleep'), patch('builtins.print'):
            sizes = Counter(d.projection()[1].values())
            gates.create_missing(created, sizes)
            self.assertEqual(set(created), set(gates.GATES))
            gates.create_missing(created, sizes)
            self.assertEqual(calls.call_count, len(gates.GATES) + 2)
        row = next(iter(created.values()))
        with self.assertRaises(ValueError):
            gates.identify([row, row])
        with self.assertRaises(ValueError):
            gates.identify([dict(row, user=dict(login='untrusted'))])

    def test_shared_gate_follows_both_prerequisites(self):
        done = dict(state='closed', state_reason='completed', labels=[])
        parents = {'N07-04': done, 'Q01-04': dict(done, state_reason='not_planned')}
        rows = {'LIVE-1': dict(number=5, state='open', labels=[])}
        with patch.object(gates, 'api', side_effect=[dict(done, number=5), rows['LIVE-1']]) as api, \
                patch('time.sleep'), patch('builtins.print'):
            gates.sync(rows, parents, True)
            api.assert_not_called()
            parents['Q01-04'] = done
            self.assertEqual(gates.sync(rows, parents, False), ['LIVE-1'])
            api.assert_not_called()
            gates.sync(rows, parents, True)
            self.assertTrue(gates.complete(rows['LIVE-1']))
            gates.sync(rows, parents, True)
            parents['N07-04'] = dict(done, state='open')
            gates.sync(rows, parents, True)
            self.assertEqual(rows['LIVE-1']['state'], 'open')
            self.assertEqual(api.call_count, 2)
        self.assertFalse(gates.complete(dict(done, labels=[dict(name='blocked')])))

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
            d.reconcile(self.batch, self.issues, writer, {'S01-02': {'S01-01'}})
            post.assert_called_once()
            sleep.assert_called_once_with(75)
            self.assertEqual(writer.interval, 2)

    def test_tls_timeout_rechecks_before_repeating_post(self):
        error = subprocess.CalledProcessError(1, 'gh', stderr='net/http: TLS handshake timeout')
        linked = {'S01-02': {'A'}}
        for applied in (True, False):
            with self.subTest(applied=applied):
                reads = [self.empty, linked] if applied else [self.empty, self.empty, linked]
                writer = Mock()
                writer.add.side_effect = [error, None]
                with patch.object(d, 'snapshot', side_effect=reads), patch('time.sleep') as sleep, \
                        patch('builtins.print'):
                    self.assertEqual(d.reconcile(self.batch, self.issues, writer, {'S01-02': {'S01-01'}}), linked)
                self.assertEqual(writer.add.call_count, 1 if applied else 2)
                sleep.assert_called_once_with(2)

    def test_duplicate_add_requires_exact_rest_relationship(self):
        error = subprocess.CalledProcessError(1, 'gh', stderr='Target issue has already been taken (HTTP 422)')
        writer = Mock()
        writer.add.side_effect = error
        with patch.object(d, 'snapshot', side_effect=lambda batch: {'S01-02': set()}), patch('builtins.print'), \
                patch.object(d, 'gh', return_value=[[{'node_id': 'A'}]]) as rest:
            self.assertEqual(d.reconcile(self.batch, self.issues, writer, {'S01-02': {'S01-01'}}), {'S01-02': {'A'}})
            writer.add.assert_called_once()
            self.assertTrue(rest.call_args.args[-1].endswith('/issues/5/dependencies/blocked_by?per_page=100'))
        with patch.object(d, 'snapshot', side_effect=lambda batch: {'S01-02': set()}), \
                patch.object(d, 'gh', return_value=[[{'node_id': 'other'}]]):
            with self.assertRaises(subprocess.CalledProcessError):
                d.reconcile(self.batch, self.issues, writer, {'S01-02': {'S01-01'}})

    def test_read_retries_temporary_http_error_but_not_forbidden(self):
        temporary = subprocess.CalledProcessError(1, 'gh', stderr='HTTP 502')
        forbidden = subprocess.CalledProcessError(1, 'gh', stderr='HTTP 403')
        request = Mock(side_effect=[temporary, {'ok': True}, forbidden])
        with patch('time.sleep') as sleep, patch('builtins.print'):
            self.assertEqual(d.read(request), {'ok': True})
            with self.assertRaises(subprocess.CalledProcessError):
                d.read(request)
        sleep.assert_called_once_with(2)

    def test_unverified_replacement_stops_migration(self):
        with patch.object(d, 'snapshot', return_value=self.empty), patch('subprocess.check_output') as post:
            with self.assertRaises(SystemExit):
                d.reconcile(self.batch, self.issues, d.Writer(), {'S01-02': {'S01-01'}})
            post.assert_called_once()
            self.assertEqual(post.call_args.args[0][5], 'POST')

    def test_lost_replacement_prevents_delete(self):
        with patch.object(d, 'snapshot', return_value={'S01-02': {'A'}}), patch('subprocess.check_output') as write:
            with self.assertRaisesRegex(SystemExit, 'Missing replacement'):
                d.reconcile(self.batch, self.issues, d.Writer(), {'S01-02': {'S01-01'}},
                            replacements={'S01-02': 'S01-02'})
            write.assert_not_called()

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
