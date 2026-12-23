#!/usr/bin/env python3
"""Completeness pass: every decision in the design doc's register, and where it
lives in the data model. Writes coverage.tex for the design PDF and fails if a
decision in force is missing here or a column named here doesn't exist.

Run: python3 -I coverage.py <design.tex> <database_dir> <out.tex>
"""
import re
import sqlite3
import sys
from pathlib import Path

DOC, DBDIR, OUT = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])

# kind: D = data (tables/columns named), B = behaviour only (code, config or
# process; nothing to store), R = replaced in the doc. Homes name store.table
# or table.column; N = nephos.db, R = raft.db, L = node.db.
C = {
    "D-01": ("B", "product split; Strata's stores are raft.db and node.db"),
    "D-02": ("B", "product line; no data"),
    "D-03": ("B", "build choice; the schemas are Nephos's own API data"),
    "D-04": ("B", "base OS"),
    "D-05": ("D", "R: cluster.voter_target, member (works from one member)"),
    "D-68": ("B", "scale target; ids and indexes have no 20-node limit"),
    "D-53": ("D", "N: workload.kind spark, cube; cube_spec (MVP 2)"),
    "D-62": ("D", "N: account.kind iam, iam_account (MVP 3)"),
    "D-64": ("B", "CLI uses api_token; stratactl uses node.db (H-40)"),
    "D-106": ("D", "N: api_token (MVP 3)"),
    "D-113": ("D", "R: cluster.management_mode, activation_attempt, join_token, ca_certificate; L: node_identity.mode_index, node_identity.activation_id, v_activation_blocker"),
    "D-114": ("D", "N: catalog_release, image.enabled, image.sha256"),
    "D-116": ("D", "N: device.attached_workload_id, vpc, reserved_range"),
    "D-118": ("D", "N: system_backup_policy, system_backup; R: ca_certificate"),
    "D-119": ("D", "N: backup_destination, backup_binding; L: local_task"),
    "D-117": ("B", "dashboard tooling and code reuse policy"),
    "D-115": ("D", "N: image.node_id; L: image_origin, image_cache"),
    "D-112": ("D", "N: tunnel_addon, vpc_tailscale* marked MVP 2"),
    "H-1": ("D", "L: spec_workload, spec_vpc, v_reconcile_todo"),
    "H-7": ("D", "L: spec_workload (runs without Nephos)"),
    "H-8": ("D", "L: node_identity.previous_version"),
    "H-9": ("D", "store split: no users or quotas in raft.db or node.db"),
    "H-10": ("D", "L: spec_workload, spec_vpc, spec_node"),
    "H-25": ("D", "N: workload / workload_status, volume / volume_status, virtual_ip / virtual_ip_status; L: workload_observed"),
    "H-40": ("D", "L: order_log, spec_workload.order_seq, order_source; N: workload.generation"),
    "H-2": ("D", "R: v_quorum"),
    "H-3": ("D", "R: v_quorum"),
    "H-4": ("B", "no witness role in member.role"),
    "H-5": ("D", "N: workload.home_node_id (one node)"),
    "H-6": ("D", "N: workload_status.state unknown"),
    "H-11": ("D", "N: workload.deleted_at; L: spec_workload.deleted_at"),
    "H-12": ("B", "network behaviour"),
    "H-23": ("D", "N: nephos.db in SQLite; R: member.role learner"),
    "D-12": ("D", "R: cluster.vip_address, vip_prefix_len"),
    "D-38": ("D", "R: cluster.lease_ms, election_timeout_ms (the lease itself is memory only)"),
    "D-87": ("D", "R: cluster.lease_ms, election_timeout_ms, drift_margin_ms"),
    "D-104": ("D", "R: CHECK on cluster (lease + drift < election timeout)"),
    "D-97": ("D", "R: member, v_quorum (the status call reads them)"),
    "D-54": ("D", "R: raft_log, raft_vote, member, cluster"),
    "D-55": ("B", "placement of the Nephos process; only managed control nodes have nephos.db"),
    "D-56": ("D", "R: cluster.voter_target, member_voter_cap trigger"),
    "D-57": ("D", "R: member.preferred"),
    "D-58": ("D", "R: member.leader_rank"),
    "D-59": ("D", "R: cluster.promotion_wait_ms, member.role learner"),
    "D-60": ("D", "R: member.preferred, member.role"),
    "D-61": ("D", "R: raft_log.owner, raft_snapshot per owner, sm_applied; N: store_applied"),
    "D-79": ("B", "store trait; names avoid PostgreSQL reserved words"),
    "D-81": ("D", "N: job, store_lock"),
    "D-105": ("D", "N: job (claim query in the PDF)"),
    "D-84": ("B", "in-process channel; nothing stored"),
    "D-86": ("D", "TEXT columns for JSON, CIDR, IP in all three stores"),
    "D-65": ("D", "L: order_log.source nephos; no Nephos address table for nodes"),
    "D-80": ("D", "R: member.address, grpc_port"),
    "D-98": ("D", "R: raft_vote, raft_log, raft_purged, raft_snapshot (openraft's log store)"),
    "D-99": ("D", "L: spec_vpc.config (NAT, VRF egress); R: cluster.vip_address"),
    "D-100": ("D", "N: session"),
    "D-111": ("D", "all times INTEGER Unix ms UTC; N: account.time_zone"),
    "D-101": ("B", "crate name"),
    "D-07": ("B", "service packaging"),
    "D-63": ("D", "L: runtime_unit.unit_name, cgroup_path under /strata.slice"),
    "D-08": ("D", "L: runtime_unit.api_socket; spec_vpc.config (nftables)"),
    "D-09": ("D", "N: cube_spec.oci_image; L: runtime_unit (MVP 2)"),
    "D-13": ("D", "N: image, workload.user_data"),
    "D-14": ("D", "L: runtime_unit.cgroup_path named by workload id, metric_buffer"),
    "D-16": ("B", "install paths"),
    "D-45": ("D", "R: cluster.underlay_mtu (checked at join)"),
    "H-38": ("D", "L: runtime_unit.serial_socket"),
    "H-39": ("D", "L: runtime_unit (re-adopted), local_task kind upgrade, node_identity.previous_version"),
    "D-18": ("D", "N: all of nephos.db"),
    "D-21": ("D", "N: notification_provider 'bell'"),
    "D-22": ("D", "R: member.address; L: runtime_unit.api_socket"),
    "D-23": ("D", "N: notification, notification_delivery"),
    "D-73": ("D", "N: notification_delivery, notification.id AUTOINCREMENT"),
    "D-82": ("D", "N: notification_provider; credentials in sealed_secret"),
    "H-41": ("D", "N: metric_series, metric_point, metric_hourly, cluster_settings.metrics_*; L: metric_buffer"),
    "H-44": ("D", "N: audit_event"),
    "H-48": ("D", "N: alert, alert_policy, notification"),
    "H-26": ("D", "R: join_token, ca_certificate, node_certificate; L: node_identity"),
    "H-27": ("D", "R: node_certificate.not_after, revoked_at; R: revoked_certificate"),
    "H-30": ("D", "N: account kind local, local_credential"),
    "D-75": ("D", "N: project_member (roles in Nephos), sso_identity"),
    "D-77": ("D", "N: project_member.role"),
    "D-30": ("D", "N: account.kind, local_credential, sso_identity, iam_account"),
    "D-31": ("D", "N: ssh_key, workload_ssh_key"),
    "D-32": ("D", "N: ssh_key.public_key; no password column anywhere"),
    "D-76": ("B", "private key shown once; no column"),
    "D-78": ("B", "pasted key passed through; no column"),
    "D-107": ("D", "N: workload.has_console_password (the hash is never stored)"),
    "D-108": ("D", "N: workload.has_console_password"),
    "D-33": ("D", "N: sealed_secret uses the cluster secret, not a KMS"),
    "H-42": ("D", "N: api_token (MVP 3)"),
    "D-25": ("D", "N: vpc, subnet, security_group, public_ip"),
    "D-26": ("D", "N: tunnel_addon (MVP 2)"),
    "D-40": ("D", "N: vpc.vni; L: spec_vpc.vni, config (FDB)"),
    "D-41": ("D", "R: cluster.underlay_mtu"),
    "D-43": ("D", "N: subnet.gateway_ip; L: spec_vpc.config"),
    "D-44": ("D", "N: tunnel_addon (Cloudflare), vpc_tailscale* (MVP 2)"),
    "H-13": ("D", "N: reserved_range; in conflict computed"),
    "H-14": ("D", "N: vpc_peering (MVP 2)"),
    "H-15": ("B", "computed from reserved_range and vpc"),
    "H-16": ("D", "N: vpc.is_default"),
    "H-17": ("D", "N: vpc.project_id, vpc_share"),
    "H-18": ("D", "N: security_group.is_default, security_rule"),
    "H-19": ("D", "N: rule_preset, rule_preset_rule"),
    "D-67": ("D", "N: no FK from security_rule to rule_preset"),
    "H-20": ("D", "N: ip_pool, public_ip.nic_id; L: spec_vpc.config (NAT)"),
    "D-85": ("D", "N: ip_pool.subnet_cidr, range_start, range_end"),
    "D-89": ("D", "N: public_ip, ip_pool.is_default"),
    "D-109": ("D", "N: ip_pool, ip_pool_node.interface, public_ip triggers"),
    "H-24": ("D", "L: spec_vpc (only while hosting)"),
    "H-43": ("D", "N: dns_record, nic name uniqueness per VPC; L: spec_vpc.config"),
    "H-50": ("D", "N: virtual_ip, virtual_ip_member, virtual_ip_status"),
    "D-24": ("D", "N: workload.kind"),
    "D-29": ("D", "N: recipe, workload_recipe"),
    "D-91": ("D", "N: recipe.file, cluster_settings.recipe_versions_offered"),
    "D-110": ("D", "N: recipe seed rows, recipe.suggest_pci_vendor, device.vendor_id"),
    "D-34": ("D", "N: quota_default, project_quota"),
    "D-36": ("B", "cgroup settings for Strata and Nephos"),
    "D-72": ("B", "RAM budget"),
    "D-102": ("B", "RAM budget"),
    "D-42": ("B", "CPU model default; one value, not stored"),
    "H-28": ("D", "N: cluster_settings.cpu_overcommit, host_reserve_millivcpu, node.cpu_overcommit"),
    "H-29": ("D", "N: node.ram_mib, v_node_commitment"),
    "D-49": ("D", "N: cluster_settings.host_reserve_base_mib, host_reserve_per_vm_mib"),
    "H-35": ("D", "N: project_quota, v_project_usage"),
    "D-88": ("D", "N: quota resource public_ip"),
    "D-90": ("D", "N: missing quota row = unlimited, cap 0 = none"),
    "H-37": ("D", "N: cluster_settings.allow_project_creation"),
    "D-66": ("D", "N: account.max_projects, cluster_settings.default_max_projects, v_account_project_limit"),
    "H-45": ("D", "N: size"),
    "H-46": ("D", "N: workload.max_millivcpu, max_ram_mib, volume_grow_only trigger"),
    "D-50": ("D", "N: cluster_settings.live_growth_factor, workload.max_millivcpu"),
    "D-52": ("D", "N: workload.user_data"),
    "H-47": ("D", "N: device; L: local_device"),
    "H-49": ("D", "N: workload.node_picked_by_user"),
    "D-71": ("D", "L: local_task move_out, move_in; N: job"),
    "D-10": ("B", "no shared storage table"),
    "D-27": ("D", "N: volume, snapshot; object storage parked (Tae), no tables"),
    "D-28": ("D", "N: volume.delete_with_workload"),
    "D-74": ("D", "N: volume.delete_with_workload"),
    "H-21": ("D", "N: backup_schedule (off unless a row exists)"),
    "H-22": ("D", "N: snapshot; L: snapshot_lv"),
    "H-31": ("D", "N: volume.image_id; L: volume_lv.base_image_id"),
    "D-69": ("D", "N: volume.full_clone"),
    "H-32": ("D", "N: image.location; cluster_settings.backup_folder"),
    "D-92": ("D", "N: cluster_settings.db_copy_*; L: local_task kind db_copy"),
    "D-93": ("D", "N: backup, backup_file; L: local_task, snapshot_lv"),
    "D-94": ("D", "N: backup_schedule"),
    "D-95": ("D", "N: backup_schedule.enabled_at, every_n, unit"),
    "D-96": ("D", "N: cluster_settings.backup_bandwidth_bps; L: spec_node.config"),
    "D-103": ("D", "N: cluster_settings.backup_bandwidth_bps default"),
    "H-33": ("D", "L: image_cache"),
    "D-70": ("D", "L: v_unused_images"),
    "H-34": ("D", "N: cluster_settings.disk_overcommit, storage_pool.disk_overcommit"),
    "H-36": ("D", "N: storage_pool.warn_pct, block_pct; L: thin_pool"),
    "D-51": ("D", "N: node.disk_device; L: thin_pool, volume_lv"),
    "D-83": ("B", "LVM thin only"),
}
REPLACED = {"D-06": "D-54", "D-11": "H-36, D-51, D-83", "D-15": "H-21, H-32", "D-37": "H-21, H-32",
            "D-17": "H-26, H-27", "D-39": "H-26, H-27", "D-19": "D-55, D-61", "D-20": "D-55, D-61",
            "D-35": "H-47", "D-46": "H-28, H-29, H-34", "D-47": "D-54", "D-48": "D-54"}

