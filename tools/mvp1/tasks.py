"""Compile work packages into separately assignable issues."""
from collections import defaultdict
from graphlib import TopologicalSorter
from ui_handoff import handoff
import re
import json
from catalog import HERE, cards as groups, releases, ops, screens, spec, quality, order as parents

cards = {}
members = defaultdict(list)
finish = {}
images = {p.name.split('-')[0]:p for p in (HERE.parents[1]/'docs/design/screens').glob('*/*.png')}
steps = {}
for row in (HERE/'source/steps.txt').read_text().splitlines():
    key, scope, *work = row.split('|')
    steps[key] = scope, work

def emit(suffix, title, scope, kind, area, work, check, deps=None, lock=None, live=False):
    k = f'{group}-{suffix}'
    assert k not in cards
    needs = list(dict.fromkeys(base if deps is None else deps))
    subject = title if title.startswith(('PATCH ', 'GET ')) else title[0].lower()+title[1:]
    commit = f'{kind}({scope}): {subject}'
    cards[k] = dict(group=group, title=title, area=area, work=work, check=check,
                    deps=needs, commit=commit, lock=lock or k, live=live,
                    repo=g['repo'], lane=g['lane'], m=g['m'])
    members[group].append(k)
    return k

def resolve(o):
    if '$ref' in o:
        _,_,category,name=o['$ref'].split('/')
        return spec['components'][category][name]
    return o

def schemas(o):
    return ', '.join(v.get('schema',{}).get('$ref',mime).split('/')[-1]
                     for mime,v in resolve(o).get('content',{}).items()) or 'no body'

def api(name):
    verb, path, o = ops[name]
    scope='api-'+group[1:]
    args=', '.join(f"{resolve(p)['in']} {resolve(p)['name']}" for p in o.get('parameters',[]))
    success=', '.join(f'{n} {schemas(v)}' for n,v in o['responses'].items() if str(n)[0]=='2' or str(n)=='101')
    errors=', '.join(str(n) for n in o['responses'] if str(n)[0] not in '12')
    location=f"api/nephos-api.yaml → `{name}` · {verb} `/api/v1{path}`"
    info=f"{location}\n\n{args or 'No operation parameters'} · input {schemas(o.get('requestBody',{}))} · role {o['x-min-role']} · success {success}."
    endpoint_checks = {
        'getClusterConfig': ' Distinguish shared (null), dedicated (address, prefix and VLAN) and unavailable (omitted) nephos_vip. Preserve the management vip_address.',
        'updateClusterConfig': ' Treat both service addresses as read-only. Verify neither endpoint changes during valid, unsafe or stale lease edits.',
        'createJoinToken': ' Return cluster_name and the Strata management vip_address in either topology. Allow interactive discovery without disk arguments. Bind the ordered selection for automation.',
    }
    info += endpoint_checks.get(name, '')
    source=', '.join(o.get('x-db',[])+o.get('x-strata',[])) or 'operation schema'
    feature=f'Rust API module for {name}'
    fixture=emit(name+'-contract','Define request fixtures for '+name,scope,'test',feature+' contract fixtures',
        info+' Build a typed valid request and an invalid or unauthorized variant from the schema. Use synthetic identities and resolve path-level parameters too.',
        'Validate serialization, required fields and expected response shape against the contract without a running handler.',deps=finish['N01'])
    prior=[fixture]+base
    if o.get('x-lro'):
        prior+=finish['N06']
    if name=='createOrb':
        for suffix,action,test in [
            ('quota','Validate quota before placement','Return every violation with 422. No reservation, job or key on rejection.'),
            ('placement','Resolve an eligible guest placement','Reject insufficient capacity without queueing. Race the last slot against a second request.'),
            ('key','Separate first response from replay','Only the initial response includes the private key. Logs, audit and replay records contain no private key.')]:
            prior=[emit(name+'-'+suffix,action,scope,'feat',feature,info+' Use shared helpers and the existing request fixtures.',test,prior)]
    rule=('Revalidate access and version inside the proposal. Commit atomically and enforce x-write quorum policy.' if o['x-write']
          else 'Keep this path read-only and enforce its declared access rules.')
    implement=emit(name+'-handler','Implement '+name,scope,'feat',feature,
        info+f"\n\n{o['summary']}. {o.get('description','')}\n\nUse {source}. {rule} Connect the handler through the feature router.",
        'Run the success fixture on a disposable store. Verify the exact returned status, payload, headers and persisted effects.'+
        (' Enqueue one job through the scheduler.' if o.get('x-lro') else ''),prior)
    checks=[emit(name+'-errors','Verify rejected requests for '+name,scope,'test',feature+' rejection tests',
        info+f' Exercise documented failures ({errors}). Use role boundaries, malformed input and declared conditional headers. For public routes use the declared public security policy.',
        'Check problem codes and absence of unintended changes. Verify intentional effects such as login throttling separately.',[implement])]
    if o.get('x-lro'):
        checks.append(emit(name+'-job','Verify job recovery for '+name,scope,'test',feature+' job tests',
            location+' Follow the returned operation, disconnect after dispatch and resume by ID. Use a deterministic provider fault.',
            'Assert a terminal outcome, no duplicate side effect and no leaked reservations. Test dry run where supported.',[implement]))
    return checks

