-- Immutable destination revisions keep old restore points reachable.
CREATE TABLE backup_destination (
    id TEXT NOT NULL CHECK (length(id) = 36),
    revision INTEGER NOT NULL CHECK (revision > 0),
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    kind TEXT NOT NULL CHECK (kind IN ('nfs4','smb3','usb','path')),
    source TEXT NOT NULL CHECK (length(trim(source)) > 0),
    directory TEXT NOT NULL DEFAULT '',
    executor_id TEXT,
    credential_ref TEXT,
    external INTEGER NOT NULL CHECK (external IN (0,1)),
    mount_identity TEXT NOT NULL CHECK (length(trim(mount_identity)) > 0),
    PRIMARY KEY (id, revision),
    UNIQUE (id, revision, external),
    CHECK (kind <> 'usb' OR executor_id IS NOT NULL),
    CHECK (kind <> 'smb3' OR credential_ref IS NOT NULL)
) STRICT;

-- Missing bindings denote legacy folder-based backups only.
CREATE TABLE backup_binding (
    id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    workload_id TEXT UNIQUE REFERENCES backup_schedule (workload_id) ON DELETE CASCADE,
    backup_id TEXT UNIQUE REFERENCES backup (id) ON DELETE CASCADE,
    destination_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    CHECK ((workload_id IS NULL) <> (backup_id IS NULL)),
    FOREIGN KEY (destination_id, revision) REFERENCES backup_destination (id, revision) ON DELETE RESTRICT
) STRICT;

CREATE TABLE system_backup_policy (
    singleton INTEGER NOT NULL PRIMARY KEY CHECK (singleton = 1),
    destination_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    external INTEGER NOT NULL DEFAULT 1 CHECK (external = 1),
    recipient TEXT NOT NULL CHECK (length(trim(recipient)) > 0),
    cron_expr TEXT CHECK (cron_expr IS NULL OR length(trim(cron_expr)) > 0),
    keep_last INTEGER NOT NULL DEFAULT 7 CHECK (keep_last > 0),
    FOREIGN KEY (destination_id, revision, external) REFERENCES backup_destination (id, revision, external) ON DELETE RESTRICT
) STRICT;

CREATE TABLE system_backup (
    id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    destination_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    external INTEGER NOT NULL DEFAULT 1 CHECK (external = 1),
    recipient TEXT NOT NULL CHECK (length(trim(recipient)) > 0),
    state TEXT NOT NULL CHECK (state IN ('queued','running','succeeded','failed')),
    raft_index INTEGER CHECK (raft_index >= 0),
    manifest TEXT,
    started_at INTEGER,
    finished_at INTEGER,
    error TEXT,
    CHECK (state <> 'succeeded' OR (manifest IS NOT NULL AND raft_index IS NOT NULL AND finished_at IS NOT NULL)),
    CHECK (state <> 'failed' OR error IS NOT NULL),
    FOREIGN KEY (destination_id, revision, external) REFERENCES backup_destination (id, revision, external) ON DELETE RESTRICT
) STRICT;
