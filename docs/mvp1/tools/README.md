# Project administration

The queue works with one contributor. Only the maintainer needs to publish or refresh the shared GitHub Project. Use the repository Python environment with PyYAML. Run from nephos-platform with GitHub CLI authenticated as suppakorn-tae, write access to both repositories and Project access.

```sh
python3 docs/mvp1/tools/github_board.py
python3 docs/mvp1/tools/github_board.py --publish --batch 20
python3 docs/mvp1/tools/github_board.py --refresh
```

Preview is offline. Publication creates or resumes **Nephos × Strata · MVP 1**, creates version milestones for participating repositories and adds the next batch of issues to the project. Start with the five independent tasks and the first dependency chain. Publish another batch before running out. Run one publisher at a time. Keep the hidden issue markers. Resume after rate limits reset. Imported issue text stays unchanged.

Group by milestone and filter Availability to Ready. Refresh after assignments, closures and blocker changes. The picker reads GitHub issues directly between refreshes. Availability considers prerequisites, the blocked label, assignments, reopened prerequisites and shared module or lab conflicts. Two claims on one exclusive resource block both until resolved. Assignments are advisory, so check again before editing. Use a single coordinator if several agents share one login.

## Maintaining the plan

Edit source/foundation.txt for runtime packages, source/steps.txt for their ordered tasks and source/features.txt for operation and screen ownership. The generator reads this repository's OpenAPI and TSV. Every MVP 1 operation and screen must appear once. The shared dependency graph should end at R8-ship.

```sh
python3 docs/mvp1/tools/render.py
python3 -m unittest discover -s docs/mvp1/tools
```

When changing the shared plan, also export the Strata copy with `--strata /path/to/strata` and review both diffs. This second checkout is only needed to regenerate both copies. Keep issue IDs stable after publication. Each repository has its own index and task pages. Code changes do not require regeneration.
