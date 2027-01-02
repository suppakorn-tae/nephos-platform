-- =====================================================================
-- Nephos desired-state store — SQLite schema
-- Source of truth: strata-nephos-design.tex (decisions through D-115)
--
-- Conventions
--   * Every table is STRICT; foreign keys must be on (PRAGMA foreign_keys = ON).
--   * Resource ids are UUIDv7 strings made by Nephos (TEXT, 36 chars).
--     Append-only logs use INTEGER ids.
--   * Times are stored in UTC as INTEGER Unix milliseconds, always supplied by
--     Nephos. The dashboard shows them in the account's preferred time zone
--     (account.time_zone, an IANA name; NULL = the browser's zone, A-2);
--     nothing local is ever stored (D-111).
--   * Booleans are INTEGER 0/1. JSON and CIDR/INET values are TEXT, checked
--     in Rust (D-86); SQLite checks only their basic shape.
--   * No DEFAULT uses the clock or randomness: the store is written through
--     Strata's Raft log and every control node applies the same entry to its
--     own copy (D-61), so every write must give the same result everywhere.
--   * Names avoid PostgreSQL reserved words (no "user", no "lock") so a
--     PostgreSQL backend can be added behind the same trait (D-79).
--   * MVP tags: tables without a tag are MVP 1. [MVP 2] = VPC peering, Tailscale, Cloudflare
--     Tunnel, Sparks, Cubes, in that order (D-53, Tae 19 Dec). [MVP 3] = IAM
--     accounts and API tokens (D-62, D-106).
--   * Writes reach every control node as SQLite changesets carried in
--     Strata's Raft log with owner 'nephos' (D-61); store_applied records the
--     last log index applied to this copy, in the same transaction.
--   * Secrets the cluster needs (OIDC client secret, tunnel tokens,
--     provider credentials) are sealed: AES-256-GCM with a key derived by
--     HKDF-SHA256 from the cluster secret that only control nodes hold
--     (/etc/strata/cluster.key). Hashes are used wherever a secret only has
--     to be checked (passwords, sessions, tokens).
--   * Strata's own cluster state (Raft membership, voters, preferred control
--     nodes, leader rank, lease L/E/drift, promotion wait) is Strata's half of
--     the Raft log (D-54, D-61) and is not in this schema.
-- =====================================================================

PRAGMA foreign_keys = ON;
PRAGMA user_version = 8;

-- ---------------------------------------------------------------------
-- 1. Identity, projects and access
-- ---------------------------------------------------------------------

-- A person or machine that signs in. Three kinds (D-30); IAM accounts are MVP 3.
-- For people, kind records the original sign-in method only.
CREATE TABLE account (
    id            TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    kind          TEXT    NOT NULL CHECK (kind IN ('local', 'sso', 'iam')),
    username      TEXT    NOT NULL UNIQUE CHECK (length(username) BETWEEN 1 AND 64),
    display_name  TEXT    NOT NULL CHECK (length(display_name) BETWEEN 1 AND 128),
    email         TEXT    CHECK (email IS NULL OR email LIKE '%_@_%'),
    is_admin      INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
    max_projects  INTEGER CHECK (max_projects IS NULL OR max_projects >= 0), -- D-66 per-user limit; NULL = use the system default
    time_zone     TEXT    CHECK (time_zone IS NULL OR time_zone = 'UTC' OR time_zone GLOB '[A-Z]*/*'),  -- display only (D-111); NULL = browser's zone (A-2)
    disabled_at   INTEGER,                                -- can't sign in while set (A11, A12)
    notifications_read_through INTEGER NOT NULL DEFAULT 0 CHECK (notifications_read_through >= 0),  -- last outbox id read (G11)
    last_sign_in_at INTEGER,
    last_seen_at  INTEGER,                                -- written at most once an hour
    created_at    INTEGER NOT NULL,
    UNIQUE (id, kind),                                    -- target of the subtype FKs below
    CHECK (kind <> 'iam' OR (is_admin = 0 AND max_projects IS NULL))
) STRICT;

-- Both credentials copy their owner's original kind to exclude IAM via the FK.
-- A person can have one local password and one OIDC identity in either order.
CREATE TABLE local_credential (
    account_id     TEXT    NOT NULL PRIMARY KEY,
    kind           TEXT    NOT NULL DEFAULT 'local' CHECK (kind IN ('local', 'sso')),
    password_hash  TEXT    NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
    changed_at     INTEGER NOT NULL,
    FOREIGN KEY (account_id, kind) REFERENCES account (id, kind) ON DELETE CASCADE
) STRICT;

-- SSO over OpenID Connect: another way to sign in, nothing more (D-75).
-- Provider settings are in sso_provider, edited in the dashboard (A13).
CREATE TABLE sso_identity (
    account_id  TEXT    NOT NULL PRIMARY KEY,
    kind        TEXT    NOT NULL DEFAULT 'sso' CHECK (kind IN ('local', 'sso')),
    issuer      TEXT    NOT NULL CHECK (issuer LIKE 'https://%'),
    subject     TEXT    NOT NULL CHECK (length(subject) BETWEEN 1 AND 255),
    sso_only    INTEGER NOT NULL DEFAULT 0 CHECK (sso_only IN (0, 1)),
    linked_at   INTEGER NOT NULL,
    UNIQUE (issuer, subject),
    FOREIGN KEY (account_id, kind) REFERENCES account (id, kind) ON DELETE CASCADE
) STRICT;

-- Unlink with DELETE. Never move credentials between accounts.
CREATE TRIGGER local_owner_fixed BEFORE UPDATE OF account_id ON local_credential
WHEN NEW.account_id <> OLD.account_id
BEGIN
    SELECT RAISE(ABORT, 'cannot transfer password');
END;

CREATE TRIGGER sso_binding_fixed BEFORE UPDATE OF account_id, issuer, subject ON sso_identity
WHEN NEW.account_id <> OLD.account_id OR NEW.issuer <> OLD.issuer OR NEW.subject <> OLD.subject
BEGIN
    SELECT RAISE(ABORT, 'cannot transfer SSO identity');
END;

-- Parent deletion cascades after the account has disappeared.
CREATE TRIGGER retain_password BEFORE DELETE ON local_credential
WHEN EXISTS (SELECT 1 FROM account WHERE id = OLD.account_id)
 AND NOT EXISTS (SELECT 1 FROM sso_identity WHERE account_id = OLD.account_id)
BEGIN
    SELECT RAISE(ABORT, 'last sign-in method');
END;

CREATE TRIGGER retain_sso BEFORE DELETE ON sso_identity
WHEN EXISTS (SELECT 1 FROM account WHERE id = OLD.account_id)
 AND (OLD.sso_only = 1 OR NOT EXISTS (SELECT 1 FROM local_credential WHERE account_id = OLD.account_id))
BEGIN
    SELECT RAISE(ABORT, 'SSO required or last sign-in method');
END;

CREATE TRIGGER password_setup_policy BEFORE INSERT ON local_credential
WHEN EXISTS (SELECT 1 FROM sso_identity WHERE account_id = NEW.account_id AND sso_only = 1)
BEGIN
    SELECT RAISE(ABORT, 'SSO required');
END;

CREATE TRIGGER password_change_policy BEFORE UPDATE OF password_hash ON local_credential
WHEN EXISTS (SELECT 1 FROM sso_identity WHERE account_id = OLD.account_id AND sso_only = 1)
BEGIN
    SELECT RAISE(ABORT, 'SSO required');
END;

-- Authentication looks up the method, independent of the account origin.
CREATE VIEW v_password_login AS
SELECT a.id AS account_id, a.username, c.password_hash
FROM account a JOIN local_credential c ON c.account_id = a.id
LEFT JOIN sso_identity i ON i.account_id = a.id
WHERE a.disabled_at IS NULL AND coalesce(i.sso_only, 0) = 0;

-- The one OIDC provider (A13). Keep a local administrator available (H-30).
CREATE TABLE sso_provider (
    id             INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
    enabled        INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
    issuer         TEXT    CHECK (issuer IS NULL OR issuer LIKE 'https://%'),
    client_id      TEXT    CHECK (client_id IS NULL OR length(client_id) BETWEEN 1 AND 255),
    client_secret  TEXT    UNIQUE REFERENCES sealed_secret (name) ON DELETE RESTRICT,
    button_label   TEXT    CHECK (button_label IS NULL OR length(button_label) BETWEEN 1 AND 40),
    updated_by     TEXT    REFERENCES account (id) ON DELETE SET NULL,
    updated_at     INTEGER NOT NULL,
    CHECK (enabled = 0 OR (issuer IS NOT NULL AND client_id IS NOT NULL AND client_secret IS NOT NULL))
) STRICT;

CREATE VIEW v_sso_login AS
SELECT a.id AS account_id, i.issuer, i.subject
FROM account a JOIN sso_identity i ON i.account_id = a.id
JOIN sso_provider p ON p.issuer = i.issuer
WHERE a.disabled_at IS NULL AND p.enabled = 1;

-- Dashboard sessions (cookie checked by axum, D-100). Only the token's hash is kept.
CREATE TABLE session (
    token_hash  TEXT    NOT NULL PRIMARY KEY CHECK (length(token_hash) = 64),
    account_id  TEXT    NOT NULL REFERENCES account (id) ON DELETE CASCADE,
    created_at  INTEGER NOT NULL,
    expires_at  INTEGER NOT NULL,
    CHECK (expires_at > created_at)
) STRICT;
CREATE INDEX session_account_ix ON session (account_id);
CREATE INDEX session_expires_ix ON session (expires_at);

CREATE TABLE project (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    name         TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 63),
    description  TEXT,
    created_by   TEXT    REFERENCES account (id) ON DELETE SET NULL,  -- counts toward D-66
    created_at   INTEGER NOT NULL,
    UNIQUE (created_by, name)
) STRICT;

-- Roles are kept in Nephos, never taken from OIDC groups (D-75). Rights per D-77.
CREATE TABLE project_member (
    project_id  TEXT    NOT NULL REFERENCES project (id) ON DELETE CASCADE,
    account_id  TEXT    NOT NULL REFERENCES account (id) ON DELETE CASCADE,
    role        TEXT    NOT NULL CHECK (role IN ('owner', 'member', 'viewer')),
    added_by    TEXT    REFERENCES account (id) ON DELETE SET NULL,
    added_at    INTEGER NOT NULL,
    PRIMARY KEY (project_id, account_id)
) STRICT;
CREATE INDEX project_member_account_ix ON project_member (account_id);

-- CPU sizes, headroom, commitments and quota caps use integer millicores (1000 = 1 vCPU).
-- Quota caps (H-35, D-34, D-88, D-90). A missing row is an empty cap.
-- Effective limit: project row, else default row, else unlimited. 0 = none allowed.
CREATE TABLE quota_default (
    resource  TEXT    NOT NULL PRIMARY KEY CHECK (resource IN ('millivcpu', 'ram_mib', 'disk_gib', 'public_ip')),
    cap       INTEGER NOT NULL CHECK (cap >= 0)
) STRICT;

CREATE TABLE project_quota (
    project_id  TEXT    NOT NULL REFERENCES project (id) ON DELETE CASCADE,
    resource    TEXT    NOT NULL CHECK (resource IN ('millivcpu', 'ram_mib', 'disk_gib', 'public_ip')),
    cap         INTEGER NOT NULL CHECK (cap >= 0),
    PRIMARY KEY (project_id, resource)
) STRICT;

-- Saved public keys (D-31, D-32). Generated private keys and pasted keys are
-- never stored (D-76, D-78).
CREATE TABLE ssh_key (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    account_id   TEXT    NOT NULL REFERENCES account (id) ON DELETE CASCADE,
    name         TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
    public_key   TEXT    NOT NULL CHECK (public_key LIKE 'ssh-%' OR public_key LIKE 'ecdsa-%' OR public_key LIKE 'sk-%'),
    fingerprint  TEXT    NOT NULL CHECK (fingerprint LIKE 'SHA256:%'),
    created_at   INTEGER NOT NULL,
    last_used_at INTEGER,                                 -- written at most once an hour
    UNIQUE (account_id, name),
    UNIQUE (account_id, fingerprint)
) STRICT;

