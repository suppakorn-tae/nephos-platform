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

After all issues are published, run from nephos-platform with issue write access to both repositories.

```sh
python3 tools/mvp1/dependencies.py --apply
```

Omit `--apply` for a read-only audit. This separate step matches hidden markers across both repositories, adds missing **Blocked by** links and checks the result. It preserves other relationships and leaves issue text, labels and Project fields alone. It stops before writing if any planned issue is missing or ambiguous.

GitHub limits each prerequisite to 100 outgoing blocking relationships. Before writing, the script reads live counts for prerequisites with more than 100 planned dependents. Existing links take priority. It fills remaining slots in plan order and remembers any additional limit reported by GitHub during the run. Stop an older process with Ctrl+C before resuming.

The final summary separates native links, body-only links and missing links. At capacity, a body-only link counts only when the dependent issue contains the published Markdown link to the correct prerequisite. These links do not populate GitHub’s **Blocked by** field. Use the task picker or refreshed Project Availability to check all prerequisites. Neither relies on the native list. Without unrelated links taking slots, the current plan fits 4,474 native links and needs 617 body-only links across N01-06, N02-07, N07-04 and Q01-04.

The script reads up to 50 issues per GraphQL query and verifies only changed issues. Writes are serial, with a one-second minimum pause. After throttling, the script waits for GitHub’s retry or reset time when available, rereads the batch, and gradually returns to normal speed. Rerun the same command after interruption.

Allow several hours for a full backfill. GitHub’s [general content creation limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#about-secondary-rate-limits) may constrain throughput to 500 writes per hour. Actual limits vary by endpoint. Other validation errors are logged and rechecked. Missing links and incomplete runs exit nonzero. Use `--strict` to also exit nonzero when any dependency is body-only.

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
