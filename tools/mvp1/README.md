# Project administration

The queue works with one contributor. Only the maintainer needs to publish or refresh the shared GitHub Project. Use the repository Python environment with PyYAML. Run from nephos-platform with GitHub CLI authenticated as suppakorn-tae, write access to both repositories and Project access.

```sh
python3 tools/mvp1/github_board.py
python3 tools/mvp1/github_board.py --publish --all
python3 tools/mvp1/activity.py setup
python3 tools/mvp1/github_board.py --refresh
```

To check and repair the two repository links during an active import, run `python3 tools/mvp1/github_board.py --link-only`. It leaves issues, milestones and project items untouched. Future publications check these links automatically.

Preview is offline. Publication creates or resumes **Nephos × Strata · MVP 1**, creates version milestones for participating repositories and adds all remaining issues to the project. Expect a multi-hour run. Keep the terminal open. Use `--publish --batch 20` for a limited run. Run one publisher at a time. Keep the hidden issue markers. Full imports pause and resume on rate limits. After interruption, rerun the same command to repair missing items and continue. Imported issue text stays unchanged.

Group by milestone and filter Availability to Ready. The picker reads GitHub issues directly between refreshes. Availability considers prerequisites, the blocked label, assignments, reopened prerequisites and shared module or lab conflicts. Two claims on one exclusive resource block both until resolved. Assignments are advisory, so check again before editing. Use a single coordinator if several agents share one login.

## Live issue coverage

Run `python3 tools/mvp1/next.py --inventory --all-repos` to list every issue, including closed work, assignments and automated coordination gates. The normal picker offers ready work only. Issues without a plan marker use `GH-strata-N` or `GH-nephos-platform-N` until registered. Inspect the live brief with `--show ID` in the owning checkout. Claim and release these IDs through activity.py using the usual branch and worker arguments. These claims use GitHub assignments and handoff comments. Only registered tasks get MVP Project cards. Automated gates cannot be claimed.

Use the canonical follow-up process for planned tasks. Set `insert` to true for an extra row between published order numbers and `live` to true for lab evidence. Merge both indexes before applying the exact generated markers to existing issues. Never republish those issues as duplicates.

## Screen briefs

Read the matching `U*` section in [the local plan](../../docs/mvp1/README.md) even when an older GitHub issue has only an image or a flat operation list. The generator combines [screen cases and flow owners](../../docs/design/ux/inventory.md), [API schemas and roles](../../api/nephos-api.yaml), milestone assignments and [parent data and interaction rules](ui_handoff.py). Parent data comes from the owning view. A prior action explains how a result arrived. A deferred operation belongs to a later milestone. Screen tasks use typed props and callbacks, with example data only in tests.

After updating the inventory or contract, run `python3 tools/mvp1/render.py` and `python3 -B -m unittest discover -s tools/mvp1`. Inspect the generated plan before publication. Rendering files locally leaves existing issues unchanged.

## Automatic Project updates

