"""Exercise the nephos SQLite stores in memory."""
import sqlite3
import sys
from contextlib import closing
from tempfile import TemporaryDirectory
from pathlib import Path

HERE = Path(__file__).parent
schema = (HERE / "schema.sql").read_text()
db = sqlite3.connect(":memory:", isolation_level=None)
db.execute("PRAGMA foreign_keys = ON")
db.executescript(schema)

def check_restore(source):
    """Restore a populated snapshot after closing the backup file."""
    with TemporaryDirectory() as directory:
        backup = Path(directory) / "snapshot.db"
        with closing(sqlite3.connect(backup)) as disk:
            source.backup(disk)
        with closing(sqlite3.connect(backup)) as disk, closing(sqlite3.connect(":memory:")) as restored:
            disk.backup(restored)
            restored.execute("PRAGMA foreign_keys = ON")
            assert restored.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
            assert restored.execute("PRAGMA foreign_key_check").fetchall() == []
            assert list(restored.iterdump()) == list(source.iterdump())


def U(n):  # deterministic UUID-shaped ids for the sample rows
    return f"00000000-0000-7000-9000-{n:012d}"

T = 1_797_638_400_000  # 19 Dec 2026, ms
ok = bad = 0

def good(sql, *args):
    global ok
    db.execute(sql, args)
    ok += 1

def refused(label, sql, *args):
    global bad
    try:
        db.execute(sql, args)
    except sqlite3.DatabaseError:
        bad += 1
        return
    raise SystemExit(f"NOT REFUSED: {label}")

# accounts and projects
good("INSERT INTO account (id, kind, username, display_name, email, is_admin, max_projects, time_zone, created_at) VALUES (?,?,?,?,?,?,?,?,?)", U(1), "local", "tae", "Tae", None, 1, None, "Asia/Bangkok", T)
good("INSERT INTO local_credential (account_id, password_hash, changed_at) VALUES (?,?,?)", U(1), "$argon2id$v=19$m=19456,t=2,p=1$abc$def", T)
good("INSERT INTO account (id, kind, username, display_name, email, is_admin, max_projects, time_zone, created_at) VALUES (?,?,?,?,?,?,?,?,?)", U(2), "sso", "gun", "Gun", None, 0, None, None, T)
good("INSERT INTO sso_identity (account_id, issuer, subject, linked_at) VALUES (?,?,?,?)", U(2), "https://idm.example", "sub-2", T)
refused("bad time zone", "INSERT INTO account (id, kind, username, display_name, email, is_admin, max_projects, time_zone, created_at) VALUES (?,?,?,?,?,?,?,?,?)", U(3), "local", "x", "X", None, 0, None, "GMT+7", T)
good("INSERT INTO local_credential (account_id, kind, password_hash, changed_at) VALUES (?,?,?,?)", U(2), "sso", "$argon2id$x", T)
refused("identity already linked", "INSERT INTO sso_identity (account_id, kind, issuer, subject, linked_at) VALUES (?,?,?,?,?)", U(1), "local", "https://idm.example", "sub-2", T)
good("INSERT INTO sso_identity (account_id, kind, issuer, subject, linked_at) VALUES (?,?,?,?,?)", U(1), "local", "https://idm.example", "sub-1", T)
assert set(db.execute("SELECT username FROM v_password_login")) == {("tae",), ("gun",)}
good("INSERT INTO sealed_secret VALUES ('oidc/test',x'01',zeroblob(12),1,NULL,?)", T)
good("INSERT INTO sso_provider (id,enabled,issuer,client_id,client_secret,updated_at) VALUES (1,1,'https://idm.example','test','oidc/test',?)", T)
assert dict(db.execute("SELECT subject, account_id FROM v_sso_login")) == {"sub-1": U(1), "sub-2": U(2)}
good("UPDATE account SET disabled_at=? WHERE id=?", T, U(1))
for view in ("v_sso_login", "v_password_login"):
    assert list(db.execute(f"SELECT account_id FROM {view}")) == [(U(2),)]