text = DOC.read_text()
reg = text[text.index(r"\sect{black!70}{Decision register}"):text.index(r"\subsection{Replaced earlier decisions}")]
in_force = re.findall(r"^([DH]-\d+) & ", reg, re.M)
missing = [i for i in in_force if i not in C]
extra = [i for i in C if i not in in_force]
assert not missing and not extra, (missing, extra)
all_ids = set(re.findall(r"\b([DH]-\d+)\b", text))
assert all_ids == set(in_force) | set(REPLACED), sorted(all_ids ^ (set(in_force) | set(REPLACED)))

# every table.column named must exist
cols = {}
for f in ("schema.sql", "strata-cluster.sql", "strata-node.sql"):
    db = sqlite3.connect(":memory:")
    db.executescript((DBDIR / f).read_text())
    for (t,) in db.execute("SELECT name FROM sqlite_schema WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%'"):
        cols[t] = {r[1] for r in db.execute(f"PRAGMA table_xinfo('{t}')")}
for k, (_, home) in C.items():
    for t, c in re.findall(r"\b([a-z_]+)\.([a-z_]+)\b", home):
        if t in cols and c != "db" and not c.endswith("_"):
            assert c in cols[t], (k, t, c)
    for t in re.findall(r"\b([a-z]+_[a-z_]+)\b", home):
        if t in cols:
            continue

