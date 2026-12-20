"""Export compact, independently usable repository guides."""
import json
import shutil
from pathlib import Path
from tasks import HERE, releases, cards, groups, order, members, rank, body, locks

def export(root,repo):
    root.mkdir(parents=True,exist_ok=True)
    if root!=HERE: shutil.copyfile(HERE/'next.py',root/'next.py')
    items={}
    for k in order:
        c=cards[k]
        items[k]=dict(repo=c['repo'],deps=c['deps'],locks=sorted(locks(k)),
                      file=f"{releases[c['m']-1][0]}/{c['group']}.md")
    (root/'index.json').write_text('{"repo": '+json.dumps(repo)+', "tasks": {\n'+',\n'.join(json.dumps(k)+': '+json.dumps(v) for k,v in items.items())+'\n}}'+'\n')
    intro=['# MVP 1 · '+repo,'','Run `python3 docs/mvp1/next.py` from the repository root to read one available issue. [Agent instructions](../../AGENTS.md) · [Architecture](architecture.pdf)','','Milestone | Focus | Tasks here','---|---|---:']
    if repo=='nephos-platform':
        intro.insert(2,'[Implementation rules](handoff.md) · [Project administration](tools/README.md)\n')
    for m,(version,title,demo) in enumerate(releases,1):
        selected=[k for k in order if cards[k]['m']==m and cards[k]['repo']==repo]
        path=root/version
        if not selected:
            intro.append(f'{version} | {title} | —')
            continue
        path.mkdir(exist_ok=True)
        intro.append(f'[{version}]({version}/README.md) | {title} | {len(selected)}')
        lines=[f'# {version} · {title}','','[Roadmap](../README.md)','',demo,'','Order | Task | Package','---:|---|---']
        for k in selected:
            c=cards[k]
            group=c['group']
            lines.append(f"{rank[k]} | [{k} · {c['title']}]({group}.md#{k.lower()}) | {groups[group]['title']}")
        (path/'README.md').write_text('\n'.join(lines)+'\n')
        for group in dict.fromkeys(cards[k]['group'] for k in selected):
            rows=['# '+group+' · '+groups[group]['title'],'','[Milestone](README.md)']
            for k in sorted(members[group],key=rank.get):
                rows.extend(['','## '+k,'','**'+cards[k]['title']+'**','','\n'.join(line.rstrip() for line in body(k).splitlines())])
            (path/(group+'.md')).write_text('\n'.join(rows))
    intro += ['','Numbers follow the shared solo order across repositories. Skip blocked work. Packages group related issues and do not require separate teams.']
    (root/'README.md').write_text('\n'.join(intro)+'\n')

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument('--strata',type=Path,help='Optional path to the Strata repository')
    args=parser.parse_args()
    export(HERE,'nephos-platform')
    if args.strata:
        if not (args.strata/'contracts/strata/v1').is_dir(): parser.error('expected Strata checkout')
        export(args.strata/'docs/mvp1','strata')