-- [MVP 3] API tokens: per account, optionally one project, revocable (H-42, D-106).
-- State is derived: revoked if revoked_at is set, expired if expires_at passed.
CREATE TABLE api_token (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    account_id   TEXT    NOT NULL REFERENCES account (id) ON DELETE CASCADE,
    project_id   TEXT    REFERENCES project (id) ON DELETE CASCADE,  -- NULL = all the account's projects
    name         TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
    token_prefix TEXT    NOT NULL CHECK (length(token_prefix) BETWEEN 4 AND 16),
    token_hash   TEXT    NOT NULL UNIQUE CHECK (length(token_hash) = 64),
    created_at   INTEGER NOT NULL,
    expires_at   INTEGER CHECK (expires_at IS NULL OR expires_at > created_at),
    revoked_at   INTEGER,
    last_used_at INTEGER,                                 -- written at most once an hour
    UNIQUE (account_id, name)
) STRICT;
CREATE INDEX api_token_project_ix ON api_token (project_id);

-- [MVP 3] IAM accounts are made inside one project (D-30, D-62).
CREATE TABLE iam_account (
    account_id  TEXT NOT NULL PRIMARY KEY,
    kind        TEXT NOT NULL DEFAULT 'iam' CHECK (kind = 'iam'),
    project_id  TEXT NOT NULL REFERENCES project (id) ON DELETE CASCADE,
    FOREIGN KEY (account_id, kind) REFERENCES account (id, kind) ON DELETE CASCADE
) STRICT;
CREATE INDEX iam_account_project_ix ON iam_account (project_id);

-- ---------------------------------------------------------------------
-- 2. Cluster inventory and trust (Nephos's side only)
-- ---------------------------------------------------------------------

-- Nephos's view of a Strata member, filled from Strata's join report. The id
-- is the member's id in Strata. No address: Nephos talks only to its local
-- Strata (D-65); addresses live in Strata's member table.
CREATE TABLE node (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    name         TEXT    NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 63),
    cpu_threads  INTEGER NOT NULL CHECK (cpu_threads > 0),        -- t_n, counted on threads (D-46)
    ram_mib      INTEGER NOT NULL CHECK (ram_mib > 0),            -- M_n
    disk_device  TEXT    NOT NULL,                                -- disk or partition for VM disks (D-51)
    joined_at    INTEGER NOT NULL,
    removed_at   INTEGER,                                         -- removed by admin; certificate revoked (H-27)
    cpu_overcommit REAL CHECK (cpu_overcommit >= 1)               -- NULL inherits cluster_settings (H-28)
) STRICT;

-- LVM thin pools; a node can have several (H-36). Sizes are reported by Strata.
CREATE TABLE storage_pool (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    node_id      TEXT    NOT NULL REFERENCES node (id) ON DELETE RESTRICT,
    name         TEXT    NOT NULL,
    size_bytes   INTEGER NOT NULL CHECK (size_bytes > 0),         -- P
    used_bytes   INTEGER NOT NULL DEFAULT 0 CHECK (used_bytes >= 0),  -- u = used / size
    reported_at  INTEGER NOT NULL,
    warn_pct     INTEGER CHECK (warn_pct BETWEEN 1 AND 100),      -- NULL = cluster default (80)
    block_pct    INTEGER CHECK (block_pct BETWEEN 1 AND 100),     -- NULL = cluster default (90)
    disk_overcommit REAL CHECK (disk_overcommit >= 1),            -- NULL inherits cluster_settings (H-34)
    UNIQUE (node_id, name),
    CHECK (warn_pct IS NULL OR block_pct IS NULL OR warn_pct < block_pct)
) STRICT;

-- PCI devices for VFIO passthrough (H-47). State is derived from the columns:
-- found -> assignable -> assigned (project) -> attached (one workload).
CREATE TABLE device (
    id                    TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    node_id               TEXT    NOT NULL REFERENCES node (id) ON DELETE RESTRICT,
    pci_address           TEXT    NOT NULL CHECK (pci_address GLOB '[0-9a-f][0-9a-f][0-9a-f][0-9a-f]:[0-9a-f][0-9a-f]:[0-9a-f][0-9a-f].[0-7]'),
    vendor_id             TEXT    NOT NULL CHECK (length(vendor_id) = 4 AND vendor_id NOT GLOB '*[^0-9a-f]*'),  -- PCI vendor, e.g. 10de = NVIDIA
    description           TEXT    NOT NULL,
    class                 TEXT    CHECK (class IS NULL OR class IN ('gpu', 'network', 'storage', 'usb', 'other')),  -- from the PCI class code (A18)
    assignable            INTEGER NOT NULL DEFAULT 0 CHECK (assignable IN (0, 1)),
    project_id            TEXT    REFERENCES project (id) ON DELETE SET NULL,
    attached_workload_id  TEXT    UNIQUE REFERENCES workload (id) ON DELETE SET NULL,
    UNIQUE (node_id, pci_address),
    CHECK (project_id IS NULL OR assignable = 1),
    CHECK (attached_workload_id IS NULL OR project_id IS NOT NULL)
) STRICT;
CREATE INDEX device_project_ix ON device (project_id);

-- Sealed secrets (see the header). Only ciphertext is stored; the key never is.
CREATE TABLE sealed_secret (
    name         TEXT    NOT NULL PRIMARY KEY CHECK (name GLOB '[a-z]*/*'),  -- e.g. oidc/<issuer>/client-secret
    ciphertext   BLOB    NOT NULL,
    nonce        BLOB    NOT NULL CHECK (length(nonce) = 12),
    key_version  INTEGER NOT NULL DEFAULT 1 CHECK (key_version >= 1),         -- bumps when the cluster secret rotates
    updated_by   TEXT    REFERENCES account (id) ON DELETE SET NULL,
    updated_at   INTEGER NOT NULL
) STRICT;



-- Nephos-owned cluster settings: exactly one row. Every value is a
-- configurable default from the design doc.
CREATE TABLE cluster_settings (
    id                       INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
    cpu_overcommit           REAL    NOT NULL DEFAULT 1.5  CHECK (cpu_overcommit >= 1),        -- H-28
    host_reserve_millivcpu   INTEGER NOT NULL DEFAULT 500 CHECK (host_reserve_millivcpu >= 0),
    control_plane_cpu_weight INTEGER NOT NULL DEFAULT 300 CHECK (control_plane_cpu_weight BETWEEN 1 AND 10000),
    system_cpu_weight        INTEGER NOT NULL DEFAULT 200 CHECK (system_cpu_weight BETWEEN 1 AND 10000),
    workload_cpu_weight      INTEGER NOT NULL DEFAULT 100 CHECK (workload_cpu_weight BETWEEN 1 AND 10000),
    disk_overcommit          REAL    NOT NULL DEFAULT 2.0  CHECK (disk_overcommit >= 1),       -- H-34
    host_reserve_base_mib    INTEGER NOT NULL DEFAULT 1024 CHECK (host_reserve_base_mib >= 0), -- H_0 (D-49)
    host_reserve_per_vm_mib  INTEGER NOT NULL DEFAULT 50   CHECK (host_reserve_per_vm_mib >= 0), -- h (D-49)
    live_growth_factor       REAL    NOT NULL DEFAULT 2.0  CHECK (live_growth_factor >= 1),    -- k (D-50)
    pool_warn_pct            INTEGER NOT NULL DEFAULT 80   CHECK (pool_warn_pct BETWEEN 1 AND 100),  -- H-36
    pool_block_pct           INTEGER NOT NULL DEFAULT 90   CHECK (pool_block_pct BETWEEN 1 AND 100), -- H-36
    metrics_full_days        INTEGER NOT NULL DEFAULT 7    CHECK (metrics_full_days >= 1),     -- H-41
    metrics_hourly_days      INTEGER NOT NULL DEFAULT 365  CHECK (metrics_hourly_days >= 1),   -- H-41
    allow_project_creation   INTEGER NOT NULL DEFAULT 1    CHECK (allow_project_creation IN (0, 1)), -- H-37
    default_max_projects     INTEGER CHECK (default_max_projects IS NULL OR default_max_projects >= 0), -- D-66, NULL = unlimited
    backup_folder            TEXT,                                                              -- any path (D-92..D-94)
    backup_bandwidth_bps     INTEGER NOT NULL DEFAULT 1000000000 CHECK (backup_bandwidth_bps > 0), -- D-96, D-103
    db_copy_enabled          INTEGER NOT NULL DEFAULT 0    CHECK (db_copy_enabled IN (0, 1)),   -- D-92
    db_copy_folder           TEXT,
    db_copy_cron             TEXT,
    recipe_versions_offered  INTEGER NOT NULL DEFAULT 3    CHECK (recipe_versions_offered >= 1), -- newest N per recipe (Tae, 19 Dec)
    updated_by               TEXT    REFERENCES account (id) ON DELETE SET NULL,
    updated_at               INTEGER NOT NULL,
    CHECK (pool_warn_pct < pool_block_pct),
    CHECK (db_copy_enabled = 0 OR (db_copy_folder IS NOT NULL AND db_copy_cron IS NOT NULL))
) STRICT;

-- ---------------------------------------------------------------------
-- 3. Compute
-- ---------------------------------------------------------------------

-- Sizes named series.size (H-45). Admins edit the list.
CREATE TABLE size (
    id       TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    series   TEXT    NOT NULL CHECK (series GLOB '[a-z]*' AND series NOT GLOB '*[^a-z0-9]*'),
    name     TEXT    NOT NULL CHECK (name GLOB '[a-z]*' AND name NOT GLOB '*[^a-z0-9]*'),
    millivcpu INTEGER NOT NULL CHECK (millivcpu BETWEEN 1 AND 4294967295),
    ram_mib  INTEGER NOT NULL CHECK (ram_mib > 0),
    UNIQUE (series, name)
) STRICT;

