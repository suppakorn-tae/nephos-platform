"""Export compact, independently usable repository guides."""
import json
from shared import export_tools
from pathlib import Path
from tasks import HERE, releases, cards, groups, order, members, rank, body, locks, followups

def export(repo_root,repo):
    root=repo_root/"docs/mvp1"
    tools=repo_root/"tools/mvp1"
    export_tools(tools)
    root.mkdir(parents=True,exist_ok=True)
    items={}
    # Give inserted work a suffix so existing printed order references stay stable.
    positions = {}
    row = suffix = 0
    for k in order:
        if followups.get(k, {}).get('insert'):
            suffix += 1
            positions[k] = f'{row}.{suffix}'
        else:
            row += 1
            suffix = 0
            positions[k] = str(row)
        c=cards[k]
        items[k]=dict(repo=c['repo'],deps=c['deps'],locks=sorted(locks(k)),
                      file=f"{releases[c['m']-1][0]}/{c['group']}.md")
    (tools/'index.json').write_text('{"repo": '+json.dumps(repo)+', "tasks": {\n'+',\n'.join(json.dumps(k)+': '+json.dumps(v) for k,v in items.items())+'\n}}'+'\n')
    intro=['# MVP 1 · '+repo,'','Run `python3 tools/mvp1/next.py` from the repository root to read one available issue. Use `--inventory --all-repos` for every live GitHub issue, including closed work and automated gates. Unplanned issues use `GH-REPO-NUMBER` until registered. [Agent instructions](../../AGENTS.md) · [Architecture](../design/README.md)','','Milestone | Focus | Tasks here','---|---|---:']
    intro[2:2] = ['MVP 1 provisions IPv4 workloads. Full IPv6 support is the first priority immediately after MVP 1. Multiple vNICs per workload remain parked.', '']
    if repo=='nephos-platform':
        intro.insert(2,'[Implementation rules](../design/handoff.md) · [Project administration](../../tools/mvp1/README.md)\n')
    for m,(version,title,demo) in enumerate(releases,1):
        if repo == "strata" and title == "First Orb":
            title = "First VM"
        selected=[k for k in order if cards[k]['m']==m and cards[k]['repo']==repo]
        path=root/version
        if not selected:
            intro.append(f'{version} | {title} | —')
            continue
        path.mkdir(exist_ok=True)
        intro.append(f'[{version}]({version}/README.md) | {title} | {len(selected)}')
        lines=[f'# {version} · {title}','','[Roadmap](../README.md)','',demo,'','Area | Package | Tasks','---|---|---:']
        packages=list(dict.fromkeys(cards[k]['group'] for k in selected))
        for group in packages:
            g=groups[group]
            lines.append(f"{g['lane']} | [{group} · {g['title']}]({group}.md) | {len(members[group])}")
        (path/'README.md').write_text('\n'.join(lines)+'\n')
        for group in packages:
            rows=['# '+group+' · '+groups[group]['title'],'','[Milestone](README.md)','','Order | Task','---:|---']
            for k in sorted(members[group],key=rank.get):
                rows.append(f"{positions[k]} | [{k} · {cards[k]['title']}](#{k.lower()})")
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
    export(HERE.parents[1],'nephos-platform')
    if args.strata:
        if not (args.strata/'contracts/strata/v1').is_dir(): parser.error('expected Strata checkout')
        export(args.strata,'strata')