# These screens exercise the foundation components in product context.
feedback_checks = {
    'A9': 'Show read-only addresses. Distinguish a shared VIP from a dedicated address with prefix and VLAN, and show unavailable for an omitted field.',
    'A48': 'Keep the A9 addresses and draft visible beneath the timing warning. Exclude both endpoints from edits.',
    'A3': 'Explain stand-in eligibility. Do not promise promotion if no candidate can serve all configured VIPs.',
    'A40': 'Preference and rank cannot bypass catch-up, quorum or service network checks.',
    'G1': 'Use the shared Button. Repeated clicks and Enter while signing in must send one request. Both local and SSO success open G3 with no selection.',
    'G3': 'Start on Projects even for a single membership. Keep the empty state here. Offer Administration to admins without a project choice.',
    'G4': 'After creation refresh G3 and let the user choose a project.',
    'G6': 'Require explicit project selection and revalidated membership before opening the dashboard.',
    'A6': ' Render the same Overview as A5. Keep range, allocations and all six historical charts. Leave gaps after the last sample, mark live values unavailable and add the outage, quorum and conditional stand-in banner.',
    'A4': ' Use one instruction above the command with the host, issuing cluster name and management VIP from the response. Keep expiry beside the command heading. Show a token-only command by default. Explain local discovery and confirmation. For automation show one --disk per selected input. Clear the command on close or expiry.',
    'A80': ' Import a read-only lsblk inventory from the new node. Show model, capacity and partition. Default to local discovery without an inventory or selection. Generate only after validation. Lock inputs while pending.',
    'A81': ' Add disk or partition opens a checkbox list. Keep it open while toggling devices. Show the count on Done and derive paths from inventory. Explain unavailable devices.',
    'A82': ' Keep selected devices checked and editable. Allow clearing all selections. Clearing the last device restores interactive discovery. Disable mounted, formatted, read-only and overlapping devices. Check actual devices on the host.',
    'A21': ' Follow docs/design/dashboard.md and docs/design/backup-recovery.md. Use separate buttons to open A78 and A79.',
    'A78': ' Follow docs/design/dashboard.md. Invalidate successful probes after target changes and test cancel and keyboard focus return.',
    'A79': ' Follow docs/design/dashboard.md. Test editable daily, weekly, monthly and custom schedules, next run in UTC, cancel and disabled scheduling.',
    'S9': ' Select an approved block destination by ID and name only. Do not disclose mount details or credentials. Show all included disks read-only. Check interval and UTC calendar previews with and without Start now. Use the disabled policy ETag on first save and preserve the draft on conflicts.',
    'G2': 'Use FormField for invalid input and Alert for generic authentication failure. Restore the submit action.',
    'C9': 'Map simultaneous server violations to FormField messages, focus the first invalid field and preserve the draft. Show unmapped errors in Alert.',
    'T7': 'Use Skeleton and announce loading once without shifting the layout.',
    'T8': 'Use EmptyState with the permitted first action.',
    'T9': 'Use EmptyState with clear filters for no matches.',
    'T10': 'Use ErrorState with a safe read retry and request ID when available.',
    'T14': 'Use the existing Toast provider. Check six-second success dismissal, persistent errors and one announcement per action outcome.',
    'T15': 'Reuse ConfirmDialog. Check cancel, Escape and focus restoration without losing the draft.',
}

