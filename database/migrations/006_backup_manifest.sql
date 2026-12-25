-- A missing row means revision zero. Keep the counter when a schedule is disabled.
CREATE TABLE backup_policy_version (
    workload_id TEXT NOT NULL PRIMARY KEY REFERENCES workload (id) ON DELETE CASCADE,
    revision INTEGER NOT NULL CHECK (revision > 0)
) STRICT;

-- The digest pins the exact external completion manifest at
-- <cluster_id>/block/<backup_id>/manifest.json on this run's bound revision.
CREATE TABLE backup_manifest (
    backup_id TEXT NOT NULL PRIMARY KEY REFERENCES backup (id) ON DELETE CASCADE,
    cluster_id TEXT NOT NULL CHECK (length(cluster_id) = 36),
    format_version INTEGER NOT NULL CHECK (format_version = 1),
    document TEXT NOT NULL CHECK (
        json_valid(document) AND json_type(document) IS 'object'
        AND json_extract(document, '$.format_version') IS format_version
        AND json_extract(document, '$.cluster_id') IS cluster_id
        AND json_extract(document, '$.backup_id') IS backup_id
        AND json_type(document, '$.files') IS 'array'
        AND json_array_length(document, '$.files') > 0
    ),
    sha256 BLOB NOT NULL CHECK (length(sha256) = 32),
    verified_at INTEGER NOT NULL CHECK (verified_at >= 0)
) STRICT;

CREATE TRIGGER backup_manifest_requires_binding BEFORE INSERT ON backup_manifest
WHEN NOT EXISTS (
    SELECT 1 FROM backup_binding b JOIN backup r ON r.id = b.backup_id
    WHERE b.backup_id = NEW.backup_id
      AND b.destination_id = json_extract(NEW.document, '$.destination_id')
      AND b.revision = json_extract(NEW.document, '$.revision')
      AND json_type(NEW.document, '$.revision') = 'integer'
      AND (r.workload_id IS NULL OR r.workload_id = json_extract(NEW.document, '$.workload_id'))
) OR length(coalesce(json_extract(NEW.document, '$.workload_id'), '')) <> 36
BEGIN SELECT RAISE(ABORT, 'manifest requires a matching bound backup'); END;

-- The executor also verifies the bytes, paths and frozen disk inventory before publication.
CREATE TRIGGER backup_manifest_inventory BEFORE INSERT ON backup_manifest
WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.document, '$.files') f
    WHERE f.type <> 'object'
       OR json_extract(f.value, '$.kind') IS NOT CASE f.key WHEN 0 THEN 'root' ELSE 'data' END
       OR length(json_extract(f.value, '$.source_volume_id')) IS NOT 36
       OR json_type(f.value, '$.source_size_bytes') IS NOT 'integer'
       OR json_extract(f.value, '$.source_size_bytes') <= 0
       OR json_type(f.value, '$.size_bytes') IS NOT 'integer'
       OR json_extract(f.value, '$.size_bytes') <= 0
       OR json_type(f.value, '$.path') IS NOT 'text'
       OR length(trim(json_extract(f.value, '$.path'))) = 0
       OR length(json_extract(f.value, '$.sha256')) IS NOT 64
       OR json_extract(f.value, '$.sha256') GLOB '*[^0-9a-f]*'
) OR EXISTS (
    SELECT count(*) FROM json_each(NEW.document, '$.files')
    HAVING count(*) <> count(DISTINCT json_extract(value, '$.source_volume_id'))
        OR count(*) <> count(DISTINCT json_extract(value, '$.path'))
)
BEGIN SELECT RAISE(ABORT, 'invalid backup disk inventory'); END;

CREATE TRIGGER backup_manifest_unique BEFORE INSERT ON backup_manifest
WHEN EXISTS (SELECT 1 FROM backup_manifest WHERE backup_id = NEW.backup_id)
BEGIN SELECT RAISE(ABORT, 'immutable backup manifest'); END;

CREATE TRIGGER backup_manifest_immutable BEFORE UPDATE ON backup_manifest
BEGIN SELECT RAISE(ABORT, 'immutable backup manifest'); END;

CREATE TRIGGER backup_manifest_retained BEFORE DELETE ON backup_manifest
WHEN EXISTS (SELECT 1 FROM backup WHERE id = OLD.backup_id)
BEGIN SELECT RAISE(ABORT, 'delete the backup to remove its manifest'); END;

CREATE TRIGGER backup_binding_fixed BEFORE UPDATE ON backup_binding
WHEN OLD.backup_id IS NOT NULL OR NEW.backup_id IS NOT NULL OR OLD.workload_id IS NOT NEW.workload_id
BEGIN SELECT RAISE(ABORT, 'cannot reassign a backup binding'); END;

CREATE TRIGGER backup_binding_retained BEFORE DELETE ON backup_binding
WHEN EXISTS (SELECT 1 FROM backup_manifest WHERE backup_id = OLD.backup_id)
 AND EXISTS (SELECT 1 FROM backup WHERE id = OLD.backup_id)
BEGIN SELECT RAISE(ABORT, 'cannot unbind a verified backup'); END;

CREATE TRIGGER backup_schedule_owner BEFORE UPDATE OF workload_id ON backup_schedule
WHEN OLD.workload_id <> NEW.workload_id
BEGIN SELECT RAISE(ABORT, 'cannot reassign a backup schedule'); END;

CREATE TRIGGER backup_schedule_revision_insert AFTER INSERT ON backup_schedule
WHEN EXISTS (SELECT 1 FROM workload WHERE id = NEW.workload_id)
BEGIN
    INSERT INTO backup_policy_version (workload_id, revision) VALUES (NEW.workload_id, 1)
    ON CONFLICT (workload_id) DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER backup_schedule_revision_update AFTER UPDATE ON backup_schedule
WHEN EXISTS (SELECT 1 FROM workload WHERE id = NEW.workload_id)
BEGIN
    INSERT INTO backup_policy_version (workload_id, revision) VALUES (NEW.workload_id, 1)
    ON CONFLICT (workload_id) DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER backup_schedule_revision_delete AFTER DELETE ON backup_schedule
WHEN EXISTS (SELECT 1 FROM workload WHERE id = OLD.workload_id)
BEGIN
    INSERT INTO backup_policy_version (workload_id, revision) VALUES (OLD.workload_id, 1)
    ON CONFLICT (workload_id) DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER backup_binding_revision_insert AFTER INSERT ON backup_binding
WHEN EXISTS (SELECT 1 FROM workload WHERE id = NEW.workload_id)
BEGIN
    INSERT INTO backup_policy_version (workload_id, revision) VALUES (NEW.workload_id, 1)
    ON CONFLICT (workload_id) DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER backup_binding_revision_update AFTER UPDATE ON backup_binding
WHEN EXISTS (SELECT 1 FROM workload WHERE id = NEW.workload_id)
BEGIN
    INSERT INTO backup_policy_version (workload_id, revision) VALUES (NEW.workload_id, 1)
    ON CONFLICT (workload_id) DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER backup_binding_revision_delete AFTER DELETE ON backup_binding
WHEN EXISTS (SELECT 1 FROM workload WHERE id = OLD.workload_id)
BEGIN
    INSERT INTO backup_policy_version (workload_id, revision) VALUES (OLD.workload_id, 1)
    ON CONFLICT (workload_id) DO UPDATE SET revision = revision + 1;
END;