-- Base images for linked clones (H-31, H-32, H-33). An image lives where it
-- was uploaded: on the NAS share, or on one node when there is no NAS.
-- Nephos caches signed catalog metadata independently of downloaded files.
CREATE TABLE catalog_release (
    id TEXT PRIMARY KEY NOT NULL CHECK (length(id)=36),
    family TEXT NOT NULL CHECK (family IN ('ubuntu','debian','rocky','almalinux','fedora','alpine')),
    version TEXT NOT NULL,
    architecture TEXT NOT NULL,
    source_url TEXT NOT NULL CHECK (source_url GLOB 'https://?*'),
    sha256 TEXT NOT NULL CHECK (length(sha256)=64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
    cloud_init INTEGER NOT NULL CHECK (cloud_init IN (0,1)),
    eol_at INTEGER,
    retired INTEGER NOT NULL DEFAULT 0 CHECK (retired IN (0,1)),
    refreshed_at INTEGER NOT NULL,
    UNIQUE(family,version)
) STRICT;

CREATE TABLE image (
    release_id TEXT UNIQUE REFERENCES catalog_release(id) ON DELETE RESTRICT,
    enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
    sha256 TEXT CHECK (length(sha256)=64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    name         TEXT    NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 128),
    family       TEXT    NOT NULL CHECK (family GLOB '[a-z]*' AND family NOT GLOB '*[^a-z0-9-]*'),  -- groups versions in the picker (C5, A16)
    version      TEXT    NOT NULL CHECK (length(version) BETWEEN 1 AND 32),
    description  TEXT,
    default_user TEXT    CHECK (default_user IS NULL OR length(default_user) BETWEEN 1 AND 32),
    state        TEXT    NOT NULL DEFAULT 'copying' CHECK (state IN ('uploading', 'copying', 'ready', 'failed')),  -- progress is on the import job
    spark_ready  INTEGER NOT NULL DEFAULT 0 CHECK (spark_ready IN (0, 1)),  -- [MVP 2] bootable as a Spark (M2.17)
    location     TEXT    NOT NULL CHECK (location IN ('nas', 'node')),
    node_id      TEXT    REFERENCES node (id) ON DELETE RESTRICT,
    path         TEXT    NOT NULL,
    size_bytes   INTEGER NOT NULL CHECK (size_bytes > 0),
    uploaded_by  TEXT    REFERENCES account (id) ON DELETE SET NULL,
    uploaded_at  INTEGER NOT NULL,
    UNIQUE (family, version),
    CHECK (enabled=0 OR state='ready'),
    CHECK (state <> 'ready' OR sha256 IS NOT NULL),
    CHECK ((location = 'node') = (node_id IS NOT NULL))
) STRICT;
CREATE INDEX image_node_ix ON image (node_id);

-- Software add-ons at create time (D-29). The recipe file lists the versions
-- it can install (D-91); the chosen version is checked against it in Rust.
-- Versions (Tae, 19 Dec): the create form offers only the newest
-- cluster_settings.recipe_versions_offered versions of each recipe (3 by
-- default, like images), and the newest stable one is picked by default.
-- A workload keeps its version in workload_recipe even after it drops out
-- of that window. The list lives in the file, so no table copies it.
-- A recipe with suggest_pci_vendor is ticked for the user when they pick a
-- device from that vendor (CUDA for an NVIDIA GPU); they can untick it.
CREATE TABLE recipe (
    id                  TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    name                TEXT    NOT NULL UNIQUE CHECK (name GLOB '[a-z]*' AND name NOT GLOB '*[^a-z0-9-]*'),
    title               TEXT    NOT NULL,
    file                TEXT    NOT NULL,
    suggest_pci_vendor  TEXT    CHECK (suggest_pci_vendor IS NULL OR (length(suggest_pci_vendor) = 4 AND suggest_pci_vendor NOT GLOB '*[^0-9a-f]*')),
    updated_at          INTEGER NOT NULL
) STRICT;

-- Orb (VM), Spark (microVM, MVP 2) or Cube (container, MVP 2) (D-24, D-53).
-- This row is the spec; workload_status holds what Strata reports (H-25).
-- For Orb access, NULL means unknown. See migrations/README.md for legacy reads.
-- Keep the added columns in the form emitted by migration 008 for schema parity.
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
    deleted_at           INTEGER, has_ssh_password
    INTEGER CHECK (has_ssh_password IN (0, 1)), console_autologin
    INTEGER CHECK (console_autologin IN (0, 1)),                                             -- spec deleted; final (H-11)
    UNIQUE (project_id, name),
    UNIQUE (id, kind),
    CHECK (kind <> 'orb' OR (millivcpu % 1000 = 0 AND max_millivcpu % 1000 = 0)),
    CHECK (max_millivcpu <= 4294967295),
    CHECK (max_millivcpu >= millivcpu AND max_ram_mib >= ram_mib)
) STRICT;
CREATE INDEX workload_node_ix ON workload (home_node_id);
CREATE INDEX workload_size_ix ON workload (size_id);
CREATE INDEX workload_created_by_ix ON workload (created_by);

-- Observed state reported by Strata. A dead node's workloads show 'unknown' (H-6).
CREATE TABLE workload_status (
    workload_id          TEXT    NOT NULL PRIMARY KEY REFERENCES workload (id) ON DELETE CASCADE,
    state                TEXT    NOT NULL CHECK (state IN ('pending', 'creating', 'running', 'stopped', 'unknown', 'failed', 'deleting')),
    observed_generation  INTEGER NOT NULL DEFAULT 0 CHECK (observed_generation >= 0),
    message              TEXT,
    reported_at          INTEGER NOT NULL
) STRICT;
CREATE INDEX workload_status_state_ix ON workload_status (state);

CREATE TABLE workload_recipe (
    workload_id  TEXT NOT NULL REFERENCES workload (id) ON DELETE CASCADE,
    recipe_id    TEXT NOT NULL REFERENCES recipe (id) ON DELETE RESTRICT,
    version      TEXT NOT NULL,
    PRIMARY KEY (workload_id, recipe_id)
) STRICT;
CREATE INDEX workload_recipe_recipe_ix ON workload_recipe (recipe_id);

-- Key/value labels on a workload (C1 filter, C12 Edit labels), like GCP
-- labels: lowercase, up to 63 characters, at most 64 per workload.
CREATE TABLE workload_label (
    workload_id  TEXT NOT NULL REFERENCES workload (id) ON DELETE CASCADE,
    key          TEXT NOT NULL CHECK (length(key) BETWEEN 1 AND 63 AND key GLOB '[a-z]*' AND key NOT GLOB '*[^a-z0-9_-]*'),
    value        TEXT NOT NULL CHECK (length(value) <= 63 AND value NOT GLOB '*[^a-z0-9_-]*'),
    PRIMARY KEY (workload_id, key)
) STRICT, WITHOUT ROWID;
CREATE INDEX workload_label_kv_ix ON workload_label (key, value);

-- Saved keys chosen for a workload ("yours or a member's", D-31). They reach
-- the VM through cloud-init at first boot.
CREATE TABLE workload_ssh_key (
    workload_id  TEXT NOT NULL REFERENCES workload (id) ON DELETE CASCADE,
    ssh_key_id   TEXT NOT NULL REFERENCES ssh_key (id) ON DELETE CASCADE,
    PRIMARY KEY (workload_id, ssh_key_id)
) STRICT;
CREATE INDEX workload_ssh_key_key_ix ON workload_ssh_key (ssh_key_id);

-- [MVP 2] Container-only part of a Cube (Podman, D-09).
CREATE TABLE cube_spec (
    workload_id  TEXT NOT NULL PRIMARY KEY,
    kind         TEXT NOT NULL DEFAULT 'cube' CHECK (kind = 'cube'),
    oci_image    TEXT NOT NULL CHECK (length(oci_image) BETWEEN 1 AND 512),
    command      TEXT CHECK (command IS NULL OR (json_valid(command) AND json_type(command) = 'array')),  -- argv, opaque to SQL
    restart_policy TEXT NOT NULL DEFAULT 'always' CHECK (restart_policy IN ('always', 'on-failure', 'never')),
    FOREIGN KEY (workload_id, kind) REFERENCES workload (id, kind) ON DELETE CASCADE
) STRICT;

-- [MVP 2] Container ports; publish also exposes it on the pseudo public IP.
CREATE TABLE cube_port (
    workload_id     TEXT    NOT NULL REFERENCES cube_spec (workload_id) ON DELETE CASCADE,
    container_port  INTEGER NOT NULL CHECK (container_port BETWEEN 1 AND 65535),
    protocol        TEXT    NOT NULL CHECK (protocol IN ('tcp', 'udp')),
    publish         INTEGER NOT NULL DEFAULT 0 CHECK (publish IN (0, 1)),
    PRIMARY KEY (workload_id, container_port, protocol)
) STRICT, WITHOUT ROWID;

-- [MVP 2] Environment variables, stored as given, as Docker and ECS task
-- definitions do: not a place for secrets.
CREATE TABLE cube_env (
    workload_id  TEXT NOT NULL REFERENCES cube_spec (workload_id) ON DELETE CASCADE,
    name         TEXT NOT NULL CHECK (name GLOB '[A-Za-z_]*' AND name NOT GLOB '*[^A-Za-z0-9_]*'),
    value        TEXT NOT NULL,
    PRIMARY KEY (workload_id, name)
) STRICT, WITHOUT ROWID;

-- [MVP 2] A data volume mounted into the container; the volume must be
-- attached to this Cube (trigger cube_mount_attached).
CREATE TABLE cube_mount (
    workload_id  TEXT    NOT NULL REFERENCES cube_spec (workload_id) ON DELETE CASCADE,
    volume_id    TEXT    NOT NULL REFERENCES volume (id) ON DELETE CASCADE,
    path         TEXT    NOT NULL CHECK (path LIKE '/%'),
    read_only    INTEGER NOT NULL DEFAULT 0 CHECK (read_only IN (0, 1)),
    PRIMARY KEY (workload_id, path),
    UNIQUE (workload_id, volume_id)
) STRICT;
CREATE INDEX cube_mount_volume_ix ON cube_mount (volume_id);

-- [MVP 2] A Spark's optional command run at boot (M2.9).
CREATE TABLE spark_spec (
    workload_id  TEXT NOT NULL PRIMARY KEY,
    kind         TEXT NOT NULL DEFAULT 'spark' CHECK (kind = 'spark'),
    command      TEXT CHECK (command IS NULL OR length(command) BETWEEN 1 AND 4096),
    FOREIGN KEY (workload_id, kind) REFERENCES workload (id, kind) ON DELETE CASCADE
) STRICT;

-- ---------------------------------------------------------------------
-- 4. Storage
-- ---------------------------------------------------------------------

-- Root and data volumes (D-28, D-74). Local to one thin pool, so to one node (H-21).
CREATE TABLE volume (
    id                    TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    project_id            TEXT    NOT NULL REFERENCES project (id) ON DELETE RESTRICT,
    name                  TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 63),
    kind                  TEXT    NOT NULL CHECK (kind IN ('root', 'data')),
    size_gib              INTEGER NOT NULL CHECK (size_gib > 0),             -- grows only (H-46)
    pool_id               TEXT    NOT NULL REFERENCES storage_pool (id) ON DELETE RESTRICT,
    image_id              TEXT    REFERENCES image (id) ON DELETE RESTRICT,  -- base image of a root volume
    full_clone            INTEGER NOT NULL DEFAULT 0 CHECK (full_clone IN (0, 1)),  -- D-69; else linked clone (H-31)
    attached_workload_id  TEXT    REFERENCES workload (id) ON DELETE SET NULL,
    delete_with_workload  INTEGER NOT NULL DEFAULT 1 CHECK (delete_with_workload IN (0, 1)),  -- D-28, D-74
    created_by            TEXT    REFERENCES account (id) ON DELETE SET NULL,
    created_at            INTEGER NOT NULL,
    deleted_at            INTEGER,
    UNIQUE (project_id, name),
    CHECK (kind <> 'root' OR image_id IS NOT NULL),
    CHECK (full_clone = 0 OR image_id IS NOT NULL)
) STRICT;
CREATE INDEX volume_pool_ix ON volume (pool_id);
CREATE INDEX volume_image_ix ON volume (image_id);
CREATE INDEX volume_workload_ix ON volume (attached_workload_id);
CREATE UNIQUE INDEX volume_one_boot_disk_ux ON volume (attached_workload_id)
    WHERE kind = 'root' AND attached_workload_id IS NOT NULL;

-- Observed state; "in use" vs "detached" is derived from the attachment.
CREATE TABLE volume_status (
    volume_id    TEXT    NOT NULL PRIMARY KEY REFERENCES volume (id) ON DELETE CASCADE,
    state        TEXT    NOT NULL CHECK (state IN ('creating', 'ready', 'lost', 'deleting')),
    reported_at  INTEGER NOT NULL
) STRICT;

-- Copy-on-write snapshots on the same disk (H-22).
CREATE TABLE snapshot (
    id          TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    volume_id   TEXT    NOT NULL REFERENCES volume (id) ON DELETE CASCADE,
    name        TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 63),
    state       TEXT    NOT NULL CHECK (state IN ('creating', 'ready', 'deleting')),
    created_by  TEXT    REFERENCES account (id) ON DELETE SET NULL,
    created_at  INTEGER NOT NULL,
    UNIQUE (volume_id, name)
) STRICT;