live_feedback_checks = {
    'A9': ' Test both activation modes. Verify a lease edit excludes both service addresses and reloading preserves the endpoints.',
    'A48': ' Reject unsafe timing with a dedicated VIP. Retain both addresses and draft on return to A9.',
    'A4': ' Join through the management VIP while accessing the dashboard on a separate VLAN. Check cluster name, expiry, token-only and bound commands.',
    'A6': ' Lose and restore contact on the same Overview. Keep allocations, chart gaps and range. Do not announce a stand-in without an eligible candidate.',
    'A80': ' Generate without importing devices. Clearing the last selection restores the interactive default.',
    'A82': ' Clear the selection and return to A80. No token is issued until Generate.',

    'T14': ' Verify the real operation distinguishes started from finished. Check success dismissal and persistent errors without duplicate announcements.',
    'C9': ' Check real field violations, retained input and focus recovery after a rejected create.',
    'G1': ' Verify a repeated submit while pending sends one login request. Local and SSO sign-in must land on /projects/ without restoring a prior project.',
    'G3': ' Verify zero, one and multiple memberships and admin access. Stay on G3 until explicit navigation.',
    'G4': ' Check that creation returns to G3 without opening the new project.',
    'G6': ' Check that only an explicit selection with current access opens the project dashboard.',
}

def ui(code):
    path=images[code].relative_to(HERE.parents[1])
    inputs = handoff(code, g['m'], api_owner, schemas, resolve)
    area=f'web feature {group[1:]} · {code} component and focused test'
    feedback = (' Follow docs/design/dashboard.md. ' + feedback_checks[code]) if code in feedback_checks else ''
    return emit(code,'Render '+code+' '+screens[code],'web-'+group[1:],'feat',area,
        f'Read section {code} in `{path.parent}/README.md` and check `{path}`. Follow docs/design/ux/README.md and docs/design/flows/transitions.md. Reuse the shell, controls and tokens. Render typed props and emit callbacks only. The owner handles API calls and checks access per action against `api/nephos-api.yaml`. Keep examples in tests.\n\n{inputs}',
        f"Mount {code} from its entry action. Assert visible controls, keyboard focus, exit or failure, both themes and narrow layout. No mutation on reload. Compare layout against the PNG. Change fixture values and permissions to prove the UI follows its inputs.{feedback} Live verification is a separate task.")

def runtime():
    scope, units=steps[group]
    deps=base
    for i,unit in enumerate(units,1):
        action,result=unit.split(' > ')
        live=group in ('S06','S18','Q02','Q03','Q04','Q05')
        kind='test' if group.startswith('Q') else 'feat'
        if group in ('S06','N04','Q04'): kind='build'
        if group=='Q05': kind='docs'
        ref=('contracts/strata/v1 and database/strata-*.sql' if group.startswith('S') else
             'docs/design/handoff.md and docs/CI.md')
        work=f'Read {ref}. {action}. '
        if live:
            work+='Use an isolated environment. Record exact revisions, inputs, observed output and recovery. Stop for maintainer approval before publication.'
        else:
            work+='Start with one focused failing test. Implement this behavior only. Inject deterministic dependencies and keep existing interfaces stable.'
        k=emit(f'{i:02}',action,scope,kind,g['area'],work,result+'.',deps,live=live)
        deps=[k]
    return deps