good("UPDATE account SET disabled_at=NULL WHERE id=?", U(1))
good("UPDATE sso_provider SET enabled=0")
assert not list(db.execute("SELECT * FROM v_sso_login"))
good("DELETE FROM sso_provider")
good("DELETE FROM sealed_secret WHERE name='oidc/test'")
good("UPDATE sso_identity SET sso_only=1 WHERE account_id=?", U(2))
assert list(db.execute("SELECT username FROM v_password_login")) == [("tae",)]
refused("reset under SSO policy", "UPDATE local_credential SET password_hash='$argon2id$new' WHERE account_id=?", U(2))
refused("required SSO", "DELETE FROM sso_identity WHERE account_id=?", U(2))
good("DELETE FROM sso_identity WHERE account_id=?", U(1))
refused("last password", "DELETE FROM local_credential WHERE account_id=?", U(1))
good("DELETE FROM local_credential WHERE account_id=?", U(2))
refused("setup under SSO policy", "INSERT INTO local_credential VALUES (?, 'sso', '$argon2id$x', ?)", U(2), T)
good("UPDATE sso_identity SET sso_only=0 WHERE account_id=?", U(2))
refused("last identity", "DELETE FROM sso_identity WHERE account_id=?", U(2))
refused("plain password", "UPDATE local_credential SET password_hash='hunter2' WHERE account_id=?", U(1))
good("INSERT INTO account(id,kind,username,display_name,max_projects,created_at) VALUES (?, 'iam', 'iam-user', 'IAM', NULL, ?)", U(3), T)
refused("IAM password", "INSERT INTO local_credential VALUES (?, 'local', '$argon2id$x', ?)", U(3), T)
refused("IAM identity", "INSERT INTO sso_identity VALUES (?, 'sso', 'https://idm.example', 'iam', 0, ?)", U(3), T)
good("DELETE FROM account WHERE id=?", U(3))
good("INSERT INTO project VALUES (?,?,?,?,?)", U(10), "ml", None, U(1), T)
good("INSERT INTO project VALUES (?,?,?,?,?)", U(11), "web", None, U(1), T)
good("INSERT INTO project_member VALUES (?,?,?,?,?)", U(10), U(1), "owner", None, T)
good("INSERT INTO project_member VALUES (?,?,?,?,?)", U(10), U(2), "member", U(1), T)
refused("unknown role", "INSERT INTO project_member VALUES (?,?,?,?,?)", U(11), U(2), "admin", None, T)
good("INSERT INTO project_quota VALUES (?,?,?)", U(10), "millivcpu", 32000)
good("INSERT INTO quota_default VALUES (?,?)", "public_ip", 5)
refused("negative cap", "INSERT INTO project_quota VALUES (?,?,?)", U(10), "ram_mib", -1)

# cluster
for i, name in ((20, "forge-1"), (21, "forge-2"), (22, "atlas")):
    good("INSERT INTO node (id, name, cpu_threads, ram_mib, disk_device, joined_at, removed_at) VALUES (?,?,?,?,?,?,?)", U(i), name, 8, 32768, "/dev/nvme1n1", T, None)
    good("INSERT INTO storage_pool (id, node_id, name, size_bytes, used_bytes, reported_at, warn_pct, block_pct) VALUES (?,?,?,?,?,?,?,?)", U(i + 10), U(i), "vmpool", 1 << 40, 0, T, None, None)
refused("warn above block", "INSERT INTO storage_pool (id, node_id, name, size_bytes, used_bytes, reported_at, warn_pct, block_pct) VALUES (?,?,?,?,?,?,?,?)", U(39), U(20), "p2", 1, 0, T, 95, 90)
assert db.execute("SELECT count(*) FROM image").fetchone() == (0,)
release = "INSERT INTO catalog_release (id,family,version,architecture,source_url,sha256,size_bytes,cloud_init,refreshed_at) VALUES (?,?,?,?,?,?,?,?,?)"
good(release, U(300), "debian", "13", "amd64", "https://example.test/base", "a"*64, 1<<31, 1, T)
refused("unsupported built-in family", release, U(301), "talos", "1", "amd64", "https://example.test/base", "a"*64, 1, 0, T)
good("INSERT INTO image (id, name, family, version, description, location, node_id, path, size_bytes, uploaded_by, uploaded_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)", U(40), "debian-13", "debian", "13", None, "nas", None, "/nas/images/debian-13.raw", 1 << 31, U(1), T)
refused("enable before ready", "UPDATE image SET enabled=1 WHERE id=?", U(40))
refused("ready without digest", "UPDATE image SET state='ready' WHERE id=?", U(40))
good("UPDATE image SET release_id=?, sha256=?, state='ready', enabled=1 WHERE id=?", U(300), "a"*64, U(40))
good("UPDATE image SET enabled=0 WHERE id=?", U(40))
assert db.execute("SELECT state FROM image WHERE id=?", (U(40),)).fetchone() == ("ready",)
refused("node image without node", "INSERT INTO image (id, name, family, version, description, location, node_id, path, size_bytes, uploaded_by, uploaded_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)", U(41), "x", "debian", "12", None, "node", None, "/x", 1, U(1), T)