-- A row means backups are on for that workload; off by default (H-21, D-94).
-- Interval schedules count from enabled_at (D-95); cron for anything else.
CREATE TABLE backup_schedule (
    workload_id  TEXT    NOT NULL PRIMARY KEY REFERENCES workload (id) ON DELETE CASCADE,
    mode         TEXT    NOT NULL CHECK (mode IN ('interval', 'cron')),
    every_n      INTEGER CHECK (every_n IS NULL OR every_n >= 1),
    keep_last    INTEGER NOT NULL DEFAULT 7 CHECK (keep_last >= 1),  -- older successful backups are pruned
    unit         TEXT    CHECK (unit IS NULL OR unit IN ('day', 'week', 'month')),
    cron_expr    TEXT,
    enabled_by   TEXT    REFERENCES account (id) ON DELETE SET NULL,
    enabled_at   INTEGER NOT NULL,
    CHECK ((mode = 'interval' AND every_n IS NOT NULL AND unit IS NOT NULL AND cron_expr IS NULL)
        OR (mode = 'cron' AND cron_expr IS NOT NULL AND every_n IS NULL AND unit IS NULL))
) STRICT;

-- One backup run of one workload (D-93).
CREATE TABLE backup (
    id            TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    project_id    TEXT    NOT NULL REFERENCES project (id) ON DELETE RESTRICT,
    workload_id   TEXT    REFERENCES workload (id) ON DELETE SET NULL,
    state         TEXT    NOT NULL CHECK (state IN ('queued', 'running', 'succeeded', 'failed')),
    started_at    INTEGER,
    finished_at   INTEGER,
    error         TEXT,
    CHECK (finished_at IS NULL OR (started_at IS NOT NULL AND finished_at >= started_at)),
    CHECK (state <> 'failed' OR error IS NOT NULL)
) STRICT;
CREATE INDEX backup_project_ix ON backup (project_id);
CREATE INDEX backup_workload_ix ON backup (workload_id, started_at);

-- One compressed file per disk in a run (D-93).
CREATE TABLE backup_file (
    backup_id   TEXT    NOT NULL REFERENCES backup (id) ON DELETE CASCADE,
    volume_id   TEXT    REFERENCES volume (id) ON DELETE SET NULL,
    path        TEXT    NOT NULL,
    size_bytes  INTEGER NOT NULL CHECK (size_bytes >= 0),
    PRIMARY KEY (backup_id, path)
) STRICT;
CREATE INDEX backup_file_volume_ix ON backup_file (volume_id);

-- ---------------------------------------------------------------------
-- 5. Networking
-- ---------------------------------------------------------------------

-- Ranges no VPC may touch (H-13). IP pools are reserved too (by query, not copied).
CREATE TABLE reserved_range (
    id          TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    cidr        TEXT    NOT NULL UNIQUE CHECK (cidr LIKE '%/%'),
    label       TEXT    NOT NULL,
    created_by  TEXT    REFERENCES account (id) ON DELETE SET NULL,
    created_at  INTEGER NOT NULL
) STRICT;

-- One owner project, shareable (H-17); one VXLAN segment each (D-40).
-- "in conflict" (H-13) and "record only / active" (H-24) are derived, not stored.
CREATE TABLE vpc (
    id          TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    project_id  TEXT    NOT NULL REFERENCES project (id) ON DELETE RESTRICT,
    name        TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 63),
    cidr        TEXT    NOT NULL CHECK (cidr LIKE '%/%'),
    vni         INTEGER NOT NULL UNIQUE CHECK (vni BETWEEN 1 AND 16777215),  -- 24-bit VNI
    is_default  INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),     -- H-16
    created_by  TEXT    REFERENCES account (id) ON DELETE SET NULL,
    created_at  INTEGER NOT NULL,
    UNIQUE (project_id, name)
) STRICT;
CREATE UNIQUE INDEX vpc_one_default_ux ON vpc (project_id) WHERE is_default = 1;

CREATE TABLE vpc_share (
    vpc_id      TEXT    NOT NULL REFERENCES vpc (id) ON DELETE CASCADE,
    project_id  TEXT    NOT NULL REFERENCES project (id) ON DELETE CASCADE,
    shared_by   TEXT    REFERENCES account (id) ON DELETE SET NULL,
    shared_at   INTEGER NOT NULL,
    PRIMARY KEY (vpc_id, project_id)
) STRICT;
CREATE INDEX vpc_share_project_ix ON vpc_share (project_id);

CREATE TABLE subnet (
    id          TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    vpc_id      TEXT    NOT NULL REFERENCES vpc (id) ON DELETE CASCADE,
    name        TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 63),
    cidr        TEXT    NOT NULL CHECK (cidr LIKE '%/%'),
    gateway_ip  TEXT    NOT NULL,                 -- same gateway IP and MAC on every node (D-43)
    created_at  INTEGER NOT NULL,
    UNIQUE (vpc_id, name),
    UNIQUE (vpc_id, cidr)
) STRICT;

-- Peering between non-overlapping VPCs (H-14). Stored once per pair.
-- [MVP 2] VPC peering
CREATE TABLE vpc_peering (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    vpc_low_id   TEXT    NOT NULL REFERENCES vpc (id) ON DELETE CASCADE,
    vpc_high_id  TEXT    NOT NULL REFERENCES vpc (id) ON DELETE CASCADE,
    created_by   TEXT    REFERENCES account (id) ON DELETE SET NULL,
    created_at   INTEGER NOT NULL,
    CHECK (vpc_low_id < vpc_high_id),
    UNIQUE (vpc_low_id, vpc_high_id)
) STRICT;
CREATE INDEX vpc_peering_high_ix ON vpc_peering (vpc_high_id);

CREATE TABLE security_group (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    vpc_id       TEXT    NOT NULL REFERENCES vpc (id) ON DELETE CASCADE,
    name         TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 63),
    description  TEXT,
    is_default   INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),  -- H-18
    created_at   INTEGER NOT NULL,
    UNIQUE (vpc_id, name)
) STRICT;
CREATE UNIQUE INDEX security_group_one_default_ux ON security_group (vpc_id) WHERE is_default = 1;

-- A rule's remote side is a CIDR or another group (the default group's
-- "between members" rule points at itself).
CREATE TABLE security_rule (
    id               TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    group_id         TEXT    NOT NULL REFERENCES security_group (id) ON DELETE CASCADE,
    direction        TEXT    NOT NULL CHECK (direction IN ('ingress', 'egress')),
    protocol         TEXT    NOT NULL CHECK (protocol IN ('tcp', 'udp', 'icmp', 'any')),
    port_from        INTEGER CHECK (port_from BETWEEN 1 AND 65535),
    port_to          INTEGER CHECK (port_to BETWEEN 1 AND 65535),
    remote_cidr      TEXT    CHECK (remote_cidr IS NULL OR remote_cidr LIKE '%/%'),
    remote_group_id  TEXT    REFERENCES security_group (id) ON DELETE CASCADE,
    description      TEXT,
    CHECK ((remote_cidr IS NULL) <> (remote_group_id IS NULL)),
    CHECK ((port_from IS NULL) = (port_to IS NULL)),
    CHECK (port_from IS NULL OR (protocol IN ('tcp', 'udp') AND port_from <= port_to))
) STRICT;
CREATE INDEX security_rule_group_ix ON security_rule (group_id);
CREATE INDEX security_rule_remote_ix ON security_rule (remote_group_id);

-- Suggested profiles web and ssh (H-19). Picking one copies its rules; the
-- copies keep no link to the preset (D-67), so there is no FK from security_rule.
CREATE TABLE rule_preset (
    id           TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    name         TEXT NOT NULL UNIQUE,
    description  TEXT
) STRICT;

CREATE TABLE rule_preset_rule (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    preset_id    TEXT    NOT NULL REFERENCES rule_preset (id) ON DELETE CASCADE,
    direction    TEXT    NOT NULL CHECK (direction IN ('ingress', 'egress')),
    protocol     TEXT    NOT NULL CHECK (protocol IN ('tcp', 'udp', 'icmp', 'any')),
    port_from    INTEGER CHECK (port_from BETWEEN 1 AND 65535),
    port_to      INTEGER CHECK (port_to BETWEEN 1 AND 65535),
    remote_cidr  TEXT    NOT NULL CHECK (remote_cidr LIKE '%/%'),
    CHECK ((port_from IS NULL) = (port_to IS NULL)),
    CHECK (port_from IS NULL OR (protocol IN ('tcp', 'udp') AND port_from <= port_to))
) STRICT;
CREATE INDEX rule_preset_rule_preset_ix ON rule_preset_rule (preset_id);

-- A virtual network interface (vNIC) connects a workload to one subnet.
CREATE TABLE nic (
    id           TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    workload_id  TEXT NOT NULL UNIQUE REFERENCES workload (id) ON DELETE CASCADE,
    subnet_id    TEXT NOT NULL REFERENCES subnet (id) ON DELETE RESTRICT,
    private_ip   TEXT NOT NULL,
    mac          TEXT NOT NULL UNIQUE CHECK (length(mac) = 17),
    UNIQUE (subnet_id, private_ip)
) STRICT;

CREATE TABLE nic_security_group (
    nic_id    TEXT NOT NULL REFERENCES nic (id) ON DELETE CASCADE,
    group_id  TEXT NOT NULL REFERENCES security_group (id) ON DELETE RESTRICT,
    PRIMARY KEY (nic_id, group_id)
) STRICT;
CREATE INDEX nic_security_group_group_ix ON nic_security_group (group_id);

-- Pseudo public IP pools (D-85, D-109): a subnet of any size, an allocation
-- range inside it, one default pool, and the nodes on that network.
CREATE TABLE ip_pool (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    name         TEXT    NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 63),
    subnet_cidr  TEXT    NOT NULL CHECK (subnet_cidr LIKE '%/%'),
    range_start  TEXT    NOT NULL,
    range_end    TEXT    NOT NULL,
    is_default   INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
    created_at   INTEGER NOT NULL
) STRICT;
CREATE UNIQUE INDEX ip_pool_one_default_ux ON ip_pool (is_default) WHERE is_default = 1;

CREATE TABLE ip_pool_node (
    pool_id  TEXT NOT NULL REFERENCES ip_pool (id) ON DELETE CASCADE,
    node_id  TEXT NOT NULL REFERENCES node (id) ON DELETE CASCADE,
    interface TEXT NOT NULL CHECK (length(trim(interface)) > 0),
    PRIMARY KEY (pool_id, node_id)
) STRICT;
CREATE INDEX ip_pool_node_node_ix ON ip_pool_node (node_id);

-- An address held by a project (counts against its quota, D-88) and NATed 1:1
-- to one vNIC (H-20). Moving it re-points nic_id.
CREATE TABLE public_ip (
    id            TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    pool_id       TEXT    NOT NULL REFERENCES ip_pool (id) ON DELETE RESTRICT,
    address       TEXT    NOT NULL,
    project_id    TEXT    NOT NULL REFERENCES project (id) ON DELETE RESTRICT,
    nic_id        TEXT    UNIQUE REFERENCES nic (id) ON DELETE SET NULL,
    allocated_at  INTEGER NOT NULL,
    UNIQUE (pool_id, address)
) STRICT;
CREATE INDEX public_ip_project_ix ON public_ip (project_id);

-- Virtual IP: a resource of its own in the VPC (H-50).
CREATE TABLE virtual_ip (
    id          TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    subnet_id   TEXT    NOT NULL REFERENCES subnet (id) ON DELETE CASCADE,
    name        TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 63),
    address     TEXT    NOT NULL,
    created_at  INTEGER NOT NULL,
    UNIQUE (subnet_id, address),
    UNIQUE (subnet_id, name)
) STRICT;

-- The vNICs allowed to hold the virtual IP (spec).
CREATE TABLE virtual_ip_member (
    vip_id  TEXT NOT NULL REFERENCES virtual_ip (id) ON DELETE CASCADE,
    nic_id  TEXT NOT NULL REFERENCES nic (id) ON DELETE CASCADE,
    PRIMARY KEY (vip_id, nic_id)
) STRICT;
CREATE INDEX virtual_ip_member_nic_ix ON virtual_ip_member (nic_id);

