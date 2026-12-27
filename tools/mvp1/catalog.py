"""Build the MVP 1 backlog from the application contracts."""
from pathlib import Path
import csv, re, yaml
from collections import Counter
from graphlib import TopologicalSorter

HERE = Path(__file__).resolve().parent
API = HERE.parents[1] / 'api'
spec = yaml.safe_load((API/'nephos-api.yaml').read_text())
ops = {o['operationId']:(verb.upper(),path,o) for path,p in spec['paths'].items()
       for verb,o in p.items() if isinstance(o,dict) and o.get('x-mvp')==1}
screens = {r['code']:r['title'] for r in csv.DictReader((API/'src/hifi-screens.tsv').read_text().splitlines(),delimiter='\t') if r['mvp']=='1'}
releases = [
('v0.1.0','Standalone cluster','Install on a clean host. Initialize, join and restart three voters. Transfer leadership, isolate the former leader and prove only the quorum can commit. Check both locked builds and static shell. Ship Strata only.'),
('v0.2.0','First managed cluster','Activate separate empty clusters in shared and segmented mode. Verify one holder per address on the same leader, including after transfer. Sign in locally and via OIDC, switch projects, revoke membership and lose quorum. Keep authorized reads working. Replay events and exercise both cancellation outcomes.'),
('v0.3.0','Provisioning prerequisites','Enroll a worker, configure storage, enable a verified image and select placement. Race allocations. Confirm isolated networks, guest VIP takeover, nested reservation recovery and device inventory.'),
('v0.4.0','First Orb','Create through the exported dashboard. Boot on KVM, test watcher and writer permissions, attach and grow a disk, cold move, detach hardware and delete. Verify zero leaked allocations.'),
('v0.5.0','Data recovery','Snapshot, roll back, back up and restore a known file. Compare its digest. Recover a database copy and an independent encrypted system archive. Verify ownership, pending operations and lost-mount refusal.'),
('v0.6.0','Feature complete','Trigger an incident from a real workload, acknowledge it and trace activity. Require passing evidence for all 205 operations and 282 screens, including C1–C53. Freeze MVP 1 scope.'),
('v1.0.0-rc.1','Release candidate','Run every previous demonstration on a clean install and an upgrade. Repeat under faults. Record artifacts, checksums, performance and unresolved defects. Any release fix requires another tested candidate.'),
('v1.0.0','MVP 1','Verify the approved candidate hashes, final contract pin and release evidence. Promote unchanged builds, publish compatibility and recovery instructions and verify a fresh install from published artifacts.')]
cards={}
def add(key,m,title,deps,area,test,details='',lane='Runtime'):
    assert key not in cards
    cards[key]=dict(m=m,title=title,deps=deps.split(),area=area,test=test,details=details,lane=lane,
                    repo='strata' if key.startswith('S') else 'nephos-platform')

for line in (HERE/'source/foundation.txt').read_text().splitlines():
    k,m,t,d,a,b=line.split('|')
    add(k,int(m),t,d,a,b,lane='QA' if k.startswith('Q') else 'Runtime')

quality = {}
for line in (HERE/'source/quality.txt').read_text().splitlines():
    key, milestone, kind, mode, title, deps, area, work, check = line.split('|')
    add(key, int(milestone), title, deps, area, check,
        lane={'docs': 'Docs', 'test': 'QA'}[kind])
    quality[key] = (kind, {'local': False, 'live': True}[mode], work)

def expand(expr):
    for part in expr.split(','):
        a,_,b=part.partition('-')
        yield from range(int(a),int(b or a)+1)

owned,shown=[],[]
for line in (HERE/'source/features.txt').read_text().splitlines():
    i,m,title,ids,views,deps,test=line.split('|')
    m=int(m)
    names=ids.split() if ids!='-' else []
    codes=[p[0]+str(n) for p in views.split() for n in expand(p[1:])]
    owned.extend(names)
    shown.extend(codes)
    if names:
        add('B'+i,m,title,deps,'Rust feature module '+i,test,names,'API')
    add('U'+i,m,title,'N02','web feature '+i,test,codes,'UI')
assert Counter(owned)==Counter(ops.keys()) and len(ops)==205
assert Counter(shown)==Counter(screens.keys()) and len(screens)==282
cards['N07']['deps'].append('B01')
# Give each team a live integration gate independent of the full release.
for idx,(m,group,topic,extra,scenario) in enumerate([
    (2,'01 11','Session and shell','','Exercise G1–G3 first. Test two accounts, unauthorized direct loads, static refresh and logout.'),
    (2,'02 03 04','Identity','','Switch between OIDC and local sign-in. Revoke an active account and check protected pages.'),
    (2,'05 06 07','Project access','','Change owners while switching projects. Verify isolation, quota defaults and deletion guards.'),
    (2,'08 09 10','Control plane','','Drop the event stream during a job. Reconnect after leader transfer and compare committed state.'),
    (3,'12 13 17','Fleet','S09','Enroll a worker and lose it during device assignment. Compare capacity before and after recovery.'),
    (3,'14 15 16 24','Catalog','S10','Try corrupted and valid images. Verify that only usable artifacts can satisfy placement.'),
    (3,'18 19 20 21 22 23','Networking','S11','Use disposable endpoints for isolation, overlap recovery, rule changes and address races. Repeat with guests in the Orb gate.'),
    (4,'25 26 27 30','Orb lifecycle','B28 B29 B32','Exercise C12 detach with names, confirmation and refreshed device list. Race start, move and delete. Check IP, DNS and hardware cleanup.'),
    (4,'28 29','Console and relocation','B06','Revoke a writer during attach and interrupt a move between real nodes. Verify source preservation.'),
    (4,'31 32','Storage','','Verify persistence across detach and reconnect to the same guest.'),
    (5,'33 34 35 36','Recovery','','Restore guest data and control-plane state separately. Test managed NFSv4, SMB3, USB and existing mounts, independent encrypted archives, offline recovery and missing mounts. Verify references and ownership after reconciliation.'),
    (6,'37 38 39 40','Monitoring','','Trigger and clear an alert from a guest and check the notification cursor after reconnect.'),
    (6,'41','Audit','B25','Trace actual activity in both project and admin views. Switch projects and verify isolation.')
],1):
    deps=['N07','Q01']+extra.split()
    for i in group.split():
        deps.extend(k+i for k in ('U','B') if k+i in cards)
    add(f'I{idx:02}',m,topic+' integration',' '.join(deps),'isolated browser suite '+str(idx),
        scenario+' Run every linked UI case through axum on a real store and the released RPC pin. Check role boundaries and retry outcomes. Attach an ID-indexed report. Reopen failing work with a minimal reproduction.',lane='QA')

for m,(version,title,gate) in enumerate(releases,1):
    keys=[k for k,c in cards.items() if c['m']==m]
    if m==4: keys.append('I07')
    if m>1: keys.append('R'+str(m-1))
    add('R'+str(m),m,title,' '.join(keys),'integration and release evidence',gate,
        'Pair each U ticket with its B partner on live data. Exercise cross-feature interactions, including any deferred fixture cases. Attach commit IDs, tested Strata tag, digest, CI URLs, reproduction steps and rollback evidence. Block on any failure. For v0.1.0 the dashboard is a build check only.','Release')
order=list(TopologicalSorter({k:c['deps'] for k,c in cards.items()}).static_order())
assert all(cards[d]['m']<=c['m'] for c in cards.values() for d in c['deps'])
