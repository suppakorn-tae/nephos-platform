"""Preview, publish and refresh the shared GitHub Project."""
import argparse, json, subprocess, time
from tasks import cards, order, releases, body, title, status
import re

OWNER='suppakorn-tae'
TITLE='Nephos × Strata · MVP 1'
repos=['strata','nephos-platform']
LABELS = {
    'area:runtime': ('1D4ED8', 'Strata daemon or Nephos platform services'),
    'area:api': ('2563EB', 'API handler or contract coverage'),
    'area:ui': ('7C3AED', 'Dashboard screen and interaction'),
    'area:qa': ('047857', 'Integration, recovery or evidence'),
    'area:docs': ('0075CA', 'User, operator and contributor documentation'),
    'area:release': ('92400E', 'Release verification and promotion'),
    'type:feature': ('0E8A16', 'Implement product behavior'),
    'type:test': ('BFDADC', 'Test behavior or verify evidence'),
    'type:build': ('C5DEF5', 'Build, packaging or contract delivery'),
    'type:docs': ('D4C5F9', 'Documentation and runbooks'),
    'type:release': ('F9D0C4', 'Release milestone gate'),
    'requires:live': ('FBCA04', 'Requires live evidence or access to release infrastructure'),
    'blocked': ('B60205', 'Manual hold until the documented blocker is resolved'),
}


def labels_for(k):
    card = cards[k]
    kind = card['commit'].split('(', 1)[0]
    kind = {'feat': 'feature', 'chore': 'release'}.get(kind, kind)
    names = ['area:' + card['lane'].lower(), 'type:' + kind]
    if card['live']:
        names.append('requires:live')
    return names


def ensure_labels(repo, path):
    pages = gh('api', '--paginate', '--slurp', path + '/labels?per_page=100')
    existing = {label['name'].lower() for page in pages for label in page}
    wanted = {'blocked'}
    for k, card in cards.items():
        if card['repo'] == repo:
            wanted.update(labels_for(k))
    for name in sorted(wanted - existing):
        color, description = LABELS[name]
        gh('api', path + '/labels', '-f', 'name=' + name, '-f', 'color=' + color,
           '-f', 'description=' + description)
        time.sleep(1)


def label_args(names):
    return [arg for name in names for arg in ('-f', 'labels[]=' + name)]


def backfill_labels(k, issue, path):
    existing = {label['name'].lower() for label in issue['labels']}
    missing = [name for name in labels_for(k) if name not in existing]
    if missing:
        gh('api', f"{path}/issues/{issue['number']}/labels", *label_args(missing))
        time.sleep(1)


def gh(*args):
    try:
        out=subprocess.check_output(['gh',*map(str,args)],text=True,stderr=subprocess.PIPE)
    except subprocess.CalledProcessError as error:
        print(error.stderr.strip(),flush=True)
        raise
    return json.loads(out or 'null')

def pages(path):
    return [x for page in gh('api','--paginate','--slurp',path+'?state=all&per_page=100') for x in page]

def project(cmd,*args):
    return gh('project',cmd,*args,'--owner',OWNER,'--format','json')

def one(items,field,value):
    found=[i for i in items if i[field]==value]
    if len(found)>1: raise ValueError(f'Ambiguous {value}')
    return found[0] if found else None

def linked_repos(project_id):
    query = """query($id: ID!, $endCursor: String) {
      node(id: $id) {
        ... on ProjectV2 {
          repositories(first: 100, after: $endCursor) {
            nodes { nameWithOwner }
            pageInfo { hasNextPage endCursor }
          }
        }
      }
    }"""
    pages = gh('api', 'graphql', '--paginate', '--slurp',
               '-f', 'query=' + query, '-f', 'id=' + project_id)
    return {r['nameWithOwner'].lower() for page in pages
            for r in page['data']['node']['repositories']['nodes']}