-- Who holds it now (status; Nephos only records the holder). The composite FK
-- makes the holder always one of the allowed members.
CREATE TABLE virtual_ip_status (
    vip_id         TEXT    NOT NULL PRIMARY KEY REFERENCES virtual_ip (id) ON DELETE CASCADE,
    holder_nic_id  TEXT,                                -- NULL = unheld
    reported_at    INTEGER NOT NULL,
    FOREIGN KEY (vip_id, holder_nic_id) REFERENCES virtual_ip_member (vip_id, nic_id)
) STRICT;

-- User DNS records (H-43). Automatic name and PTR records come from vNICs and
-- are not stored.
CREATE TABLE dns_record (
    id          TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    vpc_id      TEXT    NOT NULL REFERENCES vpc (id) ON DELETE CASCADE,
    name        TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 253),
    type        TEXT    NOT NULL CHECK (type IN ('A', 'AAAA', 'CNAME', 'TXT', 'SRV')),
    value       TEXT    NOT NULL,
    ttl         INTEGER NOT NULL DEFAULT 300 CHECK (ttl BETWEEN 1 AND 86400),
    created_by  TEXT    REFERENCES account (id) ON DELETE SET NULL,
    created_at  INTEGER NOT NULL,
    UNIQUE (vpc_id, name, type, value)
) STRICT;

-- [MVP 2] Cloudflare Tunnel add-on, one per cluster (D-44, D-112). The tunnel
-- token is a sealed secret; replicas say which nodes run cloudflared (two keep
-- it up when one node fails). Tailscale is per-VPC below (vpc_tailscale).
CREATE TABLE tunnel_addon (
    id                      INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
    cloudflare_enabled      INTEGER NOT NULL DEFAULT 0 CHECK (cloudflare_enabled IN (0, 1)),
    cloudflare_tunnel_name  TEXT,
    cloudflare_zone         TEXT,
    cloudflare_token        TEXT    UNIQUE REFERENCES sealed_secret (name) ON DELETE RESTRICT,
    updated_by              TEXT    REFERENCES account (id) ON DELETE SET NULL,
    updated_at              INTEGER NOT NULL,
    CHECK (cloudflare_enabled = 0 OR (cloudflare_token IS NOT NULL AND cloudflare_zone IS NOT NULL))
) STRICT;