def integration():
    checks=[]
    for u in g['deps']:
        if not u.startswith('U'): continue
        b='B'+u[1:]
        for code in groups[u]['details']:
            deps=finish['N07']+finish['Q01']+[u+'-'+code]+finish.get(b,[])
            for n,(_,_,o) in ops.items():
                if code in o['x-ui']:
                    owner=api_owner[n]
                    if groups[owner]['m']<=g['m']:
                        deps.append(owner+'-'+n+'-handler')
            feedback = live_feedback_checks.get(code, '')
            checks.append(emit(code,'Exercise '+code+' '+screens[code],'e2e','test','Playwright case '+code,
                f'Use the built export through axum, real store and pinned RPC. Compare with `{images[code].relative_to(HERE.parents[1])}`. Exercise entry, permitted action, denied or exit path and direct reload. Reset disposable test data.',
                'Record screen ID, operation IDs, commit and redacted traces. Verify permissions, navigation and persisted effects.' + feedback + ' Do not use mocked results.',deps,live=True))
    return [emit('flow','Verify '+g['title'],'e2e','test',g['area'],g['test'].split(' Run every linked')[0],
                 'Collect each linked live case and trace the full transition across features. Reopen failures with a reproducible example.',checks+base,live=True)]

def gate():
    version,_,demo=releases[g['m']-1]
    deps=base
    for suffix,action,check in [
        ('demo','Demonstrate '+version,demo if group!='R8' else 'Repeat the candidate smoke test and verify approval against unchanged hashes.'),
        ('evidence','Check evidence for '+version,'Verify CI, installation, recovery, pin and checksum evidence on the exact builds. Block on missing cases or changed artifacts.'),
        ('ship','Record approved release '+version,'Verify published hashes and smoke-test the downloaded artifacts on a clean host. Record compatibility and rollback links.')]:
        deps=[emit(suffix,action,'release','chore','release record for '+version,
            action+'. '+('Only a maintainer may authorize promotion. ' if suffix=='ship' else 'Do not publish during this check. ')+
            ('Ship Strata only. Check the existing S06 tag without retagging.' if group=='R1' else 'Use a real tested Strata pin and the bundled dashboard.'),
            check,deps,live=True)]
    return deps

api_owner={n:k for k,g in groups.items() if k.startswith('B') for n in g['details']}
for group in parents:
    g=groups[group]
    base=[k for dep in g['deps'] for k in finish[dep]]
    if group.startswith('B'):
        finish[group]=[k for n in g['details'] for k in api(n)]
    elif group.startswith('U'):
        finish[group]=[ui(code) for code in g['details']]
    elif group.startswith('I'):
        finish[group]=integration()
    elif group.startswith('R'):
        finish[group]=gate()
    elif group in quality:
        kind, live, work = quality[group]
        finish[group] = [emit('01', g['title'], 'mvp1', kind, g['area'], work, g['test'], live=live)]
    else:
        finish[group]=runtime()

order=list(TopologicalSorter({k:c['deps'] for k,c in cards.items()}).static_order())
assert set(order)==set(cards)
assert all(cards[d]['m']<=c['m'] for c in cards.values() for d in c['deps'])

# Keep only immediate predecessors. A separate ancestor index catches reopened work.
ancestors={}
for k in order:
    deps=set(cards[k]['deps'])
    indirect=set().union(*(ancestors[d] for d in deps))
    ancestors[k]=deps|indirect
    if cards[k]['group'].startswith('R') and k.endswith('-demo'):
        # Keep direct blockers already published for the release demonstration.
        previous=set().union(*(ancestors[d] for d in deps if cards[d]['group'] not in quality))
        indirect=previous|{d for d in indirect if cards[d]['group'] in quality}
    cards[k]['deps']=sorted(deps-indirect)
