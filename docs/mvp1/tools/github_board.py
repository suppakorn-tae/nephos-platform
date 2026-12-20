"""Preview, publish and refresh the shared GitHub Project."""
import argparse, json, subprocess, time
from tasks import cards, order, releases, body, title, status, pick
import re

OWNER='suppakorn-tae'
TITLE='Nephos × Strata · MVP 1'
repos=['strata','nephos-platform']
def gh(*args):
    out=subprocess.check_output(['gh',*map(str,args)],text=True)
    return json.loads(out or 'null')

def pages(path):
    return [x for page in gh('api','--paginate','--slurp',path+'?state=all&per_page=100') for x in page]

def project(cmd,*args):
    return gh('project',cmd,*args,'--owner',OWNER,'--format','json')

def one(items,field,value):
    found=[i for i in items if i[field]==value]
    if len(found)>1: raise ValueError(f'Ambiguous {value}')
    return found[0] if found else None

def sync(create, batch=20):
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
    field=one(project('field-list',num,'--limit',100)['fields'],'name','Availability')
    if not field and create:
        field=project('field-create',num,'--name','Availability','--data-type','SINGLE_SELECT','--single-select-options','Ready,Blocked,Claimed,Done')
        field=one(project('field-list',num,'--limit',100)['fields'],'name','Availability')
    options={o['name']:o['id'] for o in field['options']}
    if not {'Ready','Blocked','Claimed','Done'}<=options.keys(): raise SystemExit('Check Availability options')
    issues={}
    milestones={}
    for r,path in paths.items():
        existing=pages(path+'/milestones')
        for m,(v,t,g) in enumerate(releases,1):
            if not any(c['repo']==r and c['m']==m for c in cards.values()): continue
            ms=one(existing,'title',v)
            if not ms and create:
                ms=gh('api',path+'/milestones','-f','title='+v,'-f','description='+t+' · '+g)
                time.sleep(1)
            if ms: milestones[r,m]=ms['number']
        for issue in pages(path+'/issues'):
            if 'pull_request' in issue: continue
            match=re.search(r'<!-- nx-mvp1:([\w-]+) -->',issue['body'] or '')
            if not match: continue
            k=match[1]
            if k not in cards or cards[k]['repo']!=r: raise ValueError('Unknown issue marker '+k)
            if k in issues: raise ValueError('Duplicate '+k)
            issues[k]=issue
    remaining=[k for k in order if k not in issues]
    # Include each independent starting task in the first batch.
    remaining.sort(key=lambda k: bool(cards[k]['deps']))
    for k in remaining[:batch] if create else []:
        c=cards[k]
        r=c['repo']
        links=' '.join(f"[{d}]({issues[d]['html_url']})" for d in c['deps'])
        content=body(k)
        if links: content+='\nPrerequisite issues · '+links+'\n'
        issues[k]=gh('api',paths[r]+'/issues','-f','title='+title(k),'-f','body='+content,'-F',f"milestone={milestones[r,c['m']]}")
        print(k,issues[k]['html_url'],flush=True)
        time.sleep(3)
    done={k for k,x in issues.items() if x['state']=='closed' and x.get('state_reason')!='not_planned'}
    claimed={k for k,x in issues.items() if x['assignees']}
    holds={k for k,x in issues.items() if any(l['name'].lower()=='blocked' for l in x['labels']) or x.get('state_reason')=='not_planned'}
    states=status(done,claimed,holds)
    items={i['content'].get('url'):i for i in project('item-list',num,'--limit',5000)['items']}
    for k,x in issues.items():
        url=x['html_url']
        item=items.get(url)
        if not item:
            if not create: raise SystemExit('Missing board item '+k)
            item=project('item-add',num,'--url',url)
            time.sleep(1)
        value=states[k]
        if item.get('availability')!=value:
            gh('project','item-edit','--id',item['id'],'--project-id',p['id'],'--field-id',field['id'],'--single-select-option-id',options[value],'--format','json')
            time.sleep(1)
    available={k:v for k,v in states.items() if k in issues}
    print('Published',len(issues),'of',len(cards))
    print('Next unassigned', next((k for k in order if available.get(k)=='Ready'), 'none'))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--publish',action='store_true')
    mode.add_argument('--refresh',action='store_true')
    parser.add_argument('--batch',type=int,default=20)
    args=parser.parse_args()
    if not 1<=args.batch<=50: parser.error('choose 1 to 50 issues per batch')
    if args.publish or args.refresh:
        try: sync(args.publish,args.batch)
        except subprocess.CalledProcessError: raise SystemExit('GitHub request failed. Check access and retry.')
    else:
        print(len(cards),'planned. First batch:')
        for k in sorted(order,key=lambda k: bool(cards[k]['deps']))[:args.batch]: print(cards[k]['repo'], title(k))