CREATE TABLE tunnel_replica (
    addon    TEXT NOT NULL CHECK (addon IN ('cloudflare')),
    node_id  TEXT NOT NULL REFERENCES node (id) ON DELETE CASCADE,
    PRIMARY KEY (addon, node_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX tunnel_replica_node_ix ON tunnel_replica (node_id);

-- [MVP 2] What Strata reports for the cluster tunnel add-on.
CREATE TABLE tunnel_status (
    addon        TEXT    NOT NULL PRIMARY KEY CHECK (addon IN ('cloudflare')),
    state        TEXT    NOT NULL CHECK (state IN ('off', 'connecting', 'connected', 'error')),
    message      TEXT,
    reported_at  INTEGER NOT NULL
) STRICT;

-- [MVP 2] Per-VPC Tailscale subnet router (D-44, D-112). The auth key is a
-- sealed secret; replicas say which nodes run the router for this VPC (two
-- keep a route up when one node fails). Real subnet CIDRs are advertised
-- directly (no 198.18.0.0/15 mapping).
CREATE TABLE vpc_tailscale (
    vpc_id        TEXT    NOT NULL PRIMARY KEY REFERENCES vpc (id) ON DELETE CASCADE,
    enabled       INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
    tailnet       TEXT,
    auth_key      TEXT    UNIQUE REFERENCES sealed_secret (name) ON DELETE RESTRICT,
    machine_name  TEXT    CHECK (machine_name IS NULL OR (machine_name GLOB '[a-z]*' AND machine_name NOT GLOB '*[^a-z0-9-]*')),
    advertise     TEXT    NOT NULL DEFAULT 'every_subnet' CHECK (advertise IN ('every_subnet', 'selected')),
    updated_by    TEXT    REFERENCES account (id) ON DELETE SET NULL,
    updated_at    INTEGER NOT NULL,
    CHECK (enabled = 0 OR (auth_key IS NOT NULL AND machine_name IS NOT NULL))
) STRICT;

CREATE TABLE vpc_tailscale_replica (
    vpc_id   TEXT NOT NULL REFERENCES vpc_tailscale (vpc_id) ON DELETE CASCADE,
    node_id  TEXT NOT NULL REFERENCES node (id) ON DELETE CASCADE,
    PRIMARY KEY (vpc_id, node_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX vpc_tailscale_replica_node_ix ON vpc_tailscale_replica (node_id);

-- [MVP 2] What Strata reports for a VPC's Tailscale subnet router.
CREATE TABLE vpc_tailscale_status (
    vpc_id       TEXT    NOT NULL PRIMARY KEY REFERENCES vpc_tailscale (vpc_id) ON DELETE CASCADE,
    state        TEXT    NOT NULL CHECK (state IN ('off', 'connecting', 'connected', 'error')),
    message      TEXT,
    reported_at  INTEGER NOT NULL
) STRICT;

-- [MVP 2] Per-subnet advertising and approval state for its VPC's Tailscale
-- router. advertised matters when advertise is 'selected'; with 'every_subnet'
-- every subnet is advertised using its real CIDR directly.
CREATE TABLE vpc_tailscale_route (
    subnet_id    TEXT    NOT NULL PRIMARY KEY REFERENCES subnet (id) ON DELETE CASCADE,
    advertised   INTEGER NOT NULL DEFAULT 1 CHECK (advertised IN (0, 1)),
    approved     INTEGER NOT NULL DEFAULT 0 CHECK (approved IN (0, 1)),
    reported_at  INTEGER NOT NULL
) STRICT;

-- [MVP 2] A workload port published through Cloudflare Tunnel (M2.4, M2.5);
-- access = visitors sign in with Cloudflare Access.
CREATE TABLE published_hostname (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    hostname     TEXT    NOT NULL UNIQUE CHECK (length(hostname) BETWEEN 3 AND 253 AND hostname = lower(hostname) AND hostname NOT GLOB '*[^a-z0-9.-]*'),
    workload_id  TEXT    NOT NULL REFERENCES workload (id) ON DELETE CASCADE,
    port         INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
    protocol     TEXT    NOT NULL DEFAULT 'http' CHECK (protocol IN ('http', 'https')),
    access       INTEGER NOT NULL DEFAULT 0 CHECK (access IN (0, 1)),
    created_by   TEXT    REFERENCES account (id) ON DELETE SET NULL,
    created_at   INTEGER NOT NULL
) STRICT;
CREATE INDEX published_hostname_workload_ix ON published_hostname (workload_id);

-- ---------------------------------------------------------------------
-- 6. Operations: jobs, locks, metrics, alerts, notifications, audit
-- ---------------------------------------------------------------------

-- Idempotency-Key replays (IETF draft, Stripe). Written in the same Raft
-- entry as the write it guards, so a retry after a leader change still gets
-- the sanitized result. Never store one-time secrets or commands containing them.
-- Join token requests reserve a conflict marker before dispatch. Prune after 24 h.
CREATE TABLE idempotency_key (
    account_id      TEXT    NOT NULL REFERENCES account (id) ON DELETE CASCADE,
    key             TEXT    NOT NULL CHECK (length(key) BETWEEN 1 AND 255),
    request_sha256  BLOB    NOT NULL CHECK (length(request_sha256) = 32),  -- method, path and body
    status          INTEGER NOT NULL CHECK (status BETWEEN 200 AND 599),
    response        BLOB    NOT NULL,
    created_at      INTEGER NOT NULL,
    expires_at      INTEGER NOT NULL CHECK (expires_at > created_at),
    PRIMARY KEY (account_id, key)
) STRICT, WITHOUT ROWID;
CREATE INDEX idempotency_key_expires_ix ON idempotency_key (expires_at);

-- Job queue as a plain table (D-81). A worker claims with UPDATE ... RETURNING
-- inside BEGIN IMMEDIATE (D-105). The target is polymorphic, so it has no FK.
CREATE TABLE job (
    id             TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    kind           TEXT    NOT NULL,
    state          TEXT    NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
    project_id     TEXT    REFERENCES project (id) ON DELETE SET NULL,
    resource_type  TEXT,
    resource_id    TEXT,
    payload        TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(payload)),
    attempts       INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts   INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
    run_after      INTEGER NOT NULL,
    claimed_by     TEXT,
    claimed_at     INTEGER,
    finished_at    INTEGER,
    error          TEXT,
    created_by     TEXT    REFERENCES account (id) ON DELETE SET NULL,
    created_at     INTEGER NOT NULL,
    CHECK ((state = 'running') = (claimed_by IS NOT NULL)),
    CHECK ((resource_type IS NULL) = (resource_id IS NULL))
) STRICT;
CREATE INDEX job_queue_ix ON job (state, run_after);
CREATE INDEX job_resource_ix ON job (resource_type, resource_id);
CREATE INDEX job_project_ix ON job (project_id);

-- "Operations with steps", carried over from today's Nephos.
CREATE TABLE job_step (
    job_id       TEXT    NOT NULL REFERENCES job (id) ON DELETE CASCADE,
    seq          INTEGER NOT NULL CHECK (seq >= 1),
    name         TEXT    NOT NULL,
    state        TEXT    NOT NULL CHECK (state IN ('pending', 'running', 'done', 'failed', 'skipped')),
    started_at   INTEGER,
    finished_at  INTEGER,
    error        TEXT,
    PRIMARY KEY (job_id, seq)
) STRICT;

-- Last Raft log index applied to this copy (D-61); written in the same
-- transaction as the changeset it records.
CREATE TABLE store_applied (
    id          INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
    raft_index  INTEGER NOT NULL CHECK (raft_index >= 0),
    raft_term   INTEGER NOT NULL CHECK (raft_term >= 0)
) STRICT;

-- Advisory locks become lock rows (D-81).
CREATE TABLE store_lock (
    name         TEXT    NOT NULL PRIMARY KEY,
    holder       TEXT    NOT NULL,
    acquired_at  INTEGER NOT NULL,
    expires_at   INTEGER NOT NULL CHECK (expires_at > acquired_at)
) STRICT;

-- One series per (node or workload, metric) (H-41, D-14).
CREATE TABLE metric_series (
    id           INTEGER PRIMARY KEY,
    node_id      TEXT    REFERENCES node (id) ON DELETE CASCADE,
    workload_id  TEXT    REFERENCES workload (id) ON DELETE CASCADE,
    metric       TEXT    NOT NULL CHECK (metric IN ('cpu', 'memory', 'disk', 'cpu_steal', 'disk_read_bytes', 'disk_write_bytes', 'disk_read_ops', 'disk_write_ops', 'net_rx_bytes', 'net_tx_bytes', 'uptime', 'load_1m', 'load_5m', 'load_15m')),
    CHECK (metric NOT IN ('load_1m', 'load_5m', 'load_15m') OR node_id IS NOT NULL),
    CHECK ((node_id IS NULL) <> (workload_id IS NULL))
) STRICT;
CREATE UNIQUE INDEX metric_series_node_ux ON metric_series (node_id, metric) WHERE node_id IS NOT NULL;
CREATE UNIQUE INDEX metric_series_workload_ux ON metric_series (workload_id, metric) WHERE workload_id IS NOT NULL;

-- Full detail, about every 10 s, kept 7 days by default.
CREATE TABLE metric_point (
    series_id  INTEGER NOT NULL REFERENCES metric_series (id) ON DELETE CASCADE,
    ts         INTEGER NOT NULL,
    value      REAL    NOT NULL,
    PRIMARY KEY (series_id, ts)
) STRICT, WITHOUT ROWID;

-- Hourly averages, kept 1 year by default.
CREATE TABLE metric_hourly (
    series_id  INTEGER NOT NULL REFERENCES metric_series (id) ON DELETE CASCADE,
    hour_ts    INTEGER NOT NULL CHECK (hour_ts % 3600000 = 0),
    avg_value  REAL    NOT NULL,
    samples    INTEGER NOT NULL CHECK (samples >= 1),
    PRIMARY KEY (series_id, hour_ts)
) STRICT, WITHOUT ROWID;

-- Saved monitoring dashboards (O1, M2.15 "Save to dashboard"). Each row holds
-- a project's dashboard name and its ordered JSON array of chart queries
-- (title, metric query, relative window); opaque to SQL (D-86).
CREATE TABLE dashboard (
    id          TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    project_id  TEXT    NOT NULL REFERENCES project (id) ON DELETE CASCADE,
    name        TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    charts      TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(charts) AND json_type(charts) = 'array'),
    created_by  TEXT    REFERENCES account (id) ON DELETE SET NULL,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL,
    UNIQUE (project_id, name)
) STRICT;
CREATE INDEX dashboard_project_ix ON dashboard (project_id);
CREATE INDEX dashboard_created_by_ix ON dashboard (created_by);

-- Alert policies (MVP 1, Tae 19 Dec; widens H-48). Built-in policies are
-- seeded rows, cluster-wide (project_id NULL), with no condition: admins only
-- switch them on and off. A custom policy belongs to one project and holds
-- its condition: aggregation of a metric, compared with a threshold, held for
-- duration_s; Nephos checks it every minute against metric_point. With no
-- rows in alert_policy_workload or alert_policy_label it covers every
-- workload in the project. Every alert goes to the outbox, so the bell (the
-- only provider in v1) needs no per-policy list; the API's notify and
-- applies_to fields are worked out, not stored.
CREATE TABLE alert_policy (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    project_id   TEXT    REFERENCES project (id) ON DELETE CASCADE,       -- NULL = built-in, cluster-wide
    name         TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    built_in     TEXT    CHECK (built_in IN ('node_down', 'pool_warn', 'pool_block', 'workload_crashed', 'range_reserved', 'backup_failed', 'quota_near_cap')),
    enabled      INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    metric       TEXT    CHECK (metric IN ('cpu', 'memory', 'disk', 'cpu_steal', 'disk_read_bytes', 'disk_write_bytes', 'disk_read_ops', 'disk_write_ops', 'net_rx_bytes', 'net_tx_bytes', 'uptime')),  -- workload metrics only
    aggregation  TEXT    CHECK (aggregation IN ('mean', 'max', 'min')),
    comparison   TEXT    CHECK (comparison IN ('above', 'below')),
    threshold    REAL,
    duration_s   INTEGER CHECK (duration_s >= 60),
    created_by   TEXT    REFERENCES account (id) ON DELETE SET NULL,
    created_at   INTEGER NOT NULL,
    updated_at   INTEGER NOT NULL,
    CHECK ((built_in IS NULL) = (project_id IS NOT NULL)),
    CHECK (CASE WHEN built_in IS NULL
                THEN metric IS NOT NULL AND aggregation IS NOT NULL AND comparison IS NOT NULL
                     AND threshold IS NOT NULL AND duration_s IS NOT NULL
                ELSE metric IS NULL AND aggregation IS NULL AND comparison IS NULL
                     AND threshold IS NULL AND duration_s IS NULL END)
) STRICT;
CREATE UNIQUE INDEX alert_policy_name_ux ON alert_policy (project_id, name) WHERE project_id IS NOT NULL;
CREATE UNIQUE INDEX alert_policy_built_in_ux ON alert_policy (built_in) WHERE built_in IS NOT NULL;
CREATE INDEX alert_policy_created_by_ix ON alert_policy (created_by);

-- A custom policy narrowed to some workloads (the API's filter.resource_ids).
CREATE TABLE alert_policy_workload (
    policy_id    TEXT NOT NULL REFERENCES alert_policy (id) ON DELETE CASCADE,
    workload_id  TEXT NOT NULL REFERENCES workload (id) ON DELETE CASCADE,
    PRIMARY KEY (policy_id, workload_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX alert_policy_workload_ix ON alert_policy_workload (workload_id);

-- A custom policy narrowed by labels (filter.labels): a workload matches when
-- it has every pair. Matching needs workload labels, which the schema lacks.
CREATE TABLE alert_policy_label (
    policy_id  TEXT NOT NULL REFERENCES alert_policy (id) ON DELETE CASCADE,
    key        TEXT NOT NULL CHECK (length(key) BETWEEN 1 AND 63 AND key = lower(key)),
    value      TEXT NOT NULL CHECK (length(value) <= 63 AND value = lower(value)),
    PRIMARY KEY (policy_id, key)
) STRICT, WITHOUT ROWID;

-- Alerts raised when something breaks (H-48) or a policy trips. kind keeps
-- what raised it, so the alert keeps its meaning after a custom policy is
-- deleted (policy_id goes NULL).
CREATE TABLE alert (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    kind         TEXT    NOT NULL CHECK (kind IN ('node_down', 'pool_warn', 'pool_block', 'workload_crashed', 'range_reserved', 'backup_failed', 'quota_near_cap', 'custom')),
    policy_id    TEXT    REFERENCES alert_policy (id) ON DELETE SET NULL,
    severity     TEXT    NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
    project_id   TEXT    REFERENCES project (id) ON DELETE CASCADE,  -- NULL = cluster-wide, for admins
    node_id      TEXT    REFERENCES node (id) ON DELETE SET NULL,
    pool_id      TEXT    REFERENCES storage_pool (id) ON DELETE SET NULL,
    workload_id  TEXT    REFERENCES workload (id) ON DELETE SET NULL,
    message      TEXT    NOT NULL,
    raised_at    INTEGER NOT NULL,
    acknowledged_by TEXT REFERENCES account (id) ON DELETE SET NULL,
    acknowledged_at INTEGER CHECK (acknowledged_at IS NULL OR acknowledged_at >= raised_at),
    resolved_at  INTEGER CHECK (resolved_at IS NULL OR resolved_at >= raised_at),
    CHECK (acknowledged_at IS NOT NULL OR acknowledged_by IS NULL)
) STRICT;
CREATE INDEX alert_open_ix ON alert (resolved_at, raised_at);
CREATE INDEX alert_project_ix ON alert (project_id);
CREATE INDEX alert_node_ix ON alert (node_id);
CREATE INDEX alert_pool_ix ON alert (pool_id);
CREATE INDEX alert_workload_ix ON alert (workload_id);
CREATE INDEX alert_policy_ix ON alert (policy_id);
CREATE INDEX alert_acknowledged_by_ix ON alert (acknowledged_by);

-- An alert raised by a policy has that policy's kind: its built-in name, or
-- 'custom'. Checked on insert; policy_id never changes later except to NULL.
CREATE TRIGGER alert_kind_matches_policy
BEFORE INSERT ON alert
WHEN NEW.policy_id IS NOT NULL
 AND NEW.kind IS NOT (SELECT coalesce(built_in, 'custom') FROM alert_policy WHERE id = NEW.policy_id)
BEGIN
    SELECT RAISE(ABORT, 'alert kind must match its policy');
END;

-- The outbox (D-23): written once. AUTOINCREMENT keeps ids rising and never
-- reused, so the bell can catch up from the last id it saw (D-73).
CREATE TABLE notification (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    alert_id    TEXT    REFERENCES alert (id) ON DELETE SET NULL,
    project_id  TEXT    REFERENCES project (id) ON DELETE CASCADE,  -- NULL = cluster-wide, for admins
    title       TEXT    NOT NULL,
    body        TEXT    NOT NULL,
    created_at  INTEGER NOT NULL
) STRICT;
CREATE INDEX notification_alert_ix ON notification (alert_id);
CREATE INDEX notification_project_ix ON notification (project_id, id);

-- Providers implement one send() trait; their settings live in config (D-82).
-- v1 ships only 'bell' (D-21, H-48).
CREATE TABLE notification_provider (
    id        TEXT    NOT NULL PRIMARY KEY CHECK (id GLOB '[a-z]*' AND id NOT GLOB '*[^a-z0-9_]*'),
    enabled   INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    added_at  INTEGER NOT NULL
) STRICT;

-- One delivery row per provider for each notification, with retries (D-73).
CREATE TABLE notification_delivery (
    notification_id  INTEGER NOT NULL REFERENCES notification (id) ON DELETE CASCADE,
    provider_id      TEXT    NOT NULL REFERENCES notification_provider (id) ON DELETE CASCADE,
    state            TEXT    NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'sent', 'failed')),
    attempts         INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    next_attempt_at  INTEGER,
    sent_at          INTEGER,
    last_error       TEXT,
    PRIMARY KEY (notification_id, provider_id),
    CHECK ((state = 'sent') = (sent_at IS NOT NULL))
) STRICT;
CREATE INDEX notification_delivery_due_ix ON notification_delivery (provider_id, state, next_attempt_at);

-- Who created, changed or deleted what, and when (H-44). Append-only.
-- No FKs on purpose: an entry must outlive the account and resource it names,
-- so it keeps their ids and names as they were.
CREATE TABLE audit_event (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    at             INTEGER NOT NULL,
    actor_id       TEXT,                    -- NULL = Nephos itself
    actor_name     TEXT,
    via_token_id   TEXT,                    -- [MVP 3] when the call used an API token
    project_id     TEXT,
    action         TEXT    NOT NULL CHECK (action IN ('create', 'update', 'delete')),
    resource_type  TEXT    NOT NULL,
    resource_id    TEXT    NOT NULL,
    resource_name  TEXT,
    detail         TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(detail))
) STRICT;
CREATE INDEX audit_event_project_ix ON audit_event (project_id, at);
CREATE INDEX audit_event_resource_ix ON audit_event (resource_type, resource_id);
CREATE INDEX audit_event_actor_ix ON audit_event (actor_id, at);

-- ---------------------------------------------------------------------
-- 7. Cross-table rules that a CHECK or FK can't express
-- ---------------------------------------------------------------------

-- Disks only grow (H-46).
CREATE TRIGGER volume_grow_only BEFORE UPDATE OF size_gib ON volume
WHEN NEW.size_gib < OLD.size_gib
BEGIN SELECT RAISE(ABORT, 'volume size can only grow'); END;

-- A volume attaches only to a workload of its own project on its own node (H-21).
CREATE TRIGGER volume_attach_check_ins BEFORE INSERT ON volume
WHEN NEW.attached_workload_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'volume and workload must be in the same project and on the same node')
    WHERE NOT EXISTS (
        SELECT 1 FROM workload w JOIN storage_pool p ON p.id = NEW.pool_id
        WHERE w.id = NEW.attached_workload_id AND w.project_id = NEW.project_id AND w.home_node_id = p.node_id);
END;
CREATE TRIGGER volume_attach_check_upd BEFORE UPDATE OF attached_workload_id, pool_id ON volume
WHEN NEW.attached_workload_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'volume and workload must be in the same project and on the same node')
    WHERE NOT EXISTS (
        SELECT 1 FROM workload w JOIN storage_pool p ON p.id = NEW.pool_id
        WHERE w.id = NEW.attached_workload_id AND w.project_id = NEW.project_id AND w.home_node_id = p.node_id);
END;
-- A cold move (D-71) moves the workload and its volumes in one transaction;
-- the check above runs on the volume rows, the workload's own row is free.

-- A device attaches only to a workload of its project, on the device's node (H-47).
CREATE TRIGGER device_attach_check_ins BEFORE INSERT ON device
WHEN NEW.attached_workload_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'device must be attached to a workload of its project on its node')
    WHERE NOT EXISTS (
        SELECT 1 FROM workload w
        WHERE w.id = NEW.attached_workload_id AND w.project_id = NEW.project_id AND w.home_node_id = NEW.node_id);
END;
CREATE TRIGGER device_attach_check_upd BEFORE UPDATE OF attached_workload_id, project_id ON device
WHEN NEW.attached_workload_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'device must be attached to a workload of its project on its node')
    WHERE NOT EXISTS (
        SELECT 1 FROM workload w
        WHERE w.id = NEW.attached_workload_id AND w.project_id = NEW.project_id AND w.home_node_id = NEW.node_id);