def key(i):
    return (0 if i[0] == "H" else 1, int(i[2:]))

def esc(s):
    return s.replace("\\", "").replace("_", r"\_").replace("&", r"\&").replace("%", r"\%")

rows = []
for i in sorted(C, key=key):
    kind, home = C[i]
    rows.append(f"{i} & {'data' if kind == 'D' else 'behaviour'} & {esc(home)} \\\\")
for i in sorted(REPLACED, key=key):
    rows.append(f"{i} & replaced & by {REPLACED[i]} \\\\")
n_d = sum(1 for v in C.values() if v[0] == "D")
n_b = sum(1 for v in C.values() if v[0] == "B")
OUT.with_name("coverage-counts.tex").write_text("% generated by src/coverage.py\n"
    f"\\newcommand{{\\covdata}}{{{n_d}}}\\newcommand{{\\covbeh}}{{{n_b}}}\\newcommand{{\\covrep}}{{{len(REPLACED)}}}\\newcommand{{\\covall}}{{{len(C) + len(REPLACED)}}}\n")
OUT.write_text("% generated by src/coverage.py\n"
               "\\begin{xltabular}{\\textwidth}{@{}l>{\\raggedright\\arraybackslash}p{19mm}Y@{}}\n\\toprule\nID & Kind & Home (N = nephos.db, R = raft.db, L = node.db) \\\\\n\\midrule\n\\endhead\n"
               + "\n".join(rows) + "\n\\bottomrule\n\\end{xltabular}\n")
print(f"{len(in_force)} decisions in force: {n_d} with a data home, {n_b} behaviour only; {len(REPLACED)} replaced; all named columns exist")
