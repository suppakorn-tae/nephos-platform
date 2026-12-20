# Project administration

The queue works with one contributor. Only the maintainer needs to publish or refresh the shared GitHub Project. Use the repository Python environment with PyYAML. Run from nephos-platform with GitHub CLI authenticated as suppakorn-tae, write access to both repositories and Project access.

```sh
python3 tools/mvp1/github_board.py
python3 tools/mvp1/github_board.py --publish --all
python3 tools/mvp1/github_board.py --refresh
```

To check and repair the two repository links during an active import, run `python3 tools/mvp1/github_board.py --link-only`. It leaves issues, milestones and project items untouched. Future publications check these links automatically.

Preview is offline. Publication creates or resumes **Nephos × Strata · MVP 1**, creates version milestones for participating repositories and adds all remaining issues to the project. Expect a multi-hour run. Keep the terminal open. Use `--publish --batch 20` for a limited run. Run one publisher at a time. Keep the hidden issue markers. Full imports pause and resume on rate limits. After interruption, rerun the same command to repair missing items and continue. Imported issue text stays unchanged.

Group by milestone and filter Availability to Ready. Refresh after assignments, closures and blocker changes. The picker reads GitHub issues directly between refreshes. Availability considers prerequisites, the blocked label, assignments, reopened prerequisites and shared module or lab conflicts. Two claims on one exclusive resource block both until resolved. Assignments are advisory, so check again before editing. Use a single coordinator if several agents share one login.

## Native GitHub dependencies

Merge the coordination workflow and publish the task issues first. Stop any previous backfill with Ctrl+C. Run one copy from nephos-platform with issue write access to both repositories.

```sh
python3 tools/mvp1/dependencies.py --apply
```

Omit `--apply` for a read-only audit. Rerun the same command after an interruption. Each run reads live links in batches of 50 and writes only changes. Writes are serial and slow down after throttling. The final audit checks all 4,828 planned native links and fails on missing links, superseded direct links or stale coordination states.

GitHub limits a prerequisite to 100 dependents. Eight automated Nephos issues distribute the 738 affected tasks across groups of at most 95. Two groups track N01-06 for API contracts, three track N02-07 for dashboard screens and three track both N07-04 and Q01-04 for integration checks. The original 1,349 tasks, their briefs and the picker retain all original prerequisites.

The first run creates the `mvp1-coordination` label and any missing coordination issues. Keep their labels and hidden markers intact. The script verifies each replacement blocker before removing a direct link. For a full prerequisite, it frees only the slots needed to connect the groups first. It then verifies the group prerequisites, removes the remaining superseded links and fills gaps across both repositories. Unrelated manual links remain in place.

The MVP 1 coordination workflow runs on relevant issue changes, hourly and on manual dispatch. It closes each group when all its prerequisites are closed as completed without a `blocked` label. It reopens the group if a prerequisite reopens, is put on hold or is closed as unplanned.

## Issue labels

Publication creates missing labels and adds them to existing planned issues without removing custom labels. Refresh only updates availability. Each planned issue receives one area (runtime, api, ui, qa or release) and one work type (feature, test, build, docs or release). The `requires:live` label identifies live checks and release work. Filter with `label:"area:api" label:"type:test" availability:Ready`.

Use `blocked` for a manual hold and document the unblock condition. Dependencies and claims already determine Availability. Use milestones for target versions. Reserve Git tags for actual releases.

## Maintaining the plan

Edit source/foundation.txt for runtime packages, source/steps.txt for their ordered tasks and source/features.txt for operation and screen ownership. The generator reads this repository's OpenAPI and TSV. Every MVP 1 operation and screen must appear once. The shared dependency graph should end at R8-ship.

```sh
python3 tools/mvp1/render.py
python3 -m unittest discover -s tools/mvp1
```

When changing the shared plan, also export the Strata copy with `--strata /path/to/strata` and review both diffs. This second checkout is only needed to regenerate both copies. Keep issue IDs stable after publication. Each repository has its own index and task pages. Code changes do not require regeneration.