# network
good("INSERT INTO vpc VALUES (?,?,?,?,?,?,?,?)", U(50), U(10), "lab", "10.20.0.0/16", 1001, 1, U(1), T)
refused("second default VPC", "INSERT INTO vpc VALUES (?,?,?,?,?,?,?,?)", U(51), U(10), "lab2", "10.21.0.0/16", 1002, 1, U(1), T)
refused("VNI over 24 bits", "INSERT INTO vpc VALUES (?,?,?,?,?,?,?,?)", U(52), U(10), "lab3", "10.22.0.0/16", 1 << 24, 0, U(1), T)
good("INSERT INTO subnet VALUES (?,?,?,?,?,?)", U(53), U(50), "main", "10.20.1.0/24", "10.20.1.1", T)
refused("share into owner", "INSERT INTO vpc_share VALUES (?,?,?,?)", U(50), U(10), U(1), T)
good("INSERT INTO security_group VALUES (?,?,?,?,?,?)", U(54), U(50), "default", None, 1, T)
good("INSERT INTO security_rule VALUES (?,?,?,?,?,?,?,?,?)", U(55), U(54), "ingress", "any", None, None, None, U(54), "members")
good("INSERT INTO security_rule VALUES (?,?,?,?,?,?,?,?,?)", U(56), U(54), "egress", "any", None, None, "0.0.0.0/0", None, None)
refused("rule with two remotes", "INSERT INTO security_rule VALUES (?,?,?,?,?,?,?,?,?)", U(57), U(54), "ingress", "tcp", 22, 22, "0.0.0.0/0", U(54), None)
refused("ports on icmp", "INSERT INTO security_rule VALUES (?,?,?,?,?,?,?,?,?)", U(58), U(54), "ingress", "icmp", 1, 1, "0.0.0.0/0", None, None)
good("INSERT INTO ip_pool VALUES (?,?,?,?,?,?,?)", U(60), "home-lan", "192.168.1.0/24", "192.168.1.200", "192.168.1.250", 1, T)
good("INSERT INTO ip_pool VALUES (?,?,?,?,?,?,?)", U(61), "lab-vlan", "10.50.0.0/16", "10.50.1.0", "10.50.1.49", 0, T)
refused("second default pool", "INSERT INTO ip_pool VALUES (?,?,?,?,?,?,?)", U(62), "x", "10.60.0.0/16", "10.60.0.1", "10.60.0.9", 1, T)
good("INSERT INTO ip_pool_node VALUES (?,?,?)", U(60), U(20), "enp2s0")
good("INSERT INTO ip_pool_node VALUES (?,?,?)", U(60), U(21), "enp2s0")
good("INSERT INTO ip_pool_node VALUES (?,?,?)", U(61), U(21), "enp2s0")