After publication, run `python3 tools/mvp1/activity.py setup` once as owner. It adds missing Status choices, preserves existing option IDs and updates the planned cards in batches. Rerun after interruption. Both repositories support [claim and release](../../AGENTS.md#claim-and-release) with a Project-authorized local `gh` session. Claiming writes the assignment and a handoff comment with agent, model, effort and branch. Release checks the latest claim and removes only the caller’s assignment.

The first claim builds a task-to-issue ID map in the common Git directory
(`mvp1-issue-ids.json`). Linked worktrees share it. The map contains no
credentials or issue state. Claims read the target, its full prerequisite chain
and tasks sharing its locks from GitHub before and after assignment. They also
check linked PRs across both repositories. A missing or invalid map triggers a
full inventory read. A stale lookup, truncated result or missing Project card
falls back to full reconciliation. API errors stop the command. If it stops
after assignment, inspect the issue and handoff before retrying.

A successful targeted claim updates only its own Project card. Other cards,
including lock peers, catch up through the workflows below or an explicit
`activity.py sync`. Full scans still check for missing or duplicate markers
elsewhere in the plan. Delete the ID map to force rediscovery on the next claim.

| Task event | Availability | Status |
| --- | --- | --- |
| Waiting for prerequisites or held before work | Blocked | Todo |
| Ready, released or reopened without a fresh claim | Ready or Blocked | Todo |
| Assigned | Claimed | In Progress |
| Linked open PR to main from the same repository | Claimed | In Review |
| PR closed without completing the issue | Recalculated | In Progress if assigned, otherwise Todo |
| Issue closed as completed | Done | Done |
| Issue closed as unplanned | Blocked | Todo |

Availability also accounts for holds, prerequisite changes and shared locks. Status tracks actual activity even when work becomes blocked. On reopening, the picker ignores an assignment from before the reopen. The next claim renews that assignment for the same login. Resolve a different previous assignee manually.

For hosted updates, configure an Actions secret named `MVP1_PROJECT_TOKEN` in both repositories. Use a dedicated [user Project token](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/automating-projects-using-actions) with Project write access and read access to both repositories. Never commit credentials. The built-in workflow token cannot edit this user-owned Project.

The MVP 1 Project workflow reads main on issue events and after the MVP 1 PR event workflow succeeds. The PR job has no token permissions and checks out no code. The project job uses only trusted main code and never consumes PR artifacts or caches. Nephos also reconciles both repositories hourly to catch missed events and manual PR links. Only planned issues are managed. The workflow skips fork PRs. Manual dispatch, `activity.py sync` and `github_board.py --refresh` all reconcile both fields without changing assignments.

Each sync adds missing Project items for published tasks after checking the owner, task ID and marker. It reloads the Project before updating fields. Unrelated issues stay outside the plan. An incomplete issue inventory still stops sync. Publish missing issues from the generated plan first.

## Shared Project tools

Edit `activity.py`, `next.py` and `test_activity.py` here in Nephos.
Strata carries generated copies so its CLI works in a standalone checkout.
Run `python3 tools/mvp1/shared.py --export ../strata` to refresh only those
files. Review and test both repositories before publishing. A full plan
export uses the same file list.

Run `python3 tools/mvp1/shared.py --check` to compare with Strata main.
The Project workflow checks the published files hourly and after changes
to these tools on main. A mismatch fails a separate job so issue and board
reconciliation can continue. Review any Strata-only changes before exporting.

## Native GitHub dependencies

The Nephos Project workflow runs `python3 tools/mvp1/dependencies.py --sync` hourly, on manual dispatch and after changes to the main plan index, dependency script or workflow. It restores missing links, verifies the replacement blocker and removes obsolete coordination links only within the same prerequisite group. Manual dependencies outside that group are preserved. Use `--fill-missing` for additive repairs only. Use the full migration below for initial setup, missing coordination issues or superseded direct links.

Merge the coordination workflow and publish the task issues first. Stop any previous backfill with Ctrl+C. Run one copy from nephos-platform with issue write access to both repositories.

```sh
python3 tools/mvp1/dependencies.py --apply
```

Omit `--apply` for a read-only audit. Rerun the same command after an interruption. Each run reads live links in batches of 50 and writes only changes. After a transient timeout or throttle, it rechecks live links before retrying the current batch. The final audit checks all 5,357 planned native links and fails on missing links, superseded direct links or stale coordination states.

GitHub limits a prerequisite to 100 dependents. Nine automated Nephos issues distribute the 769 affected tasks across groups of at most 94. Three groups track N01-06 for API contracts, three track N02-07 for dashboard screens and three track both N07-04 and Q01-04 for integration checks. The 1,460 tasks, their briefs and the picker retain all original prerequisites.

The first run creates the `mvp1-coordination` label and any missing coordination issues. Keep their labels and hidden markers intact. The script verifies each replacement blocker before removing a direct link. For a full prerequisite, it frees only the slots needed to connect the groups first. It then verifies the group prerequisites, removes the remaining superseded links and fills gaps across both repositories. Unrelated manual links remain in place.

The MVP 1 coordination workflow runs on relevant issue changes, hourly and on manual dispatch. It closes each group when all its prerequisites are closed as completed without a `blocked` label. It reopens the group if a prerequisite reopens, is put on hold or is closed as unplanned.

## Issue labels

Publication creates missing labels and adds them to existing planned issues without removing custom labels. Refresh updates Availability and Status. Each planned issue receives one area (runtime, api, ui, qa, docs or release) and one work type (feature, test, build, docs or release). The `requires:live` label identifies live checks and release work. Filter with `label:"area:api" label:"type:test" availability:Ready`.

Use `blocked` for a manual hold and document the unblock condition. Dependencies and claims already determine Availability. Use milestones for target versions. Reserve Git tags for actual releases.

## Maintaining the plan

Add follow-ups to existing packages in `source/followups.json`. Use `deps` for prerequisites and `blocks` for existing tasks that must wait. Keep published task IDs stable.

Edit source/foundation.txt for runtime packages, source/steps.txt for their ordered tasks, source/features.txt for operation and screen ownership, and source/quality.txt for milestone documentation and cross-cutting tests. The generator reads this repository's OpenAPI and TSV. Every MVP 1 operation and screen must appear once. The shared dependency graph should end at R8-ship.

```sh
python3 tools/mvp1/render.py
python3 -m unittest discover -s tools/mvp1
```

When changing the shared plan, also export the Strata copy with `--strata /path/to/strata` and review both diffs. This second checkout is only needed to regenerate both copies. Keep issue IDs stable after publication. Each repository has its own index and task pages. Code changes do not require regeneration.

### Publish the expanded milestone plan

Stop any earlier dependency migration before publishing. Land matching generated indexes in both repositories, then run these commands from the updated Nephos checkout. Project reconciliation requires the issue inventory to match the new indexes and can report an incomplete list until publication finishes.

```sh
python3 -u tools/mvp1/github_board.py --publish --all
python3 -u tools/mvp1/dependencies.py --apply
python3 -u tools/mvp1/activity.py sync
```

The import reuses existing issue markers. The dependency run adds the new release blockers and verifies all 5,357 links. Use this checkout for the expanded plan so the migration recognizes both the original tasks and the additions.

To update published briefs after a deliberate scope change, use `python3 tools/mvp1/github_board.py --update-briefs TASK [TASK ...]`. It replaces the generated portion of each selected issue, preserves appended prerequisite links and notes, and removes `requires:live` when the updated brief uses local verification.
