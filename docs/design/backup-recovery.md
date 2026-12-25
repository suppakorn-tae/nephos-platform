# Backup destinations and policies

MVP 1 design for A21, N08 and D05. Runtime verification is pending.

For D05, follow Strata’s [archive contract](https://github.com/suppakorn-tae/strata/blob/main/docs/design/backup-recovery.md#system-archive-contract) and [offline rehearsal](https://github.com/suppakorn-tae/strata/blob/main/docs/design/backup-recovery.md#offline-rehearsal-on-clean-hardware). Verify project ownership, pending operations and restored workload data before resuming service.

## Configure destinations in Nephos

[See A21, Add destination and Edit schedule](dashboard.md#backup-controls) for the admin controls and UTC schedule examples.

An administrator opens Administration → Backups (A21), chooses Add destination, names it, selects a type, supplies the fields below and runs Test connection. Show executor, observed identity, available space, last test and actionable errors before Save. Editing creates a new revision. Re-test before use. Prevent removal while any policy, retained point or job uses it. Project members see approved workload destination names and IDs only.

Use the [destination inputs and host checks](https://github.com/suppakorn-tae/strata/blob/main/docs/design/backup-recovery.md#destination-checks) for each type. Require the administrator to confirm physical independence for system backups.

## Choose coverage

- **Block storage** (S8–S10). A project member chooses an approved destination, interval from enablement or cron, retention and optional first run. Include the root disk and attached data volumes. Record each volume ID, size and digest with a full compressed snapshot per disk. Coordinate guest quiescence when application consistency is required. A local snapshot dies with its disk. Another node is eligible for block backups but remains vulnerable to cluster loss.
- **System** (A21). An administrator selects an external destination, provides a public encryption recipient and confirms custody of the matching offline private key. Set a UTC cron schedule and successful-copy count or run manually. Keep the key, destination access instructions and compatible installer outside the cluster and separate from the archive. Record a successful restore before retiring an old key. Database-only copies remain a separate diagnostic operation.

Use separate namespaces by cluster, category and run ID. Record destination and revision on every point. Share the aggregate bandwidth cap (default 1 Gbit/s). Stage privately, authenticate and verify all data, then publish the completion manifest last. Consumers ignore staging files. Retry by run ID without duplicate points. Retention applies per policy only after verification and skips active restores and the last verified point. Report missed schedules, failures, age and last verified success. Never put credentials or private keys in events, logs, job payloads or API responses.

## Workload policy concurrency

For an existing Orb, return a policy with `enabled: false` and a strong ETag even before first enablement. Read schedule, binding and `backup_policy_version` in one snapshot. Missing revision means zero. Include the workload ID, revision and representation in the validator. Schedule and binding triggers advance the revision within the write transaction. Several increments can occur per save. Disabling keeps the counter. Re-enable cannot reuse an earlier tag.

Require the current policy tag on PUT and DELETE. Reauthorize and check a matching committed idempotency replay before evaluating a new write. Compare the tag inside the same serialized mutation as the policy, binding, replay record and optional first job. Re-evaluate on a stale Raft base. Return 428 for a missing precondition and 412 for a stale tag. Two simultaneous first saves with different keys must produce one winner and at most one immediate job. Return the committed schedule and next due time. The optional immediate job leaves the recurring anchor unchanged.

## Verified block points

Strata returns the exact UTF-8 completion document in `TaskProgress.result["manifest_json"]` with its lowercase SHA-256 in `manifest_sha256`. Keep this durable until the controller has recorded the outcome. Verify the digest over the original bytes, the [block manifest contract](https://github.com/suppakorn-tae/strata/blob/main/docs/design/backup-recovery.md#block-manifest-v1), the run's pinned destination revision and the full frozen disk inventory. Reject duplicate JSON keys, unknown versions, partial inventories and mismatched identities. Authenticate the executor. Never trust a digest obtained only from the destination.

Commit the original document, binary digest and verification time in `backup_manifest` with file metadata and the successful run state. On a repeated completion accept only identical bytes and binding. A nullable live volume reference is for navigation. Serve immutable source fields from the pinned document even after the original machine is deleted. A missing pin leaves a legacy point unverified. Preserve the point and block automated restore until a trusted original record permits independent verification. Never prune the last verified copy on the strength of an unverified one.

For a restore, verify the stored bytes and construct each Strata `BackupFile` from that document and the admitted mapping. The path and digest identify the source, and `volume_id` identifies the target. Use raw digest bytes and the stored file length. Freeze the mapping and pin the point against retention until completion. Recheck replacement target generation, attachments, sizes and project before dispatch. Reject a changed target and require a fresh review. For a new Orb, allocate fresh volume IDs. Preserve the root role and attachment order in either mode.
