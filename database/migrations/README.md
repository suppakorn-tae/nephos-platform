# Offline schema upgrades

Fresh Nephos stores use `database/schema.sql` with SQLite `user_version` 8.
Use the migration runner on a consistent, offline Nephos snapshot. Keep a
verified backup at the same Raft index. Never modify a running replica or
apply a schema change to only one member of a cluster. This tool does not
perform a cluster rollout.

From the repository root run `python3 database/migrate.py /path/to/offline-copy.sqlite`.
The file must already exist. The runner checks the stored table, index, view
and trigger definitions before any change. It recognizes both previously
unversioned layouts and refuses unknown schemas.

| Input | Action |
| --- | --- |
| Pre-hostname schema | Rebuild workload with the same column order as a fresh store. Copy name to hostname and preserve row IDs, keys and dependent rows. |
| Separate hostname already present | Preserve the existing hostname even when the display name changed. |
| Version 2 | Install attachment guards. Resolve invalid VPC access, owner shares and cross-VPC group links in the source before retrying a failed upgrade. |
| Version 3 | Scope project names to the creator. Preserve project IDs, descriptions and memberships. Projects whose creator was deleted can share a name. |
| Version 4 | Add destination revisions, workload bindings and encrypted system backups. Existing folder policies stay unbound. Verify and bind them before switching destinations. System backups start off. |
| Version 5 | Install durable policy revisions and manifest pins. Existing policies start at revision zero. Existing points remain unverified until independently validated against trusted records. Do not infer disk identity or trust from filenames. |
| Version 6 | Preserve account IDs, password hashes and OIDC bindings. Both methods can coexist. SSO-only enforcement defaults to off. |
| Version 7 | Add nullable Orb access booleans. Existing workloads and saved SSH key references stay intact. Both new values start unknown. |
| Current schema | Verify integrity and hostname uniqueness without rewriting the store. |

The runner holds a single write transaction. It disables foreign key actions
on its private connection during the table rebuild to avoid cascading deletes.
Before commit it verifies foreign keys, SQLite integrity, valid VPC attachments, unique hostnames per
VPC and schema parity with a fresh store. Resolve any reported conflict in
the source data before retrying. The tool never chooses a replacement DNS
name. On failure the transaction rolls back. For a later rollback restore the
verified backup with the matching application version.

## Orb access metadata

Use `workload_ssh_key` for saved SSH key references. Store only SSH password
presence in `workload.has_ssh_password`. Keep Orb passwords and hashes out of
the workload store, job payloads and logs.

Read `workload.console_autologin` independently from SSH. True means trusted
managed serial autologin. False means the guest uses its own login policy.
Omit each field from Orb responses when its value is NULL. An unknown
console policy gives no autologin guarantee. Migration 008 preserves
`has_console_password` as historical data and leaves both new fields NULL
regardless of its value.

`000_legacy.sql` is the pre-hostname baseline from Nephos commit
`d8ec871` (Git blob `41866cbc5b53eab36280a30c9538ef2cc8bab906`).
The runner uses it only in memory for recognition. Run the Python entry
point instead of applying SQL files individually. Keep published migrations
immutable. Test with `python3 -m unittest discover -s ci -p test_migrations.py`.
