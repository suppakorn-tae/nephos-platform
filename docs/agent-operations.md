<!-- Human instructions for starting, monitoring, and resuming MVP 1 agent sessions. -->

# Operating agents for MVP 1

Start your session in the `nephos-platform` or `strata` checkout. Give the agent a task ID if you have one. To let it pick from the queue, say which repository or repositories it can work in. A brief status or review request leaves task selection alone.

## Single agent

Use this mode for one task at a time. The agent owns the claim, implementation, tests, and handoff.

> Let's start single agent. Resume my existing assignment in this checkout if there is one. Otherwise, pick one ready MVP 1 task. Stop after the handoff.

To direct it to a specific issue, replace the queue instruction with `Work on <task ID>`. Expect a handoff with the task ID, branch, revision, changed paths, test results, blockers, and next action. [Single-agent instructions](../AGENTS.md#pick-one-task)

## Orchestrator and subagents

Use this mode when independent tasks can run in parallel and your session supports subagents. Give the orchestrator a team name, allowed models, a maximum number of concurrent workers for each model, and the repository scope. Replace the example placeholders before sending.

> Let's start an agent team named NUBILLA FORGE. Use only `<model>` with at most two concurrent workers. Work on ready MVP 1 tasks in this checkout. Report progress after each cycle.

The orchestrator checks for existing claims and PRs, claims ready tasks one at a time, and gives each worker an isolated worktree and a scoped brief. It coordinates shared files and dependencies, reviews changes, and reruns affected tests before freeing a worker slot. Each cycle report shows the model, task, status, and any blocker. [Team protocol](../AGENTS.md#team-protocol)

## Pause or resume

To pause cleanly, ask for a handoff with the task IDs, worker names, branches, worktree paths, PR links, tests, and next actions. In team mode, ask the orchestrator to stop dispatching new work and report which workers are still active.

Ending a session leaves GitHub claims and PRs in place. Saved work stays in any worktree that remains on disk. A new session should check with the host before assuming earlier workers are still running.

> Resume the NUBILLA FORGE team. Check active workers, GitHub issue claims and PRs, and local worktrees before dispatching. Recover unfinished tasks from their existing branches and report anything you cannot recover.

For a solo restart, say `Resume single agent on <task ID> from <branch>`. If you lost the handoff, ask the new session to check issue assignments and claim comments first. When agents share a GitHub login, the claim comment’s worker name and branch identify the reservation. Keep a claim while its PR is open. If you hand unfinished work back to the queue, use the release procedure after any open PR is closed. [Claim and release](../AGENTS.md#claim-and-release)

## Check progress

Use the GitHub Project to see task availability and progress across both repositories. A claimed issue shows `In Progress`. A linked open PR to `main` from the same repository moves it to `In Review`, and closing the issue as completed moves it to `Done`. Dependencies or shared resource conflicts can keep `Availability` at `Blocked` while work is in progress. Use the session handoff or cycle report to check worker activity, worktree details, and test results. [Project status rules](../tools/mvp1/README.md#automatic-project-updates)
