"""Export and check the standalone Strata copies of Nephos Project tools."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess

HERE = Path(__file__).resolve().parent
FILES = ('activity.py', 'next.py', 'test_activity.py')


def export_tools(target):
    target.mkdir(parents=True, exist_ok=True)
    if target.resolve() != HERE:
        for name in FILES:
            shutil.copyfile(HERE / name, target / name)


def check_published():
    # Read only file metadata from one directory listing. Never execute remote code.
    rows = json.loads(subprocess.check_output([
        'gh', 'api', 'repos/suppakorn-tae/strata/contents/tools/mvp1?ref=main']))
    published = {row['name']: row['sha'] for row in rows if row['type'] == 'file'}
    changed = []
    for name in FILES:
        blob = subprocess.check_output(
            ['git', 'hash-object', '--no-filters', str(HERE / name)], text=True).strip()
        if published.get(name) != blob:
            changed.append(name)
    if changed:
        raise SystemExit('Strata Project tools differ: ' + ', '.join(changed) +
                         '. Review the diff and run python3 tools/mvp1/shared.py --export ../strata')
    print(f'All {len(FILES)} shared Project files match Strata main.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--check', action='store_true')
    mode.add_argument('--export', type=Path, metavar='STRATA')
    args = parser.parse_args()
    if args.check:
        check_published()
    else:
        if not (args.export / 'contracts/strata/v1').is_dir():
            parser.error('expected Strata checkout')
        export_tools(args.export / 'tools/mvp1')