refused("blank interface", "INSERT INTO ip_pool_node VALUES (?,?,?)", U(61), U(20), " ")
# an Orb on forge-1 with its root volume, vNIC and public IP
good("""INSERT INTO workload (id, project_id, name, hostname, size_id, millivcpu, ram_mib, max_millivcpu, max_ram_mib, home_node_id,
        created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
     U(70), U(10), "web-1", "web-1", "00000000-0000-7000-8000-000000000002", 2000, 4096, 4000, 8192, U(20), U(1), T, T)
good("INSERT INTO workload_status VALUES (?,?,?,?,?)", U(70), "running", 1, None, T)
refused("bad name", """INSERT INTO workload (id, project_id, name, hostname, millivcpu, ram_mib, max_millivcpu, max_ram_mib, home_node_id,
        created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)""", U(71), U(10), "Web_1", "web-1", 1000, 1024, 2000, 2048, U(20), T, T)
refused("headroom below size", """INSERT INTO workload (id, project_id, name, hostname, millivcpu, ram_mib, max_millivcpu, max_ram_mib, home_node_id,
        created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)""", U(72), U(10), "w2", "w2", 4000, 1024, 2000, 2048, U(20), T, T)
good("""INSERT INTO volume (id, project_id, name, kind, size_gib, pool_id, image_id, attached_workload_id, created_at)
        VALUES (?,?,?,?,?,?,?,?,?)""", U(73), U(10), "web-1-root", "root", 20, U(30), U(40), U(70), T)
refused("root volume without image", """INSERT INTO volume (id, project_id, name, kind, size_gib, pool_id, created_at)
        VALUES (?,?,?,?,?,?,?)""", U(74), U(10), "r2", "root", 20, U(30), T)
refused("attach across nodes", """INSERT INTO volume (id, project_id, name, kind, size_gib, pool_id, attached_workload_id, created_at)
        VALUES (?,?,?,?,?,?,?,?)""", U(75), U(10), "d-far", "data", 10, U(31), U(70), T)
refused("second boot disk", """INSERT INTO volume (id, project_id, name, kind, size_gib, pool_id, image_id, attached_workload_id, created_at)
        VALUES (?,?,?,?,?,?,?,?,?)""", U(76), U(10), "root2", "root", 20, U(30), U(40), U(70), T)
refused("shrink a disk", "UPDATE volume SET size_gib = 10 WHERE id = ?", U(73))
good("UPDATE volume SET size_gib = 40 WHERE id = ?", U(73))
good("INSERT INTO nic VALUES (?,?,?,?,?)", U(77), U(70), U(53), "10.20.1.10", "52:54:00:00:00:01")
good("INSERT INTO nic_security_group VALUES (?,?)", U(77), U(54))
refused("IP from a pool not on forge-1", "INSERT INTO public_ip VALUES (?,?,?,?,?,?)", U(78), U(61), "10.50.1.1", U(10), U(77), T)
good("INSERT INTO public_ip VALUES (?,?,?,?,?,?)", U(79), U(60), "192.168.1.200", U(10), U(77), T)
refused("move off the pool's nodes", "UPDATE workload SET home_node_id = ? WHERE id = ?", U(22), U(70))

# a second workload with the same name in the same VPC (other project, shared VPC)
good("INSERT INTO vpc_share VALUES (?,?,?,?)", U(50), U(11), U(1), T)
good("""INSERT INTO workload (id, project_id, name, hostname, millivcpu, ram_mib, max_millivcpu, max_ram_mib, home_node_id,
        created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)""", U(81), U(11), "web-1", "web-1", 1000, 1024, 2000, 2048, U(20), T, T)
good("UPDATE workload SET name='prod' WHERE id=?", U(70))
assert db.execute("SELECT hostname FROM workload WHERE id=?", (U(70),)).fetchone() == ("web-1",)
refused("same DNS name in one VPC", "INSERT INTO nic VALUES (?,?,?,?,?)", U(82), U(81), U(53), "10.20.1.11", "52:54:00:00:00:02")
# Two projects may reuse a hostname in isolated VPCs. Moving either the
# vNIC or its subnet into the shared VPC must preserve DNS uniqueness.
good("INSERT INTO vpc VALUES (?,?,?,?,?,?,?,?)", U(51), U(11), "second", "10.20.0.0/16", 1002, 0, U(1), T)
good("INSERT INTO subnet VALUES (?,?,?,?,?,?)", U(52), U(51), "isolated", "10.20.2.0/24", "10.20.2.1", T)
good("INSERT INTO nic VALUES (?,?,?,?,?)", U(82), U(81), U(52), "10.20.2.11", "52:54:00:00:00:02")
refused("duplicate hostname after vNIC move",
        "UPDATE nic SET subnet_id=?,private_ip='10.20.1.11' WHERE id=?", U(53), U(82))
refused("duplicate hostname after subnet move", "UPDATE subnet SET vpc_id=? WHERE id=?", U(50), U(52))
assert db.execute("SELECT subnet_id,private_ip FROM nic WHERE id=?", (U(82),)).fetchone() == (U(52), "10.20.2.11")
good("UPDATE workload SET hostname='other' WHERE id=?", U(81))
refused("move into unshared VPC", "UPDATE subnet SET vpc_id=? WHERE id=?", U(51), U(53))
good("INSERT INTO security_group VALUES (?,?,?,?,?,?)", U(83), U(51), "isolated", None, 0, T)
good("INSERT INTO nic_security_group VALUES (?,?)", U(82), U(83))
refused("vNIC keeps foreign group", "UPDATE nic SET subnet_id=? WHERE id=?", U(53), U(82))
refused("subnet keeps foreign group", "UPDATE subnet SET vpc_id=? WHERE id=?", U(50), U(52))
refused("foreign group update", "UPDATE nic_security_group SET group_id=? WHERE nic_id=?", U(54), U(82))
refused("move attached group", "UPDATE security_group SET vpc_id=? WHERE id=?", U(50), U(83))
refused("foreign remote group", "UPDATE security_rule SET remote_group_id=? WHERE id=?", U(83), U(55))
good("DELETE FROM nic_security_group WHERE nic_id=?", U(82))
good("UPDATE nic SET subnet_id=?,private_ip='10.20.1.11' WHERE id=?", U(53), U(82))
refused("unshare while attached", "DELETE FROM vpc_share WHERE vpc_id=?", U(50))
refused("hostname already in VPC", "UPDATE workload SET hostname='web-1' WHERE id=?", U(81))
good("DELETE FROM nic WHERE id=?", U(82))
good("DELETE FROM subnet WHERE id=?", U(52))
good("DELETE FROM vpc WHERE id=?", U(51))
good("DELETE FROM workload WHERE id = ?", U(81))
good("DELETE FROM vpc_share WHERE project_id = ?", U(11))

# virtual IP holder must be a member; holder cleared when the member leaves
good("INSERT INTO virtual_ip VALUES (?,?,?,?,?)", U(80), U(53), "vip", "10.20.1.100", T)
good("INSERT INTO virtual_ip_member VALUES (?,?)", U(80), U(77))
good("INSERT INTO virtual_ip_status VALUES (?,?,?)", U(80), U(77), T)
good("DELETE FROM virtual_ip_member WHERE vip_id = ?", U(80))
assert db.execute("SELECT holder_nic_id FROM virtual_ip_status WHERE vip_id = ?", (U(80),)).fetchone()[0] is None
refused("holder not a member", "UPDATE virtual_ip_status SET holder_nic_id = ? WHERE vip_id = ?", U(77), U(80))

# devices
good("INSERT INTO device (id, node_id, pci_address, vendor_id, description) VALUES (?,?,?,?,?)", U(90), U(21), "0000:01:00.0", "10de", "NVIDIA GPU")
refused("assign before marked", "UPDATE device SET project_id = ? WHERE id = ?", U(10), U(90))
good("UPDATE device SET assignable = 1, project_id = ? WHERE id = ?", U(10), U(90))
refused("attach to a workload on another node", "UPDATE device SET attached_workload_id = ? WHERE id = ?", U(70), U(90))

# D-116. Stop preserves the reservation and node pin. Detach returns it to the project.
db.execute("SAVEPOINT device_stop")
good("INSERT INTO device (id,node_id,pci_address,vendor_id,description,assignable,project_id,attached_workload_id) VALUES (?,?,?,?,?,1,?,?)",
     U(91), U(20), "0000:02:00.0", "10de", "GPU", U(10), U(70))
good("UPDATE workload_status SET state='stopped' WHERE workload_id=?", U(70))
assert db.execute("SELECT state FROM v_device_state WHERE device_id=?", (U(91),)).fetchone() == ("attached",)
refused("move stopped Orb while pinned", "UPDATE workload SET home_node_id=? WHERE id=?", U(21), U(70))
refused("unassign reserved device", "UPDATE device SET project_id=NULL WHERE id=?", U(91))
good("UPDATE device SET attached_workload_id=NULL WHERE id=?", U(91))
assert db.execute("SELECT state FROM v_device_state WHERE device_id=?", (U(91),)).fetchone() == ("assigned",)
db.execute("ROLLBACK TO device_stop")
db.execute("RELEASE device_stop")

# recipes: CUDA is the one suggested for an NVIDIA device
assert db.execute("SELECT name FROM recipe r JOIN device d ON d.vendor_id = r.suggest_pci_vendor WHERE d.id = ?", (U(90),)).fetchall() == [("cuda",)]
assert db.execute("SELECT count(*) FROM recipe").fetchone()[0] == 6
assert db.execute("SELECT recipe_versions_offered FROM cluster_settings").fetchone()[0] == 3
good("UPDATE cluster_settings SET recipe_versions_offered = 5")
refused("recipe_versions_offered 0", "UPDATE cluster_settings SET recipe_versions_offered = 0")

# backups, jobs, outbox, audit
refused("interval without unit", "INSERT INTO backup_schedule VALUES (?,?,?,?,?,?,?,?)", U(70), "interval", 7, 7, None, None, U(1), T)
good("INSERT INTO backup_schedule VALUES (?,?,?,?,?,?,?,?)", U(70), "interval", 1, 7, "week", None, U(1), T)
good("INSERT INTO job (id, kind, run_after, created_at) VALUES (?,?,?,?)", U(100), "create_workload", T, T)
row = db.execute("""UPDATE job SET state = 'running', claimed_by = 'w1', claimed_at = ?, attempts = attempts + 1
    WHERE id = (SELECT id FROM job WHERE state = 'queued' AND run_after <= ? ORDER BY run_after LIMIT 1)
    RETURNING id""", (T, T)).fetchone()
assert row[0] == U(100)
# Exercise both serialization orders of claim versus cancel, including a retried job.
db.execute("SAVEPOINT mvp1")
cancel = """UPDATE job SET state='cancelled', finished_at=?
            WHERE id=? AND state='queued' AND attempts=0 AND claimed_by IS NULL"""
assert db.execute(cancel, (T, U(100))).rowcount == 0
good("INSERT INTO job (id, kind, run_after, created_at) VALUES (?,?,?,?)", U(101), "create_workload", T, T)
assert db.execute(cancel, (T, U(101))).rowcount == 1
assert db.execute(cancel, (T, U(101))).rowcount == 0
assert db.execute("SELECT id FROM job WHERE state='queued' AND run_after<=?", (T,)).fetchone() is None
good("UPDATE job SET state='queued', claimed_by=NULL, claimed_at=NULL WHERE id=?", U(100))
assert db.execute(cancel, (T, U(100))).rowcount == 0

# A committed response is unique per account and key, even after a retry.
insert_replay = "INSERT INTO idempotency_key VALUES (?,?,?,?,?,?,?)"
args = (U(1), U(103), bytes(32), 202, b'{}', T, T + 86400000)
good(insert_replay, *args)
refused("duplicate replay entry", insert_replay, *args)
refused("same key changed payload", insert_replay, U(1), U(103), bytes([1])*32, *args[3:])
assert db.execute("SELECT request_sha256 FROM idempotency_key WHERE account_id=? AND key=?", args[:2]).fetchone() == (args[2],)

label_sql = "INSERT INTO workload_label VALUES (?,?,?)"
good(label_sql, U(70), "a" * 63, "")
refused("label key starts with digit", label_sql, U(70), "1tier", "web")
refused("label value has dot", label_sql, U(70), "tier", "web.app")
refused("long label key", label_sql, U(70), "a" * 64, "web")
db.execute("ROLLBACK TO mvp1")
db.execute("RELEASE mvp1")
AI = "INSERT INTO alert (id, kind, policy_id, severity, project_id, node_id, workload_id, message, raised_at) VALUES (?,?,?,?,?,?,?,?,?)"
good(AI, U(110), "node_down", "00000000-0000-7000-8000-000000000401", "critical", None, U(21), None, "forge-2 down", T)
# saved dashboards (O1, M2.15)
good("INSERT INTO dashboard VALUES (?,?,?,?,?,?,?)", U(118), U(10), "Overview", '[{"title":"CPU","query":{"metric":"orb.cpu.utilization","start":"2026-12-19T00:00:00Z","end":"2026-12-19T01:00:00Z"}}]', U(1), T, T)
refused("same dashboard name in a project", "INSERT INTO dashboard VALUES (?,?,?,?,?,?,?)", U(119), U(10), "Overview", "[]", U(1), T, T)
refused("dashboard charts not an array", "INSERT INTO dashboard VALUES (?,?,?,?,?,?,?)", U(119), U(10), "Bad", "{}", U(1), T, T)

# alert policies (MVP 1, Tae 19 Dec)
assert db.execute("SELECT count(*) FROM alert_policy WHERE built_in IS NOT NULL").fetchone()[0] == 7
AP = "INSERT INTO alert_policy (id, project_id, name, metric, aggregation, comparison, threshold, duration_s, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
good(AP, U(111), U(10), "High CPU", "cpu", "mean", "above", 80.0, 900, U(1), T, T)
good("INSERT INTO alert_policy_workload VALUES (?,?)", U(111), U(70))
good("INSERT INTO alert_policy_label VALUES (?,?,?)", U(111), "tier", "web")
good("UPDATE alert_policy SET enabled = 0 WHERE built_in = 'pool_warn'")
good(AI, U(112), "custom", U(111), "warning", U(10), None, U(70), "web-1: CPU above 80% for 15 min", T)
refused("same policy name in a project", AP, U(113), U(10), "High CPU", "memory", "max", "above", 90.0, 300, U(1), T, T)
refused("custom policy with no project", AP, U(113), None, "Orphan", "cpu", "mean", "above", 80.0, 900, U(1), T, T)
refused("custom policy with no condition", "INSERT INTO alert_policy (id, project_id, name, created_at, updated_at) VALUES (?,?,?,?,?)", U(113), U(10), "Empty", T, T)
refused("condition held under a minute", AP, U(113), U(10), "Too fast", "cpu", "mean", "above", 80.0, 30, U(1), T, T)
refused("built-in with a condition", "UPDATE alert_policy SET metric = 'cpu' WHERE built_in = 'node_down'")
refused("second copy of a built-in", "INSERT INTO alert_policy (id, project_id, name, built_in, created_at, updated_at) VALUES (?,?,?,?,?,?)", U(113), None, "Node down 2", "node_down", T, T)
refused("alert kind differs from its policy", AI, U(114), "node_down", U(111), "warning", U(10), None, U(70), "wrong", T)
good("DELETE FROM alert_policy WHERE id = ?", U(111))
assert db.execute("SELECT kind, policy_id FROM alert WHERE id = ?", (U(112),)).fetchone() == ("custom", None)
good("INSERT INTO notification (alert_id, title, body, created_at) VALUES (?,?,?,?)", U(110), "Node down", "forge-2", T)
good("INSERT INTO notification_delivery (notification_id, provider_id) VALUES (1, 'bell')")
good("INSERT INTO audit_event (at, actor_id, actor_name, project_id, action, resource_type, resource_id, resource_name) VALUES (?,?,?,?,?,?,?,?)",
     T, U(1), "tae", U(10), "create", "workload", U(70), "web-1")
refused("edit audit", "UPDATE audit_event SET action = 'delete'")
refused("delete audit", "DELETE FROM audit_event")
refused("delete a project that still has resources", "DELETE FROM project WHERE id = ?", U(10))

# MVP 3
good("INSERT INTO account (id, kind, username, display_name, email, is_admin, max_projects, time_zone, created_at) VALUES (?,?,?,?,?,?,?,?,?)", U(120), "iam", "ci-bot", "CI bot", None, 0, None, "UTC", T)
good("INSERT INTO iam_account (account_id, project_id) VALUES (?,?)", U(120), U(10))
refused("IAM account in another project", "INSERT INTO project_member VALUES (?,?,?,?,?)", U(11), U(120), "member", None, T)
refused("token for a non-member project", "INSERT INTO api_token (id, account_id, project_id, name, token_prefix, token_hash, created_at, expires_at, revoked_at) VALUES (?,?,?,?,?,?,?,?,?)", U(121), U(2), U(11), "t", "nph_abcd", "a" * 64, T, None, None)

# tunnels: Cloudflare per cluster, Tailscale per VPC (MVP 2, D-44)
good("INSERT INTO sealed_secret VALUES (?,?,?,?,?,?)", "tunnel/cloudflare/token", b"\x00" * 48, b"\x01" * 12, 1, None, T)
good("INSERT INTO sealed_secret VALUES (?,?,?,?,?,?)", "vpc/lab/tailscale_key", b"\x00" * 48, b"\x02" * 12, 1, None, T)
good("INSERT INTO tunnel_addon (id, cloudflare_enabled, cloudflare_tunnel_name, cloudflare_zone, cloudflare_token, updated_by, updated_at) VALUES (1, 1, 'nephos', 'example.com', 'tunnel/cloudflare/token', ?, 1)", U(1))
good("INSERT INTO tunnel_replica (addon, node_id) VALUES ('cloudflare', ?), ('cloudflare', ?)", U(20), U(21))
good("INSERT INTO tunnel_status (addon, state, reported_at) VALUES ('cloudflare', 'connected', 1)")
refused("tailscale in tunnel_replica", "INSERT INTO tunnel_replica (addon, node_id) VALUES ('tailscale', ?)", U(20))
refused("tailscale in tunnel_status", "INSERT INTO tunnel_status (addon, state, reported_at) VALUES ('tailscale', 'off', 1)")
good("INSERT INTO vpc_tailscale (vpc_id, enabled, tailnet, auth_key, machine_name, advertise, updated_by, updated_at) VALUES (?, 1, 'homelab', 'vpc/lab/tailscale_key', 'lab', 'every_subnet', ?, 1)", U(50), U(1))
good("INSERT INTO vpc_tailscale_replica (vpc_id, node_id) VALUES (?, ?), (?, ?)", U(50), U(20), U(50), U(21))
good("INSERT INTO vpc_tailscale_status (vpc_id, state, reported_at) VALUES (?, 'connected', 1)", U(50))
good("INSERT INTO vpc_tailscale_route (subnet_id, advertised, approved, reported_at) VALUES (?, 1, 1, 1)", U(53))
refused("enable vpc_tailscale without auth_key or machine_name", "INSERT INTO vpc_tailscale (vpc_id, enabled, updated_at) VALUES (?, 1, 1)", U(50))

# derived views
usage = db.execute("SELECT millivcpu, ram_mib, disk_gib, public_ip FROM v_project_usage WHERE project_id = ?", (U(10),)).fetchone()
assert usage == (2000, 4096, 40, 1), usage
caps = dict(db.execute("SELECT resource, cap FROM v_effective_quota WHERE project_id = ?", (U(10),)).fetchall())
assert caps == {"millivcpu": 32000, "ram_mib": None, "disk_gib": None, "public_ip": 5}, caps
# A reserve limits new placements without changing existing commitments.
limit_sql = "SELECT millivcpu_limit, millivcpu_promised FROM v_node_commitment WHERE node_id = ?"
assert db.execute(limit_sql, (U(20),)).fetchone() == (11250, 2000)
assert db.execute("""SELECT host_reserve_millivcpu, control_plane_cpu_weight, system_cpu_weight,
                     workload_cpu_weight FROM cluster_settings""").fetchone() == (500, 300, 200, 100)
for metric in ("load_1m", "load_5m", "load_15m"):
    good("INSERT INTO metric_series (node_id, metric) VALUES (?,?)", U(20), metric)
    refused("load is node-only", "INSERT INTO metric_series (workload_id, metric) VALUES (?,?)", U(70), metric)

db.execute("SAVEPOINT overrides")
refused("invalid CPU ratio", "UPDATE node SET cpu_overcommit = 0.9 WHERE id = ?", U(20))
good("UPDATE node SET cpu_overcommit = 1 WHERE id = ?", U(20))
good("UPDATE cluster_settings SET cpu_overcommit = 2")
assert db.execute(limit_sql, (U(20),)).fetchone() == (7500, 2000)
assert db.execute(limit_sql, (U(21),)).fetchone()[0] == 15000
refused("resize beyond node limit", "UPDATE workload SET millivcpu=8000, max_millivcpu=8000 WHERE id=?", U(70))
insert_cpu = """INSERT INTO workload (id, project_id, name, hostname, millivcpu, ram_mib, max_millivcpu,
                max_ram_mib, home_node_id, created_at, updated_at) VALUES (?,?, 'batch','batch',6000,512,6000,512,?,?,?)"""
refused("new workload exceeds node limit", insert_cpu, U(391), U(10), U(20), T, T)
good(insert_cpu, U(391), U(10), U(21), T, T)
refused("move exceeds node limit", "UPDATE workload SET home_node_id=? WHERE id=?", U(20), U(391))
good("DELETE FROM workload WHERE id=?", U(391))
good("UPDATE node SET cpu_overcommit = NULL WHERE id = ?", U(20))
assert db.execute(limit_sql, (U(20),)).fetchone()[0] == 15000
good("UPDATE cluster_settings SET host_reserve_millivcpu=8000")
good("UPDATE workload SET millivcpu=1000 WHERE id=?", U(70))
refused("no CPU left", "UPDATE workload SET millivcpu=2000 WHERE id=?", U(70))

# Two pools on one node have 1 and 3 GiB available. No 4 GiB disk fits.
pool_sql = """SELECT effective_disk_overcommit, disk_limit_gib, disk_gib_promised, free_disk_gib
              FROM v_pool_commitment WHERE pool_id=?"""
good("UPDATE storage_pool SET size_bytes=?, disk_overcommit=1 WHERE id=?", 41 << 30, U(30))
good("INSERT INTO storage_pool (id,node_id,name,size_bytes,reported_at) VALUES (?,?,?,?,?)",
     U(39), U(20), "other", 3 << 29, T)
refused("invalid disk ratio", "UPDATE storage_pool SET disk_overcommit=0.5 WHERE id=?", U(39))
assert db.execute(pool_sql, (U(30),)).fetchone() == (1, 41, 40, 1)
assert db.execute(pool_sql, (U(39),)).fetchone() == (2, 3, 0, 3)
assert db.execute("SELECT disk_limit_gib, free_disk_gib FROM v_node_commitment WHERE node_id=?",
                  (U(20),)).fetchone() == (44, 3)
insert_disk = """INSERT INTO volume (id,project_id,name,kind,size_gib,pool_id,created_at)
                 VALUES (?,?,'extra','data',?,?,?)"""
refused("no pooling across disks", insert_disk, U(390), U(10), 4, U(39), T)
refused("wrong pool for growth", "UPDATE volume SET size_gib=42 WHERE id=?", U(73))
good("UPDATE volume SET size_gib=41 WHERE id=?", U(73))
good(insert_disk, U(390), U(10), 3, U(39), T)
refused("move to full pool", "UPDATE volume SET pool_id=? WHERE id=?", U(30), U(390))
good("UPDATE cluster_settings SET disk_overcommit=1.5")
assert db.execute(pool_sql, (U(39),)).fetchone() == (1.5, 2, 3, 0)
assert db.execute(pool_sql, (U(30),)).fetchone() == (1, 41, 41, 0)
good("UPDATE volume SET deleted_at=? WHERE id=?", T, U(390))
refused("restore over limit", "UPDATE volume SET deleted_at=NULL WHERE id=?", U(390))
good("UPDATE storage_pool SET disk_overcommit=NULL WHERE id=?", U(30))
assert db.execute(pool_sql, (U(30),)).fetchone() == (1.5, 61, 41, 20)
good("UPDATE storage_pool SET block_pct=85, used_bytes=size_bytes*85/100+1 WHERE id=?", U(30))
assert db.execute(pool_sql, (U(30),)).fetchone()[-1] == 0
refused("physical block overrides free logical space", "UPDATE volume SET size_gib=42 WHERE id=?", U(73))
db.execute("ROLLBACK TO overrides")
db.execute("RELEASE overrides")
db.execute("SAVEPOINT cpu_policy")
for reserve, expected in [(0, 12000), (501, 11248), (8000, 0), (9000, 0)]:
    good("UPDATE cluster_settings SET host_reserve_millivcpu = ?", reserve)
    assert db.execute(limit_sql, (U(20),)).fetchone() == (expected, 2000)
refused("negative reserve", "UPDATE cluster_settings SET host_reserve_millivcpu = -1")
for column in ("control_plane_cpu_weight", "system_cpu_weight", "workload_cpu_weight"):
    for weight in (1, 10000):
        good(f"UPDATE cluster_settings SET {column} = ?", weight)
    for weight in (0, 10001, 1.5):
        refused("invalid CPU weight", f"UPDATE cluster_settings SET {column} = ?", weight)
db.execute("ROLLBACK TO cpu_policy")
db.execute("RELEASE cpu_policy")
assert sorted(db.execute("SELECT millivcpu FROM size")) == [(1000,), (2000,), (4000,)]
refused("fractional Orb", "UPDATE workload SET millivcpu = 1500 WHERE id = ?", U(70))
refused("fractional Orb maximum", "UPDATE workload SET max_millivcpu = 2500 WHERE id = ?", U(70))
for kind, cpu in (("spark", 250), ("cube", 1)):
    good("""INSERT INTO workload (id, project_id, kind, name, hostname, millivcpu, ram_mib, max_millivcpu,
            max_ram_mib, home_node_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
         U(200 + cpu), U(10), kind, kind, kind, cpu, 128, cpu * 2, 256, U(20), T, T)
refused("sub-millicore", "UPDATE workload SET millivcpu = 0.5 WHERE kind = 'cube'")
refused("zero CPU", "UPDATE workload SET millivcpu = 0 WHERE kind = 'spark'")
assert db.execute("SELECT millivcpu FROM v_project_usage WHERE project_id = ?", (U(10),)).fetchone() == (2251,)
assert db.execute("SELECT millivcpu_promised FROM v_node_commitment WHERE node_id = ?", (U(20),)).fetchone() == (2251,)
good("DELETE FROM workload WHERE kind IN ('spark', 'cube')")
db.execute("UPDATE cluster_settings SET default_max_projects = 1")
assert db.execute("SELECT over_limit FROM v_account_project_limit WHERE account_id = ?", (U(1),)).fetchone()[0] == 1
assert db.execute("SELECT state FROM v_device_state WHERE device_id = ?", (U(90),)).fetchone()[0] == "assigned"
assert db.execute("SELECT running_workloads FROM v_node_commitment WHERE node_id = ?", (U(20),)).fetchone()[0] == 1

# deleting the workload cleans up its children
good("DELETE FROM workload WHERE id = ?", U(70))
assert db.execute("SELECT attached_workload_id FROM volume WHERE id = ?", (U(73),)).fetchone()[0] is None
assert db.execute("SELECT nic_id FROM public_ip WHERE id = ?", (U(79),)).fetchone()[0] is None

check_restore(db)
assert db.execute("PRAGMA foreign_key_check").fetchall() == []
assert db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
nephos_tables = db.execute("SELECT count(*) FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").fetchone()[0]

print(f"{ok} good statements accepted, {bad} bad statements refused, foreign_key_check, integrity_check and restore clean")