END;
-- While attached, the workload can't move to another node (H-47).
CREATE TRIGGER workload_pinned_by_device BEFORE UPDATE OF home_node_id ON workload
WHEN NEW.home_node_id <> OLD.home_node_id
 AND EXISTS (SELECT 1 FROM device d WHERE d.attached_workload_id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'a workload with a device attached cannot move'); END;

-- A VPC is shared only into other projects (H-17).
CREATE TRIGGER vpc_share_not_owner BEFORE INSERT ON vpc_share
WHEN EXISTS (SELECT 1 FROM vpc v WHERE v.id = NEW.vpc_id AND v.project_id = NEW.project_id)
BEGIN SELECT RAISE(ABORT, 'a VPC cannot be shared into its own project'); END;

-- A vNIC's subnet belongs to a VPC that the workload's project owns or has been shared.
CREATE TRIGGER nic_vpc_visible_ins BEFORE INSERT ON nic
WHEN NOT EXISTS (
    SELECT 1 FROM workload w JOIN subnet s ON s.id = NEW.subnet_id JOIN vpc v ON v.id = s.vpc_id
    WHERE w.id = NEW.workload_id
      AND (v.project_id = w.project_id
           OR EXISTS (SELECT 1 FROM vpc_share vs WHERE vs.vpc_id = v.id AND vs.project_id = w.project_id)))
BEGIN SELECT RAISE(ABORT, 'subnet is not in a VPC owned by or shared with the workload''s project'); END;
-- Hostnames start as the display name and stay stable on rename. DNS must be unique
-- there, also across projects sharing the VPC.
CREATE TRIGGER nic_name_unique_in_vpc BEFORE INSERT ON nic
WHEN EXISTS (
    SELECT 1 FROM nic o JOIN subnet os ON os.id = o.subnet_id JOIN workload ow ON ow.id = o.workload_id
    JOIN subnet ns ON ns.id = NEW.subnet_id JOIN workload nw ON nw.id = NEW.workload_id
    WHERE os.vpc_id = ns.vpc_id AND ow.hostname = nw.hostname AND o.id <> NEW.id)
BEGIN SELECT RAISE(ABORT, 'another workload in this VPC already has that hostname'); END;
CREATE TRIGGER workload_hostname_unique_in_vpc BEFORE UPDATE OF hostname ON workload
WHEN EXISTS (
    SELECT 1 FROM nic n JOIN subnet s ON s.id = n.subnet_id
    JOIN subnet s2 ON s2.vpc_id = s.vpc_id JOIN nic n2 ON n2.subnet_id = s2.id JOIN workload w2 ON w2.id = n2.workload_id
    WHERE n.workload_id = NEW.id AND w2.id <> NEW.id AND w2.hostname = NEW.hostname)
BEGIN SELECT RAISE(ABORT, 'another workload in this VPC already has that hostname'); END;

-- A vNIC may acquire a different hostname through either foreign key.
CREATE TRIGGER nic_hostname_unique_upd BEFORE UPDATE OF subnet_id, workload_id ON nic
WHEN EXISTS (
    SELECT 1 FROM nic o JOIN subnet os ON os.id = o.subnet_id JOIN workload ow ON ow.id = o.workload_id
    JOIN subnet ns ON ns.id = NEW.subnet_id JOIN workload nw ON nw.id = NEW.workload_id
    WHERE os.vpc_id = ns.vpc_id AND ow.hostname = nw.hostname AND o.id <> OLD.id)
BEGIN SELECT RAISE(ABORT, 'another workload in this VPC already has that hostname'); END;

-- Moving a whole subnet changes VPC membership without updating its vNICs.
CREATE TRIGGER subnet_hostname_unique_upd BEFORE UPDATE OF vpc_id ON subnet
WHEN OLD.vpc_id <> NEW.vpc_id AND EXISTS (
    SELECT 1 FROM nic n JOIN workload w ON w.id = n.workload_id
    JOIN subnet s ON s.vpc_id = NEW.vpc_id JOIN nic o ON o.subnet_id = s.id
    JOIN workload ow ON ow.id = o.workload_id
    WHERE n.subnet_id = OLD.id AND ow.hostname = w.hostname)
BEGIN SELECT RAISE(ABORT, 'another workload in this VPC already has that hostname'); END;

-- Security groups on a vNIC come from the vNIC's own VPC.
CREATE TRIGGER nic_sg_same_vpc BEFORE INSERT ON nic_security_group
WHEN NOT EXISTS (
    SELECT 1 FROM nic n JOIN subnet s ON s.id = n.subnet_id JOIN security_group g ON g.id = NEW.group_id
    WHERE n.id = NEW.nic_id AND g.vpc_id = s.vpc_id)
BEGIN SELECT RAISE(ABORT, 'security group belongs to another VPC'); END;

-- A rule's remote group is in the same VPC.
CREATE TRIGGER security_rule_remote_same_vpc BEFORE INSERT ON security_rule
WHEN NEW.remote_group_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM security_group a JOIN security_group b ON b.vpc_id = a.vpc_id
    WHERE a.id = NEW.group_id AND b.id = NEW.remote_group_id)
BEGIN SELECT RAISE(ABORT, 'remote group belongs to another VPC'); END;

-- The same predicates validate existing snapshots and post-update rows.
CREATE VIEW v_invalid_nic_access AS
SELECT n.id AS nic_id, n.subnet_id, n.workload_id, v.id AS vpc_id, w.project_id
FROM nic n JOIN workload w ON w.id = n.workload_id
JOIN subnet s ON s.id = n.subnet_id JOIN vpc v ON v.id = s.vpc_id
WHERE v.project_id <> w.project_id AND NOT EXISTS (
    SELECT 1 FROM vpc_share vs WHERE vs.vpc_id = v.id AND vs.project_id = w.project_id);

CREATE VIEW v_invalid_nic_group AS
SELECT n.id AS nic_id, n.subnet_id, g.id AS group_id
FROM nic_security_group a JOIN nic n ON n.id = a.nic_id
JOIN subnet s ON s.id = n.subnet_id JOIN security_group g ON g.id = a.group_id
WHERE g.vpc_id <> s.vpc_id;

CREATE TRIGGER nic_vpc_visible_upd AFTER UPDATE OF subnet_id, workload_id ON nic
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_access WHERE nic_id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'subnet is not in a VPC owned by or shared with the workload''s project'); END;

CREATE TRIGGER subnet_attachments_upd AFTER UPDATE OF vpc_id ON subnet
WHEN NEW.vpc_id <> OLD.vpc_id
BEGIN
    SELECT RAISE(ABORT, 'workload project lacks VPC access')
    WHERE EXISTS (SELECT 1 FROM v_invalid_nic_access WHERE subnet_id = NEW.id);
    SELECT RAISE(ABORT, 'security group belongs to another VPC')
    WHERE EXISTS (SELECT 1 FROM v_invalid_nic_group WHERE subnet_id = NEW.id);
END;

CREATE TRIGGER workload_vpc_access AFTER UPDATE OF project_id ON workload
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_access WHERE workload_id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'workload project lacks VPC access'); END;

CREATE TRIGGER vpc_owner_access AFTER UPDATE OF project_id ON vpc
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_access WHERE vpc_id = NEW.id)
  OR EXISTS (SELECT 1 FROM vpc_share WHERE vpc_id = NEW.id AND project_id = NEW.project_id)
BEGIN SELECT RAISE(ABORT, 'invalid VPC ownership or sharing'); END;

CREATE TRIGGER vpc_share_in_use AFTER DELETE ON vpc_share
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_access WHERE vpc_id = OLD.vpc_id AND project_id = OLD.project_id)
BEGIN SELECT RAISE(ABORT, 'VPC share in use'); END;

CREATE TRIGGER vpc_share_access_upd AFTER UPDATE OF vpc_id, project_id ON vpc_share
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_access WHERE vpc_id = OLD.vpc_id AND project_id = OLD.project_id)
  OR EXISTS (SELECT 1 FROM vpc WHERE id = NEW.vpc_id AND project_id = NEW.project_id)
BEGIN SELECT RAISE(ABORT, 'invalid VPC share or share in use'); END;

CREATE TRIGGER nic_group_move AFTER UPDATE OF subnet_id ON nic
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_group WHERE nic_id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'security group belongs to another VPC'); END;

CREATE TRIGGER nic_sg_same_vpc_upd AFTER UPDATE OF nic_id, group_id ON nic_security_group
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_group WHERE nic_id = NEW.nic_id AND group_id = NEW.group_id)
BEGIN SELECT RAISE(ABORT, 'security group belongs to another VPC'); END;

CREATE TRIGGER security_group_move AFTER UPDATE OF vpc_id ON security_group
WHEN EXISTS (SELECT 1 FROM v_invalid_nic_group WHERE group_id = NEW.id)
  OR EXISTS (SELECT 1 FROM security_rule r JOIN security_group a ON a.id = r.group_id
             JOIN security_group b ON b.id = r.remote_group_id
             WHERE NEW.id IN (a.id, b.id) AND a.vpc_id <> b.vpc_id)
BEGIN SELECT RAISE(ABORT, 'security group belongs to another VPC'); END;

CREATE TRIGGER security_rule_remote_same_vpc_upd AFTER UPDATE OF group_id, remote_group_id ON security_rule
WHEN NEW.remote_group_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM security_group a JOIN security_group b ON b.id = NEW.remote_group_id
    WHERE a.id = NEW.group_id AND a.vpc_id <> b.vpc_id)
BEGIN SELECT RAISE(ABORT, 'remote group belongs to another VPC'); END;

-- A public IP attaches to a vNIC of its own project whose workload runs on a node
-- listed for the IP's pool (D-109).
CREATE TRIGGER public_ip_attach_check_ins BEFORE INSERT ON public_ip
WHEN NEW.nic_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'public IP must go to a NIC of its project on a node of its pool')
    WHERE NOT EXISTS (
        SELECT 1 FROM nic n JOIN workload w ON w.id = n.workload_id
        JOIN ip_pool_node pn ON pn.pool_id = NEW.pool_id AND pn.node_id = w.home_node_id
        WHERE n.id = NEW.nic_id AND w.project_id = NEW.project_id);
END;
CREATE TRIGGER public_ip_attach_check_upd BEFORE UPDATE OF nic_id ON public_ip
WHEN NEW.nic_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'public IP must go to a NIC of its project on a node of its pool')
    WHERE NOT EXISTS (
        SELECT 1 FROM nic n JOIN workload w ON w.id = n.workload_id
        JOIN ip_pool_node pn ON pn.pool_id = NEW.pool_id AND pn.node_id = w.home_node_id
        WHERE n.id = NEW.nic_id AND w.project_id = NEW.project_id);
END;
-- ...and the workload can't move off the pool's nodes while it holds the address.
CREATE TRIGGER workload_move_keeps_pool BEFORE UPDATE OF home_node_id ON workload
WHEN NEW.home_node_id <> OLD.home_node_id AND EXISTS (
    SELECT 1 FROM nic n JOIN public_ip ip ON ip.nic_id = n.id
    WHERE n.workload_id = NEW.id
      AND NOT EXISTS (SELECT 1 FROM ip_pool_node pn WHERE pn.pool_id = ip.pool_id AND pn.node_id = NEW.home_node_id))
BEGIN SELECT RAISE(ABORT, 'the target node is not on the network of the workload''s public IP pool'); END;

-- A member that leaves while holding the virtual IP leaves it unheld.
CREATE TRIGGER vip_member_left AFTER DELETE ON virtual_ip_member
BEGIN
    UPDATE virtual_ip_status SET holder_nic_id = NULL
    WHERE vip_id = OLD.vip_id AND holder_nic_id = OLD.nic_id;
END;

-- Virtual IP members are vNICs in the virtual IP's subnet's VPC.
CREATE TRIGGER vip_member_same_vpc BEFORE INSERT ON virtual_ip_member
WHEN NOT EXISTS (
    SELECT 1 FROM virtual_ip v JOIN subnet vs ON vs.id = v.subnet_id
    JOIN nic n ON n.id = NEW.nic_id JOIN subnet ns ON ns.id = n.subnet_id
    WHERE v.id = NEW.vip_id AND ns.vpc_id = vs.vpc_id)
