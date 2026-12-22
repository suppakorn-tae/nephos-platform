-- Run inside the offline upgrade transaction with foreign keys disabled.
-- Rebuild instead of adding a permanent placeholder default. Keep column
-- positions identical to fresh replicas for SQLite changeset replay.
CREATE TEMP TABLE saved_workload AS SELECT rowid AS old_rowid, * FROM workload;
DROP TABLE workload;
CREATE TABLE workload (
    id                   TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),  -- also the cgroup name (D-14)
    project_id           TEXT    NOT NULL REFERENCES project (id) ON DELETE RESTRICT,
    kind                 TEXT    NOT NULL DEFAULT 'orb' CHECK (kind IN ('orb', 'spark', 'cube')),
    name                 TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 63 AND name GLOB '[a-z]*' AND name NOT GLOB '*[^a-z0-9-]*'),
    hostname             TEXT    NOT NULL CHECK (length(hostname) BETWEEN 1 AND 63 AND hostname GLOB '[a-z]*' AND hostname NOT GLOB '*[^a-z0-9-]*'),
    size_id              TEXT    REFERENCES size (id) ON DELETE SET NULL,     -- NULL = custom size
    millivcpu            INTEGER NOT NULL CHECK (millivcpu BETWEEN 1 AND 4294967295),
    ram_mib              INTEGER NOT NULL CHECK (ram_mib > 0),
    max_millivcpu        INTEGER NOT NULL,                                    -- c_max = k * c at boot (D-50)
    max_ram_mib          INTEGER NOT NULL,                                    -- r + r_hot = k * r at boot (D-50)
    home_node_id         TEXT    NOT NULL REFERENCES node (id) ON DELETE RESTRICT,  -- no failover (H-5)
    node_picked_by_user  INTEGER NOT NULL DEFAULT 0 CHECK (node_picked_by_user IN (0, 1)),  -- H-49
    desired_power        TEXT    NOT NULL DEFAULT 'running' CHECK (desired_power IN ('running', 'stopped')),
    has_console_password INTEGER NOT NULL DEFAULT 0 CHECK (has_console_password IN (0, 1)), -- D-107, D-108; the hash is never stored
    user_data            TEXT,                                                -- extra cloud-init user-data (D-13, D-52)
    generation           INTEGER NOT NULL DEFAULT 1 CHECK (generation >= 1),  -- bumps on every spec change (H-40)
    created_by           TEXT    REFERENCES account (id) ON DELETE SET NULL,
    created_at           INTEGER NOT NULL,
    updated_at           INTEGER NOT NULL,
    deleted_at           INTEGER,                                             -- spec deleted; final (H-11)
    UNIQUE (project_id, name),
    UNIQUE (id, kind),
    CHECK (kind <> 'orb' OR (millivcpu % 1000 = 0 AND max_millivcpu % 1000 = 0)),
    CHECK (max_millivcpu <= 4294967295),
    CHECK (max_millivcpu >= millivcpu AND max_ram_mib >= ram_mib)
) STRICT;

INSERT INTO workload (rowid, id, project_id, kind, name, hostname,
    size_id, millivcpu, ram_mib, max_millivcpu, max_ram_mib,
    home_node_id, node_picked_by_user, desired_power, has_console_password, user_data,
    generation, created_by, created_at, updated_at, deleted_at)
SELECT old_rowid, id, project_id, kind, name, name AS hostname,
    size_id, millivcpu, ram_mib, max_millivcpu, max_ram_mib,
    home_node_id, node_picked_by_user, desired_power, has_console_password, user_data,
    generation, created_by, created_at, updated_at, deleted_at
FROM saved_workload;
DROP TABLE saved_workload;

-- DROP TABLE removes the table's indexes and triggers.
CREATE INDEX workload_node_ix ON workload (home_node_id);
CREATE INDEX workload_size_ix ON workload (size_id);
CREATE INDEX workload_created_by_ix ON workload (created_by);
CREATE TRIGGER workload_pinned_by_device BEFORE UPDATE OF home_node_id ON workload
WHEN NEW.home_node_id <> OLD.home_node_id
 AND EXISTS (SELECT 1 FROM device d WHERE d.attached_workload_id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'a workload with a device attached cannot move'); END;
CREATE TRIGGER workload_hostname_unique_in_vpc BEFORE UPDATE OF hostname ON workload
WHEN EXISTS (
    SELECT 1 FROM nic n JOIN subnet s ON s.id = n.subnet_id
    JOIN subnet s2 ON s2.vpc_id = s.vpc_id JOIN nic n2 ON n2.subnet_id = s2.id JOIN workload w2 ON w2.id = n2.workload_id
    WHERE n.workload_id = NEW.id AND w2.id <> NEW.id AND w2.hostname = NEW.hostname)
BEGIN SELECT RAISE(ABORT, 'another workload in this VPC already has that hostname'); END;
CREATE TRIGGER workload_move_keeps_pool BEFORE UPDATE OF home_node_id ON workload
WHEN NEW.home_node_id <> OLD.home_node_id AND EXISTS (
    SELECT 1 FROM nic n JOIN public_ip ip ON ip.nic_id = n.id
    WHERE n.workload_id = NEW.id
      AND NOT EXISTS (SELECT 1 FROM ip_pool_node pn WHERE pn.pool_id = ip.pool_id AND pn.node_id = NEW.home_node_id))
BEGIN SELECT RAISE(ABORT, 'the target node is not on the network of the workload''s public IP pool'); END;
CREATE TRIGGER workload_capacity_insert AFTER INSERT ON workload
WHEN NEW.deleted_at IS NULL
BEGIN
    SELECT RAISE(ABORT, 'node CPU capacity exceeded') WHERE NOT EXISTS (
        SELECT 1 FROM v_node_commitment
        WHERE node_id = NEW.home_node_id AND millivcpu_promised <= millivcpu_limit);
END;
CREATE TRIGGER workload_capacity_update AFTER UPDATE OF home_node_id, millivcpu, deleted_at ON workload
WHEN NEW.deleted_at IS NULL
 AND (OLD.deleted_at IS NOT NULL OR NEW.home_node_id <> OLD.home_node_id OR NEW.millivcpu > OLD.millivcpu)
BEGIN
    SELECT RAISE(ABORT, 'node CPU capacity exceeded') WHERE NOT EXISTS (
        SELECT 1 FROM v_node_commitment
        WHERE node_id = NEW.home_node_id AND millivcpu_promised <= millivcpu_limit);
END;
DROP TRIGGER nic_name_unique_in_vpc;
CREATE TRIGGER nic_name_unique_in_vpc BEFORE INSERT ON nic
WHEN EXISTS (
    SELECT 1 FROM nic o JOIN subnet os ON os.id = o.subnet_id JOIN workload ow ON ow.id = o.workload_id
    JOIN subnet ns ON ns.id = NEW.subnet_id JOIN workload nw ON nw.id = NEW.workload_id
    WHERE os.vpc_id = ns.vpc_id AND ow.hostname = nw.hostname AND o.id <> NEW.id)
BEGIN SELECT RAISE(ABORT, 'another workload in this VPC already has that hostname'); END;