# Follow-ups reuse existing packages without duplicating screen or operation ownership.
followups = json.loads((HERE / 'source/followups.json').read_text())
for key, task in followups.items():
    group, suffix = key.split('-', 1)
    g = groups[group]
    work = task['work']
    if group.startswith('U'):
        screen = task['screen']
        assert screen in g['details']
        work += '\n\n' + cards[f'{group}-{screen}']['work']
    emit(suffix, task['title'], task['scope'], task['kind'], task['area'],
         work, task['check'], deps=task['deps'], lock=group, live=task.get('live', False))
    for target in task['blocks']:
        cards[target]['deps'].append(key)

# Retain previously published direct blockers when new work also depends on them.
ancestors = {}
for k in TopologicalSorter({k: c['deps'] for k, c in cards.items()}).static_order():
    deps = set(cards[k]['deps'])
    assert all(cards[d]['m'] <= cards[k]['m'] for d in deps)
    cards[k]['deps'] = sorted(deps)
    ancestors[k] = deps.union(*(ancestors[d] for d in deps))
assert ancestors['R8-ship']==set(cards)-{'R8-ship'}

def priority(k):
    c=cards[k]
    return c['m'], 0 if c['group'] in ('S01','S02','S03','S04','S05','S06','N04','N05','B01','U01','N07','I01') else 1, k

# Choose the next reachable task in milestone order, even with a single worker.
import heapq
def serial():
    graph=TopologicalSorter({k:c['deps'] for k,c in cards.items()})
    graph.prepare()
    pending=[]
    while graph.is_active():
        for k in graph.get_ready():
            heapq.heappush(pending,(priority(k),k))
        _,k=heapq.heappop(pending)
        yield k
        graph.done(k)

order=list(serial())
rank={k:i for i,k in enumerate(order,1)}

def locks(k):
    c=cards[k]
    if c['live']: return {'lab'}
    if k.startswith('U') or k.endswith('-handler'): return {c['group']}
    return {c['lock']}

def status(done,claimed,holds):
    result={}
    busy=defaultdict(set)
    for k in claimed-done:
        for slot in locks(k): busy[slot].add(k)
    for k in order:
        if k in holds or any(result[d]!='Done' for d in cards[k]['deps']):
            result[k]='Blocked'
        elif k in done: result[k]='Done'
        elif any(busy[s]-{k} for s in locks(k)): result[k]='Blocked'
        else: result[k]='Claimed' if k in claimed else 'Ready'
    return result

def pick(states,count=1):
    chosen=[]
    used=set()
    for k in sorted(order,key=lambda k:states[k]!='Claimed'):
        if states[k] in ('Ready','Claimed') and not locks(k)&used:
            chosen.append(k)
            used.update(locks(k))
            if len(chosen)>=count: break
    return chosen

def title(k):
    return f"[{k}] {cards[k]['title']}"

def body(k):
    c=cards[k]
    group=c['group']
    context=groups[group]['test']
    if group.startswith('I'): context=context.split(' Run every linked')[0]
    if group.startswith('R'): context=releases[c['m']-1][1]
    verify='Run the focused test first, then `ci/check --quick` before committing. Include the exact commands and results.'
    if c['lane']=='UI':
        verify='Run the component test, frozen install, typecheck, lint and static export. Capture both themes.'
    if c['lane']=='Docs':
        verify='Run `ci/check --quick` and record the revision and result of the documented procedure.'
    if c['live']:
        evidence='Attach redacted logs, tested revisions and observed results. Mark missing infrastructure as blocked. Fixture results cannot close this check.'
        verify=f'{verify} {evidence}' if c['lane']=='Docs' else evidence
    return f"""<!-- nx-mvp1:{k} -->
**{releases[c['m']-1][0]} · {c['repo']} · {group} · {groups[group]['title']}**

**Requires** {', '.join(c['deps']) or 'no prior task'}

**Own** {c['area']}

{c['work']}

**Pass when** {c['check']}

**Package context only**
{context}

- [ ] Limit changes to this task. Follow CONTRIBUTING.md and docs/CODING_STANDARD.md. Report any shared file edits before merging.
- [ ] {verify}
- [ ] Include task ID {k} in the PR or evidence. Close after merge or verified evidence.

Suggested Conventional Commit if files change
`{c['commit']}`
"""