def link_repos(p):
    expected = {f'{OWNER}/{r}' for r in repos}
    missing = expected - linked_repos(p['id'])
    for name in sorted(missing):
        subprocess.run(['gh', 'project', 'link', str(p['number']), '--owner', OWNER,
                        '--repo', name.split('/')[1]], check=True)
    if missing and expected - linked_repos(p['id']):
        raise SystemExit('Could not verify both project links')
    print('Linked repositories verified:', ', '.join(sorted(expected)), flush=True)


def collect_issues(issues, r, path):
    rows = pages(path+'/issues')
    for issue in rows:
        if 'pull_request' in issue: continue
        match=re.search(r'<!-- nx-mvp1:([\w-]+) -->',issue['body'] or '')
        if not match: continue
        k=match[1]
        if k not in cards or cards[k]['repo']!=r: raise ValueError('Unknown issue marker '+k)
        if k in issues: raise ValueError('Duplicate '+k)
        issues[k]=issue
    return rows


def update_briefs(keys):
    unknown = set(keys) - cards.keys()
    if unknown:
        raise SystemExit('Unknown task IDs: ' + ', '.join(sorted(unknown)))
    if gh('api','user')['login'] != OWNER:
        raise SystemExit('Check gh account')
    paths = {repo: f'repos/{OWNER}/{repo}' for repo in {cards[k]['repo'] for k in keys}}
    issues = {}
    for repo, path in sorted(paths.items()):
        collect_issues(issues, repo, path)
    updates = []
    for k in keys:
        issue = issues.get(k)
        if issue is None:
            raise SystemExit('Issue is missing for ' + k)
        existing = issue['body']
        footer = re.search(r'\nSuggested Conventional Commit if files change\n`[^`\n]+`(?:\n|$)', existing)
        if not existing.startswith(f'<!-- nx-mvp1:{k} -->\n') or not footer:
            raise SystemExit('Review the generated brief boundary for ' + k)
        path = paths[cards[k]['repo']] + f"/issues/{issue['number']}"
        updates.append((k, issue, path, body(k) + existing[footer.end():]))
    for k, issue, path, replacement in updates:
        if issue['title'] != title(k) or issue['body'] != replacement:
            gh('api', path, '-X', 'PATCH', '-f', 'title=' + title(k), '-f', 'body=' + replacement)
        if not cards[k]['live'] and any(label['name'] == 'requires:live' for label in issue['labels']):
            gh('api', path + '/labels/requires:live', '-X', 'DELETE')
        print('Brief synchronized', k, issue['html_url'], flush=True)