BEGIN SELECT RAISE(ABORT, 'virtual IP member must be in the same VPC'); END;

-- [MVP 3] An IAM account is a member only of the project it was made in (D-30).
CREATE TRIGGER iam_member_own_project BEFORE INSERT ON project_member
WHEN EXISTS (SELECT 1 FROM iam_account i WHERE i.account_id = NEW.account_id AND i.project_id <> NEW.project_id)
BEGIN SELECT RAISE(ABORT, 'an IAM account can only join its own project'); END;

-- [MVP 3] A token limited to a project needs the account to be a member there.
CREATE TRIGGER api_token_member_check BEFORE INSERT ON api_token
WHEN NEW.project_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM project_member m WHERE m.project_id = NEW.project_id AND m.account_id = NEW.account_id)
BEGIN SELECT RAISE(ABORT, 'token project must be one of the account''s projects'); END;

-- The audit log is append-only (H-44).
CREATE TRIGGER audit_event_no_update BEFORE UPDATE ON audit_event
BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER audit_event_no_delete BEFORE DELETE ON audit_event
BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;

-- ---------------------------------------------------------------------
-- 8. Derived values as views (computed, never stored)
-- ---------------------------------------------------------------------

-- Usage that counts against quotas: every workload and volume not deleted,
-- and every pseudo public IP held, from every pool (H-35, D-88, D-109).
CREATE VIEW v_project_usage AS
SELECT p.id AS project_id,
       (SELECT coalesce(sum(w.millivcpu), 0)    FROM workload w WHERE w.project_id = p.id AND w.deleted_at IS NULL) AS millivcpu,
       (SELECT coalesce(sum(w.ram_mib), 0) FROM workload w WHERE w.project_id = p.id AND w.deleted_at IS NULL) AS ram_mib,
       (SELECT coalesce(sum(v.size_gib), 0) FROM volume v WHERE v.project_id = p.id AND v.deleted_at IS NULL) AS disk_gib,
       (SELECT count(*) FROM public_ip ip WHERE ip.project_id = p.id) AS public_ip
FROM project p;

-- Effective cap: project cap, else cluster default, else NULL = unlimited (D-34, D-90).
CREATE VIEW v_effective_quota AS
SELECT p.id AS project_id, r.resource,
       coalesce(pq.cap, qd.cap) AS cap
FROM project p
CROSS JOIN (SELECT 'millivcpu' AS resource UNION ALL SELECT 'ram_mib' UNION ALL SELECT 'disk_gib' UNION ALL SELECT 'public_ip') r
LEFT JOIN project_quota pq ON pq.project_id = p.id AND pq.resource = r.resource
LEFT JOIN quota_default qd ON qd.resource = r.resource;

-- Projects-per-account limit and the "over limit" mark (D-66).
CREATE VIEW v_account_project_limit AS
SELECT a.id AS account_id,
       coalesce(a.max_projects, s.default_max_projects) AS max_projects,
       (SELECT count(*) FROM project p WHERE p.created_by = a.id) AS created_projects,
       CASE WHEN coalesce(a.max_projects, s.default_max_projects) IS NOT NULL
             AND (SELECT count(*) FROM project p WHERE p.created_by = a.id) > coalesce(a.max_projects, s.default_max_projects)
            THEN 1 ELSE 0 END AS over_limit
FROM account a CROSS JOIN cluster_settings s
WHERE a.kind <> 'iam';

-- Logical commitments include detached volumes. Physical use independently
-- blocks new allocations. Round down to whole GiB only after applying the ratio.
CREATE VIEW v_pool_commitment AS
WITH limits AS (
    SELECT p.id AS pool_id, p.node_id,
           coalesce(p.disk_overcommit, s.disk_overcommit) AS effective_disk_overcommit,
           coalesce(p.block_pct, s.pool_block_pct) AS effective_block_pct,
           p.size_bytes, p.used_bytes,
           (SELECT coalesce(sum(v.size_gib), 0) FROM volume v
            WHERE v.pool_id = p.id AND v.deleted_at IS NULL) AS disk_gib_promised
    FROM storage_pool p JOIN node n ON n.id = p.node_id
    JOIN cluster_settings s ON s.id = 1
    WHERE n.removed_at IS NULL
), capacity AS (
    SELECT *, CAST(size_bytes * effective_disk_overcommit / 1073741824 AS INTEGER) AS disk_limit_gib,
           used_bytes * 100 >= size_bytes * effective_block_pct AS blocked
    FROM limits
)
SELECT *, CASE WHEN blocked THEN 0 ELSE max(0, disk_limit_gib - disk_gib_promised) END AS free_disk_gib
FROM capacity;

-- Disk totals are for reporting only. A single disk must fit one eligible pool.
CREATE VIEW v_node_commitment AS
SELECT n.id AS node_id,
       coalesce(n.cpu_overcommit, s.cpu_overcommit) AS effective_cpu_overcommit,
       CAST(max(0, n.cpu_threads * 1000 - s.host_reserve_millivcpu)
            * coalesce(n.cpu_overcommit, s.cpu_overcommit) AS INTEGER) AS millivcpu_limit,
       (SELECT coalesce(sum(w.millivcpu), 0) FROM workload w WHERE w.home_node_id = n.id AND w.deleted_at IS NULL) AS millivcpu_promised,
       (SELECT coalesce(sum(w.ram_mib), 0) FROM workload w WHERE w.home_node_id = n.id AND w.deleted_at IS NULL) AS ram_mib_promised,
       (SELECT coalesce(sum(p.disk_gib_promised), 0) FROM v_pool_commitment p WHERE p.node_id = n.id) AS disk_gib_promised,
       (SELECT coalesce(sum(p.disk_limit_gib), 0) FROM v_pool_commitment p WHERE p.node_id = n.id) AS disk_limit_gib,
       (SELECT coalesce(max(p.free_disk_gib), 0) FROM v_pool_commitment p WHERE p.node_id = n.id) AS free_disk_gib,
       (SELECT count(*) FROM workload w JOIN workload_status st ON st.workload_id = w.id
         WHERE w.home_node_id = n.id AND st.state = 'running') AS running_workloads
FROM node n JOIN cluster_settings s ON s.id = 1 WHERE n.removed_at IS NULL;

-- Evaluate the resulting commitment on admission. Lowering a limit never
-- evicts a workload or prevents a release, a shrink or a metadata-only edit.
CREATE TRIGGER volume_capacity_insert AFTER INSERT ON volume
WHEN NEW.deleted_at IS NULL
BEGIN
    SELECT RAISE(ABORT, 'storage pool capacity exceeded') WHERE NOT EXISTS (
        SELECT 1 FROM v_pool_commitment
        WHERE pool_id = NEW.pool_id AND NOT blocked AND disk_gib_promised <= disk_limit_gib);
END;

CREATE TRIGGER volume_capacity_update AFTER UPDATE OF pool_id, size_gib, deleted_at ON volume
WHEN NEW.deleted_at IS NULL
 AND (OLD.deleted_at IS NOT NULL OR NEW.pool_id <> OLD.pool_id OR NEW.size_gib > OLD.size_gib)
BEGIN
    SELECT RAISE(ABORT, 'storage pool capacity exceeded') WHERE NOT EXISTS (
        SELECT 1 FROM v_pool_commitment
        WHERE pool_id = NEW.pool_id AND NOT blocked AND disk_gib_promised <= disk_limit_gib);
END;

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

CREATE VIEW v_device_state AS
SELECT d.id AS device_id,
       CASE WHEN d.attached_workload_id IS NOT NULL THEN 'attached'
            WHEN d.project_id IS NOT NULL THEN 'assigned'
            WHEN d.assignable = 1 THEN 'assignable'
            ELSE 'found' END AS state
FROM device d;

CREATE VIEW v_volume_attachment AS
SELECT v.id AS volume_id,
       CASE WHEN v.attached_workload_id IS NULL THEN 'detached' ELSE 'in_use' END AS attachment
FROM volume v WHERE v.deleted_at IS NULL;

-- ---------------------------------------------------------------------
-- 9. Seed rows: defaults from the design doc
-- ---------------------------------------------------------------------

INSERT INTO cluster_settings (id, updated_at) VALUES (1, 0);
INSERT INTO store_applied (id, raft_index, raft_term) VALUES (1, 0, 0);

INSERT INTO size (id, series, name, millivcpu, ram_mib) VALUES
    ('00000000-0000-7000-8000-000000000001', 'n1', 'small',  1000, 1024),
    ('00000000-0000-7000-8000-000000000002', 'n1', 'medium', 2000, 4096),
    ('00000000-0000-7000-8000-000000000003', 'n1', 'large',  4000, 8192);

INSERT INTO rule_preset (id, name, description) VALUES
    ('00000000-0000-7000-8000-000000000101', 'web', 'Inbound TCP 80 and 443 from anywhere'),
    ('00000000-0000-7000-8000-000000000102', 'ssh', 'Inbound TCP 22 from anywhere');
INSERT INTO rule_preset_rule (id, preset_id, direction, protocol, port_from, port_to, remote_cidr) VALUES
    ('00000000-0000-7000-8000-000000000111', '00000000-0000-7000-8000-000000000101', 'ingress', 'tcp', 80, 80, '0.0.0.0/0'),
    ('00000000-0000-7000-8000-000000000112', '00000000-0000-7000-8000-000000000101', 'ingress', 'tcp', 443, 443, '0.0.0.0/0'),
    ('00000000-0000-7000-8000-000000000113', '00000000-0000-7000-8000-000000000102', 'ingress', 'tcp', 22, 22, '0.0.0.0/0');

INSERT INTO notification_provider (id, enabled, added_at) VALUES ('bell', 1, 0);

-- Built-in alert policies, cluster-wide, all on.
INSERT INTO alert_policy (id, project_id, name, built_in, created_at, updated_at) VALUES
    ('00000000-0000-7000-8000-000000000401', NULL, 'Node down',               'node_down',        0, 0),
    ('00000000-0000-7000-8000-000000000402', NULL, 'Thin pool warning',       'pool_warn',        0, 0),
    ('00000000-0000-7000-8000-000000000403', NULL, 'Thin pool full',          'pool_block',       0, 0),
    ('00000000-0000-7000-8000-000000000404', NULL, 'Workload crashed',        'workload_crashed', 0, 0),
    ('00000000-0000-7000-8000-000000000405', NULL, 'Range reserved',          'range_reserved',   0, 0),
    ('00000000-0000-7000-8000-000000000406', NULL, 'Backup failed',           'backup_failed',    0, 0),
    ('00000000-0000-7000-8000-000000000407', NULL, 'Quota near its cap',      'quota_near_cap',   0, 0);

-- Default recipes (Tae, 19 Dec). Each file is filled in with the versions
-- it can install when the recipe is written (D-91), newest stable first.
INSERT INTO recipe (id, name, title, file, suggest_pci_vendor, updated_at) VALUES
    ('00000000-0000-7000-8000-000000000301', 'docker', 'Docker',           'name: docker', NULL, 0),
    ('00000000-0000-7000-8000-000000000302', 'python', 'Python',           'name: python', NULL, 0),
    ('00000000-0000-7000-8000-000000000303', 'nodejs', 'Node.js (via nvm)', 'name: nodejs', NULL, 0),
    ('00000000-0000-7000-8000-000000000304', 'rust',   'Rust',             'name: rust',   NULL, 0),
    ('00000000-0000-7000-8000-000000000305', 'go',     'Go',               'name: go',     NULL, 0),
    ('00000000-0000-7000-8000-000000000306', 'cuda',   'CUDA',             'name: cuda',   '10de', 0);

INSERT INTO reserved_range (id, cidr, label, created_at) VALUES
    ('00000000-0000-7000-8000-000000000201', '100.64.0.0/10', 'Tailscale (RFC 6598)', 0);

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
