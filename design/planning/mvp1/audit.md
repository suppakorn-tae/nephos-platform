<!-- MVP 1 design audit and remaining runtime acceptance tests. -->

# MVP 1 readiness audit

[Mixed disks, backup destinations and offline recovery](../backup-recovery.md) · A4, A21, S9, SD01, SD05 and SD08.

[Run the naming checks](../../../nephos-platform/docs/design/naming/README.md#acceptance-checks) for creation, rename, collisions, permissions and stable DNS.

The design supports implementation. Runtime acceptance remains open. [check_design.py](../../check_design.py) checks 202 MVP 1 operations, including 109 state-changing calls and 27 asynchronous operations. The inventory has 282 MVP 1 screen IDs. Coverage checks verify exports and mappings, not visual or interaction correctness. The [SQLite suite](../../database/schema_check.py) reports accepted and rejected statements for all three stores.

## Corrections and acceptance tests

The API generator is authoritative for request fields and responses. These cases supplement the [handoff](../implementation-handoff.md). Run each against the application before release.

| Area | Expected behavior |
| --- | --- |
| Sign-in and quorum | Local failure gives a uniform 401. OIDC callback creates a session and requires quorum despite using GET. Without quorum return 503 before issuing session cookies. Existing authorized reads, metrics queries, policy preview and operation waits remain available on a reachable API. |
| Console C11, C19–20 | Permit a viewer to watch. Enforce read-only for viewers and pending or creating Orbs even if the client asks for input. Block keyboard, resize, break and reset from watchers. Test a second writer and membership removal during a connection. |
| Operations G23–26 | Resolve authorization from the job on every read, wait and cancel. Require current project access or admin for cluster jobs. Never treat a deleted project's null ID as public. Recheck after waiting. A timeout returns current state. Use wait as a fallback after stream loss. |
| Cancellation | Serialize the initial claim and cancel against the same committed version. Cancel only queued jobs with zero attempts. The losing claim sends no order. A late cancellation returns 409. Undo provisional reservations and pending desired changes in the cancellation commit, without reverting subsequent edits. Verify reconciliation cannot recreate cancelled work. |
| Retry C10–11 | For a keyed write, authenticate and authorize first. Match account and key against a fingerprint of method, path, effective query, conditional headers and body. Replay a matching committed result for 24 hours before re-evaluating a stale precondition. A different fingerprint gives 422. Persist the sanitized result in the same commit as the write. Dry runs neither reserve capacity nor consume keys. Unkeyed uncertain mutations require a fresh read before retry. |
| One-time values | Inject a lost response after Orb creation. Retry must identify the original operation without a second private key. Inspect store, logs, audit and events for secret leakage. Tell users the key cannot be recovered. For keyed join requests commit a 409 marker before dispatch, with only the winning request allowed to issue the RPC. Never automatically repeat it. A lost reply requires an explicit fresh request. An unused prior token may remain valid until expiry. |
| Events G11 | During reconnect, replay authorized notifications in ascending ID order, then hello, then live events. Deduplicate at the replay boundary. Refetch on resync, reject inaccessible forward marks and preserve a monotonic per-account read cursor across tabs. |
| Labels C1, C35 | Match SQLite key and value grammar for writes and filters. Null removes a key during merge patch. Check the 64-key limit after merging. Reject invalid updates without changing labels. |
| Inventory | Every MVP 1 operation has a same-stage screen, data or RPC dependency and declared access level. All long-running calls identify the job store. Check 202 tracking, stale ETags, malformed input, competing writes and any documented dry run for each applicable operation. |

## Runtime gates

1. Exercise separate clients against a real cluster. Race the last quota slot, last address, same device and last owner. Prove only valid changes commit. Retry a stale proposal against fresh state and revalidate permissions.
2. Fail over before proposal, after commit, during dispatch and after Strata applies an order. Recover by operation ID and generation. Verify no duplicate disk, IP or VM. A disconnected node must stay unknown until fresh observation. Confirm stale leaders cannot mutate state.
3. Interrupt image download, move, backup and restore. Verify digest rejection, rollback or resumable progress, source preservation until destination confirmation, and cleanup after restart. Restore a database copy and check resource ownership and outstanding jobs.
4. Exercise every MVP 1 flow against the static export through axum, including cross-project navigation, keyboard access, theme switching, reload and stream reconnection. Record evidence against each screen and operation ID.

The SQLite checks exercise the two serialized claim/cancel outcomes and replay-key uniqueness. They do not simulate simultaneous clients or a Raft leader change. No deployed application, browser or cluster was tested in this audit.


## Storage and recovery acceptance

Use the [installation and recovery procedures](../backup-recovery.md) and attach redacted observations to the release evidence. The issue links below track implementation. A merged contract cannot establish runtime recovery.

| Gate | Evidence |
| --- | --- |
| SD01, S09 and A4 | First join with a single partition, then use a separate disposable host with a 192 GiB partition and 256 GiB whole disk. Verify independent thresholds, reject aliases and overlaps before writes and preserve the boot filesystem. |
| [S19](https://github.com/suppakorn-tae/strata/issues/136), A21 and S9 | Probe NFSv4, SMB3, USB and existing paths from eligible executors. Remove a mount during a run, transfer leadership and prove no job writes to root or an unrelated filesystem. Members see only approved names and IDs. |
| [N08](https://github.com/suppakorn-tae/nephos-platform/issues/1343), B34–B36 and I11 | Verify credential redaction, policy isolation, binding to immutable revisions, one publication per run and retention after interruption. Prove that old folder-based points survive the v5 migration. |
| [S20](https://github.com/suppakorn-tae/strata/issues/140), D05 and [SD08](https://github.com/suppakorn-tae/strata/issues/144) | Restore an isolated system without running services, then restore guest bytes independently. Repeat without trust material using a new cluster. Record data loss, time to recover, fences and pending-order reconciliation. |