def sync(create, batch=20, link_only=False):
    if gh('api','user')['login']!=OWNER: raise SystemExit('Check gh account')
    paths={r:f'repos/{OWNER}/{r}' for r in repos}
    for path in paths.values():
        repo=gh('api',path)
        if not repo['has_issues'] or not repo['permissions']['push'] or repo['archived']:
            raise SystemExit('Need issue and milestone access to '+path)
    projects=project('list','--limit',1000)['projects']
    p=one(projects,'title',TITLE)
    if not p:
        if not create: raise SystemExit('Project missing')
        p=project('create','--title',TITLE)
    num=p['number']
    print(p['url'],flush=True)
    if create or link_only:
        link_repos(p)
    if link_only:
        return
    field=one(project('field-list',num,'--limit',100)['fields'],'name','Availability')
    if not field and create:
        field=project('field-create',num,'--name','Availability','--data-type','SINGLE_SELECT','--single-select-options','Ready,Blocked,Claimed,Done')
        field=one(project('field-list',num,'--limit',100)['fields'],'name','Availability')
    options={o['name']:o['id'] for o in field['options']}
    if not {'Ready','Blocked','Claimed','Done'}<=options.keys(): raise SystemExit('Check Availability options')
    issues={}
    milestones={}
    for r,path in paths.items():
        if create: ensure_labels(r,path)
        existing=pages(path+'/milestones')
        for m,(v,t,g) in enumerate(releases,1):
            if not any(c['repo']==r and c['m']==m for c in cards.values()): continue
            ms=one(existing,'title',v)
            if not ms and create:
                ms=gh('api',path+'/milestones','-f','title='+v,'-f','description='+t+' · '+g)
                time.sleep(1)
            if ms: milestones[r,m]=ms['number']
        collect_issues(issues,r,path)
    remaining=[k for k in order if k not in issues]
    # Include each independent starting task in the first batch.
    remaining.sort(key=lambda k: bool(cards[k]['deps']))
    done={k for k,x in issues.items() if x['state']=='closed' and x.get('state_reason')!='not_planned'}
    claimed={k for k,x in issues.items() if x['assignees']}
    holds={k for k,x in issues.items() if any(l['name'].lower()=='blocked' for l in x['labels']) or x.get('state_reason')=='not_planned'}
    states=status(done,claimed,holds)
    items={i['content'].get('url'):i for i in project('item-list',num,'--limit',5000)['items']}
    def attach(k,x):
        url=x['html_url']
        item=items.get(url)
        if not item:
            if not create: raise SystemExit('Missing board item '+k)
            item=project('item-add',num,'--url',url)
            time.sleep(1)
        value=states[k]
        if item.get('availability',item.get('Availability'))!=value:
            gh('project','item-edit','--id',item['id'],'--project-id',p['id'],'--field-id',field['id'],'--single-select-option-id',options[value],'--format','json')
            time.sleep(1)
    # Repair interrupted imports before creating more issues.
    for k,x in issues.items():
        if create: backfill_labels(k,x,paths[cards[k]['repo']])
        attach(k,x)
    for k in remaining[:batch] if create else []:
        c=cards[k]
        r=c['repo']
        links=' '.join(f"[{d}]({issues[d]['html_url']})" for d in c['deps'])
        content=body(k)
        if links: content+='\nPrerequisite issues · '+links+'\n'
        issues[k]=gh('api',paths[r]+'/issues','-f','title='+title(k),'-f','body='+content,'-F',f"milestone={milestones[r,c['m']]}",*label_args(labels_for(k)))
        print(len(issues),'of',len(cards),k,issues[k]['html_url'],flush=True)
        time.sleep(3)
        attach(k,issues[k])
    available={k:v for k,v in states.items() if k in issues}
    print('Published',len(issues),'of',len(cards))
    print('Next unassigned', next((k for k in order if available.get(k)=='Ready'), 'none'))

def publish_all():
    # Re-read remote markers after throttling. Never retry an uncertain POST directly.
    delay=60
    while True:
        try:
            return sync(True,None)
        except subprocess.CalledProcessError as error:
            message=(error.stderr or '').lower()
            if not any(term in message for term in ('rate limit','rate_limit','http 429','too many requests')):
                raise
            print(f'GitHub throttled the import. Resuming in {delay}s.',flush=True)
            time.sleep(delay)
            delay=min(3600,delay*2)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--publish',action='store_true')
    mode.add_argument('--refresh',action='store_true')
    mode.add_argument('--link-only',action='store_true',help='Verify and repair repository links without touching issues')
    mode.add_argument('--update-briefs',nargs='+',metavar='TASK',help='Update generated text on specific published issues')
    size=parser.add_mutually_exclusive_group()
    size.add_argument('--batch',type=int,default=20)
    size.add_argument('--all',action='store_true',help='Publish every remaining issue and resume after rate limits')
    args=parser.parse_args()
    if args.all and not args.publish: parser.error('--all requires --publish')
    if not 1<=args.batch<=50: parser.error('choose 1 to 50 issues per batch')
    if args.publish or args.refresh or args.link_only or args.update_briefs:
        try:
            if args.update_briefs:
                update_briefs(list(dict.fromkeys(args.update_briefs)))
            elif args.refresh:
                import activity
                activity.sync(activity.load(), *activity.board())
            elif args.all: publish_all()
            else: sync(args.publish,args.batch,args.link_only)
        except subprocess.CalledProcessError: raise SystemExit('GitHub request failed. Check access and retry.')
    else:
        print(len(cards),'planned. First batch:')
        for k in sorted(order,key=lambda k: bool(cards[k]['deps']))[:args.batch]: print(cards[k]['repo'], title(k))
