"""Exercise project operations and validate the generated local task plan."""
import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory
from render import export
import unittest
from unittest.mock import patch
import github_board as b
import activity
from tasks import HERE, groups, ops, screens, rank, ancestors, quality, status, pick

spec=importlib.util.spec_from_file_location('picker',HERE/'next.py')
picker=importlib.util.module_from_spec(spec)
spec.loader.exec_module(picker)

class BoardTest(unittest.TestCase):
    def test_generated_plan_matches_checkout(self):
        with TemporaryDirectory() as tmp:
            output = Path(tmp)
            export(output, picker.repo)
            for generated in output.rglob("*"):
                if generated.is_file():
                    path = generated.relative_to(output)
                    self.assertEqual(generated.read_bytes(), (HERE.parents[1] / path).read_bytes(), str(path))

    def test_dashboard_feedback_precedes_every_screen(self):
        screens = [k for k, task in b.cards.items() if task['lane'] == 'UI']
        self.assertTrue(screens)
        for key in screens:
            self.assertIn('N02-07', ancestors[key], key)
            self.assertIn('docs/CODING_STANDARD.md', b.body(key), key)
        self.assertIn('N02-04', ancestors['N02-07'])
        for task, terms in {
            'N02-04': ('Button', 'FormField', 'inline errors', 'duplicate clicks'),
            'N02-06': ('one Toast provider', 'Skeleton', 'ErrorState'),
            'N02-07': ('six seconds', 'until dismissed', 'reduced motion'),
            'T01-01': ('programmatic field errors', 'live announcements'),
            'U11-T14': ('existing Toast provider',),
            'U25-C9': ('simultaneous server violations',),
            'I01-T14': ('started from finished',),
        }.items():
            for term in terms:
                self.assertIn(term, b.body(task), task)

    def test_graph(self):
        self.assertEqual(len(groups),163)
        self.assertEqual(len(b.cards),1460)
        self.assertEqual(list(picker.tasks),b.order)
        self.assertEqual(len(ancestors['R8-ship']),len(b.cards)-1)
        for k,c in b.cards.items():
            self.assertLess(len(b.body(k)),60000)
            self.assertRegex(c['commit'],r'^[a-z]+\([a-z0-9-]+\): .+')
            self.assertTrue(all(rank[d]<rank[k] for d in c['deps']))
            self.assertEqual(c['deps'],picker.tasks[k]['deps'])
            if c['repo']==picker.repo:
                self.assertIn('## '+k+'\n',(picker.BRIEFS/picker.tasks[k]['file']).read_text())

    def test_orb_access_followups(self):
        for task in ['I08-C5', 'I08-C6', 'I08-C7', 'I08-C8', 'I08-C9', 'I08-C10',
                     'I09-C19', 'I09-C20', 'B25-createOrb-handler', 'B25-getOrb-handler',
                     'B25-listOrbs-handler']:
            self.assertIn('B25-orbAccess-contract', ancestors[task], task)
        self.assertIn('U25-C6-access', ancestors['I08-C6'])
        self.assertIn('U25-access-summary', ancestors['I08-C10'])
        self.assertIn('U28-console-access', ancestors['I09-C20'])
        self.assertIn('B25-orbAccess-store', ancestors['B25-createOrb-handler'])

    def test_coverage(self):
        self.assertEqual(len(ops),205)
        self.assertEqual(len(screens),282)
        for n in ops:
            for suffix in ['-contract','-handler','-errors']:
                self.assertEqual(sum(k.endswith('-'+n+suffix) for k in b.cards),1)
        for code in screens:
            for prefix in 'UI':
                self.assertEqual(sum(k.startswith(prefix) and k.endswith('-'+code) for k in b.cards),1)

    def test_incremental_quality_gates(self):
        for milestone in range(1, 9):
            tasks = {k for k, card in b.cards.items()
                     if card['group'] in quality and card['m'] == milestone}
            self.assertTrue(any(b.cards[k]['lane'] == 'Docs' for k in tasks))
            self.assertLessEqual(tasks, ancestors[f'R{milestone}-demo'])
        first = {k for k, card in b.cards.items() if card['group'] in quality and card['m'] == 1}
        self.assertEqual({(b.cards[k]['repo'], b.cards[k]['lane']) for k in first}, {
            ('nephos-platform', 'Docs'), ('nephos-platform', 'QA'),
            ('strata', 'Docs'), ('strata', 'QA'),
        })
        self.assertLessEqual({'N01-06', 'N02-07', 'N03-05'}, set(b.cards['R1-demo']['deps']))

    def test_update_brief_preserves_prerequisite_links_and_custom_labels(self):
        key = 'T08-01'
        suffix = '\nPrerequisite issues · [T06-01](https://example.test/1)\n\nOperator note.\n'
        previous = f'<!-- nx-mvp1:{key} -->\nOld brief\n\nSuggested Conventional Commit if files change\n`test(mvp1): old brief`\n'
        issue = dict(number=42, title='Old title', body=previous + suffix,
                     labels=[dict(name='requires:live'), dict(name='custom')], html_url='https://example.test/42')
        path = f'repos/{b.OWNER}/nephos-platform/issues/42'

        def api(*args):
            if args == ('api', 'user'):
                return dict(login=b.OWNER)
            if '--paginate' in args:
                return [[issue]]
            if args[:4] == ('api', path, '-X', 'PATCH'):
                issue['title'] = args[5].removeprefix('title=')
                issue['body'] = args[7].removeprefix('body=')
            elif args == ('api', path + '/labels/requires:live', '-X', 'DELETE'):
                issue['labels'].remove(dict(name='requires:live'))
            else:
                self.fail(args)

        with patch.object(b, 'gh', side_effect=api) as calls, patch('builtins.print'):
            b.update_briefs([key])
            calls.reset_mock()
            b.update_briefs([key])
            self.assertEqual(calls.call_count, 2)
        self.assertEqual(issue['title'], b.title(key))
        self.assertEqual(issue['body'], b.body(key) + suffix)
        self.assertEqual(issue['labels'], [dict(name='custom')])

    def test_claims_and_blockers(self):
        states=status(set(),set(),set())
        self.assertEqual(len(pick(states)),1)
        self.assertEqual(len(pick(states,10)),6)
        self.assertEqual(status(ancestors['U01-G1'],{'U01-G2'},set())['U01-G1'],'Blocked')
        self.assertEqual(status(set(b.cards),set(),{'S01-01'})['R8-ship'],'Blocked')
        self.assertEqual(picker.choose({},1),[])
        self.assertEqual(picker.choose({},1,True),['N01-01'])
        cases={k:dict(state='open',assignees=[],labels=[]) for k in ['N01-01','N01-02']}
        self.assertEqual(picker.choose(cases,2),['N01-01'])
        cases['N01-01']['state']='closed'
        self.assertEqual(picker.choose(cases,1),['N01-02'])
        cases['N01-01']['state_reason']='not_planned'
        self.assertEqual(picker.choose(cases,1),[])

    def test_activity_matches_original_plan_across_both_repositories(self):
        done = set(b.order[:400])
        claimed = set(b.order[400:405])
        holds = {'S01-01'}
        issues = {k: dict(state='closed' if k in done else 'open',
                          labels=[dict(name='blocked')] if k in holds else [],
                          assignees=['worker'] if k in claimed else []) for k in b.order}
        values = activity.states(issues)
        self.assertEqual({k: value[0] for k, value in values.items()}, status(done, claimed, holds))

    def test_team_queue(self):
        first=picker.choose({},10,offline=True,all_repos=True)
        self.assertEqual(len(first),6)
        self.assertEqual({picker.tasks[k]['repo'] for k in first},{'strata','nephos-platform'})
        issues={k:dict(state='open',assignees=[],labels=[]) for k in first}
        issues['S01-01']['assignees']=['worker']
        issues['N01-01']['labels']=[{'name':'blocked'}]
        self.assertEqual(picker.choose(issues,2,all_repos=True),['S06-05','N02-01'])
        self.assertEqual(picker.choose(issues,10,all_repos=True),['S06-05','N02-01','N03-01','Q01-01'])

    def test_rate_limit_rescan(self):
        limited=b.subprocess.CalledProcessError(1,'gh',stderr='secondary rate limit')
        with patch.object(b,'sync',side_effect=[limited,None]) as sync, patch('time.sleep') as sleep, patch('builtins.print'):
            b.publish_all()
            sleep.assert_called_once_with(60)
            self.assertEqual(sync.call_count,2)
        denied=b.subprocess.CalledProcessError(1,'gh',stderr='permission denied')
        with patch.object(b,'sync',side_effect=denied), self.assertRaises(b.subprocess.CalledProcessError):
            b.publish_all()

    def test_labels(self):
        for k in b.cards:
            names=b.labels_for(k)
            self.assertTrue(set(names)<=b.LABELS.keys())
            self.assertNotIn('blocked',names)
        existing=dict(number=7,labels=[dict(name='manual'),dict(name='area:runtime')])
        with patch.object(b,'gh') as gh, patch('time.sleep'):
            b.backfill_labels('S01-01',existing,'repo')
            gh.assert_called_once_with('api','repo/issues/7/labels','-f','labels[]=type:feature')

    def test_links_only(self):
        existing={b.OWNER+'/strata'}
        both=existing|{b.OWNER+'/nephos-platform'}
        with patch.object(b,'linked_repos',side_effect=[existing,both,both]), patch.object(b.subprocess,'run') as run, patch('builtins.print'):
            b.link_repos(dict(id='p',number=8))
            b.link_repos(dict(id='p',number=8))
            run.assert_called_once_with(['gh','project','link','8','--owner',b.OWNER,'--repo','nephos-platform'],check=True)

    def test_publish_resume_refresh(self):
        projects,fields,items,rows=[],[],{},{}
        def fake(*a):
            def arg(key): return a[a.index(key)+1]
            if a[0]=='api':
                p=a[1]
                if p=='graphql':
                    nodes=[{'nameWithOwner':b.OWNER+'/'+r} for r in b.repos]
                    return [dict(data=dict(node=dict(repositories=dict(nodes=nodes))))]
                if p=='user': return {'login':b.OWNER}
                if '--paginate' in a: return [rows.get(a[-1].split('?')[0],[])]
                if '-f' not in a: return dict(has_issues=True,permissions={'push':True},archived=False)
                data=dict(x.split('=',1) for x in a if '=' in x)
                data.update(number=len(rows.setdefault(p,[]))+1,html_url=p+str(len(rows[p])),state='open',assignees=[],
                            labels=[dict(name=x.split('=',1)[1]) for x in a if x.startswith('labels[]=')])
                rows[p].append(data)
                return data
            cmd=a[1]
            if cmd=='list': return dict(projects=projects)
            if cmd=='create':
                projects.append(dict(number=1,id='p',url='project',title=b.TITLE))
                return projects[0]
            if cmd=='field-list': return dict(fields=fields)
            if cmd=='field-create':
                fields.append(dict(name='Availability',id='f',options=[dict(name=x,id=x) for x in arg('--single-select-options').split(',')]))
                return fields[0]
            if cmd=='item-list': return dict(items=list(items.values()))
            if cmd=='item-add':
                url=arg('--url')
                items[url]=dict(id=url,content=dict(url=url))
                return items[url]
            if cmd=='item-edit':
                items[arg('--id')]['availability']=arg('--single-select-option-id')
                return
            raise AssertionError(a)
        with patch.object(b,'gh',fake), patch('time.sleep'), patch('builtins.print'):
            b.sync(True,20)
            self.assertEqual(len(items),20)
            items.pop(next(iter(items)))
            b.publish_all()
            b.publish_all()
            b.sync(True)
            b.sync(False)
        self.assertTrue(all(len(issue['labels'])>=2 for path,entries in rows.items() if path.endswith('/issues') for issue in entries))
        self.assertEqual(len(items),len(b.cards))
        self.assertEqual(sum(len(v) for k,v in rows.items() if k.endswith('/issues')),len(b.cards))
        self.assertEqual(sum(i['availability']=='Ready' for i in items.values()),6)
