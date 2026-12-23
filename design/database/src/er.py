#!/usr/bin/env python3
"""Build the Nephos x Strata UML-style ER diagram from the three schemas.

Reads the schema through SQLite itself (tables, columns, keys), lays every page
out in columns, routes each foreign key as an orthogonal line through the gap
between two columns, and writes:
  * nephos-er.drawio      one draw.io page per area (explicit geometry)
  * png/<page>.png        the same pages rendered from the same geometry

Run: python3 -I er.py <database_dir> <out_dir>
  reads schema.sql (nephos.db), strata-cluster.sql (raft.db), strata-node.sql (node.db)
"""
import html
import itertools
import sqlite3
import subprocess
import sys
from pathlib import Path

from PIL import ImageFont

DBDIR, OUT = Path(sys.argv[1]), Path(sys.argv[2])
(OUT / "png").mkdir(parents=True, exist_ok=True)
STORE_FILES = {"nephos.db": "schema.sql", "raft.db": "strata-cluster.sql", "node.db": "strata-node.sql"}

# ---------------------------------------------------------------- schema
TABLES = {}
STORE = {}
src = ""
for store, fname in STORE_FILES.items():
  text = (DBDIR / fname).read_text()
  src += text
  db = sqlite3.connect(":memory:")
  db.executescript(text)
  for (name,) in db.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"):
      cols = [dict(cid=r[0], name=r[1], type=r[2], notnull=r[3], pk=r[5]) for r in db.execute(f"PRAGMA table_xinfo('{name}')")]
      fks = {}
      for r in db.execute(f"PRAGMA foreign_key_list('{name}')"):
          fks.setdefault(r[0], dict(parent=r[2], cols=[]))["cols"].append(r[3])
      uniq = set()
      for r in db.execute(f"PRAGMA index_list('{name}')"):
          if r[2] and not r[4]:  # unique, not partial
              icols = [c[2] for c in db.execute(f"PRAGMA index_info('{r[1]}')")]
              uniq.add(tuple(icols))
      pkcols = tuple(c["name"] for c in sorted(cols, key=lambda c: c["pk"]) if c["pk"])
      if pkcols:
          uniq.add(pkcols)
      STORE[name] = store
      TABLES[name] = dict(cols=cols, fks=list(fks.values()), uniq=uniq, pk=pkcols)
MVP = {}
for t in TABLES:
    i = src.find(f"CREATE TABLE {t} (")
    head = src[max(0, i - 400):i]
    last = head.rsplit("\n\n", 1)[-1]
    if "[MVP 2]" in last:
        MVP[t] = 2
    elif "[MVP 3]" in last:
        MVP[t] = 3
MVP_VALUES = {("workload", "kind"): "spark, cube: MVP 2", ("account", "kind"): "iam: MVP 3"}

# ---------------------------------------------------------------- style
import shutil
def _find_font(name):
    for d in (
        Path.home() / "Library/Fonts",
        Path("/Library/Fonts"),
        Path("/usr/share/fonts/opentype/inter"),
    ):
        p = d / name
        if p.exists():
            return str(p)
    raise FileNotFoundError(f"Font not found: {name}")

FONT = _find_font("Inter-Regular.otf")
FONTB = _find_font("Inter-SemiBold.otf")
HAS_RSVG = shutil.which("rsvg-convert") is not None
_f = {}
def tw(text, size=11, bold=False):
    key = (size, bold)
    if key not in _f:
        _f[key] = ImageFont.truetype(FONTB if bold else FONT, size)
    return _f[key].getlength(text)

INK, MUTED, LINE, GRID = "#23272F", "#6B7280", "#5B6472", "#E5E7EB"
PK_C, FK_C = "#A16207", "#2F5D9E"
DOMAIN = {  # header fill, stroke
    "identity": ("#EEE8F7", "#6B4FA0"), "cluster": ("#E7EFFA", "#2F5D9E"),
    "compute": ("#F1F2E1", "#6B6D1E"), "storage": ("#F5ECE4", "#8A5A35"),
    "network": ("#E6F4EA", "#2E7D4F"), "ops": ("#FCEFE1", "#B5651D"),
    "ref": ("#F3F4F6", "#9AA0A9"),
    "strata": ("#E3ECF8", "#1F4E8C"), "node": ("#E2F3F1", "#1F6F68"),
}
HOME = {}
for d, ts in {
    "identity": "account local_credential sso_identity sso_provider session project project_member quota_default project_quota ssh_key api_token iam_account",
    "cluster": "node storage_pool device sealed_secret cluster_settings",
    "compute": "size image catalog_release recipe workload workload_status workload_label workload_recipe workload_ssh_key spark_spec cube_spec cube_port cube_env cube_mount",
    "storage": "volume volume_status snapshot backup_schedule backup backup_file backup_destination backup_binding system_backup_policy system_backup",
    "network": "reserved_range vpc vpc_share subnet vpc_peering security_group security_rule rule_preset rule_preset_rule nic nic_security_group ip_pool ip_pool_node public_ip virtual_ip virtual_ip_member virtual_ip_status dns_record tunnel_addon tunnel_replica tunnel_status published_hostname vpc_tailscale vpc_tailscale_replica vpc_tailscale_status vpc_tailscale_route",
    "strata": "raft_vote raft_log raft_purged raft_snapshot sm_applied activation_attempt cluster member join_token ca_certificate node_certificate revoked_certificate",
    "node": "node_identity order_log spec_node spec_workload spec_vpc runtime_unit workload_observed thin_pool image_origin image_cache volume_lv snapshot_lv local_device local_task metric_buffer",
    "ops": "store_applied idempotency_key job job_step store_lock metric_series metric_point metric_hourly dashboard alert_policy alert_policy_workload alert_policy_label alert notification notification_provider notification_delivery audit_event",
}.items():
    for t in ts.split():
        HOME[t] = d
assert set(HOME) == set(TABLES), set(TABLES) ^ set(HOME)

ROW, HEAD, HEAD_REF = 20, 38, 38
MARK_W, PAD = 40, 10
TRACK, CH_MARGIN = 12, 30
VGAP = 34

# ---------------------------------------------------------------- pages
# Each page: title, subtitle, columns of entries. Entry: table name, or
# ("ref", table) for a table defined on another page, or ("name", table) for a
# name-only box (overview), or ("gap", px).
PAGES = [
    dict(key="1-overview", title="1 · Overview", sub="The core entities and how they relate. Attributes are on the area pages.",
         mode="name", cols=[
             ["account", ("gap", 30), "ssh_key"],
             [("gap", 0), "project_member"],
             ["project", ("gap", 190), "node"],
             ["vpc", "workload", ("gap", 30), "device", "storage_pool"],
             ["subnet", "security_group", "size", "nic", "volume", "backup"],
             ["virtual_ip", ("gap", 168), "public_ip", "snapshot", "image"],
             [("gap", 266), "ip_pool"],
         ],
         overview_edges=[("project_member", "account"), ("project_member", "project"), ("ssh_key", "account"),
                         ("workload", "project"), ("workload", "node"), ("workload", "size"), ("vpc", "project"),
                         ("device", "node"), ("device", "workload"), ("storage_pool", "node"),
                         ("nic", "workload"), ("nic", "subnet"), ("subnet", "vpc"), ("security_group", "vpc"),
                         ("volume", "workload"), ("volume", "storage_pool"), ("backup", "workload"),
                         ("public_ip", "nic"), ("public_ip", "ip_pool"), ("virtual_ip", "subnet"),
                         ("snapshot", "volume"), ("volume", "image")]),
    dict(key="2-identity", title="2 · Identity, projects and access", sub="Accounts, sign-in, projects, roles, quotas and saved SSH keys (H-30, H-35, D-30, D-66, D-75, D-77).",
         cols=[["local_credential", "sso_identity", "sso_provider", "session", "project_quota", "quota_default"],
               ["account", ("gap", 60), "project"],
               ["project_member", "ssh_key", "api_token", "iam_account"]]),
    dict(key="3-cluster", title="3 · Cluster inventory and trust", sub="Nephos's side of the cluster: nodes, thin pools, devices, sealed secrets and settings (H-26, H-27, H-36, H-47, D-51).",
         cols=[["sealed_secret"],
               ["node", ("gap", 40), "cluster_settings"],
               ["storage_pool", "device"],
               [("ref", "project"), ("ref", "workload")]]),
    dict(key="4-compute", title="4 · Compute", sub="Orbs, Sparks and Cubes as one workload table; spec and reported status kept apart (H-25, H-45, H-46, D-24, D-29, D-50).",
         cols=[["catalog_release"], [("ref", "project"), "size", ("ref", "node"), "image"],
               ["workload"],
               ["workload_status", "workload_label", "spark_spec", "cube_spec", "workload_recipe", "workload_ssh_key"],
               ["recipe", ("ref", "ssh_key"), "cube_port", "cube_env", "cube_mount"]]),
    dict(key="5-storage", title="5 · Storage", sub="Volumes on local thin pools, snapshots, and opt-in backups with schedules (H-21, H-22, H-31, D-28, D-69, D-74, D-93..D-95).",
         cols=[[("ref", "storage_pool"), ("ref", "image"), "volume_status", "snapshot"],
               ["volume"],
               [("ref", "project"), ("ref", "workload"), "backup_file"],
               ["backup_schedule", "backup"], ["backup_binding"], ["backup_destination"], ["system_backup_policy", "system_backup"]]),
    dict(key="6-vpc", title="6 · Networking: VPCs, security groups and DNS", sub="VPCs with sharing and MVP 2 peering, subnets, NICs, security groups, DNS records, Cloudflare Tunnel and per-VPC Tailscale (H-13..H-19, H-43, D-40, D-44, D-67).",
         cols=[[("ref", "project"), "vpc_share", "vpc_peering", "reserved_range", "rule_preset", "rule_preset_rule"],
               ["vpc"],
               ["subnet", "security_group", "dns_record", "vpc_tailscale", "vpc_tailscale_status", "vpc_tailscale_replica", "tunnel_addon"],
               ["nic", "security_rule", "nic_security_group", "vpc_tailscale_route", "tunnel_replica", "tunnel_status", "published_hostname"],
               [("ref", "workload")]]),
    dict(key="7-addresses", title="7 · Networking: pseudo public IPs and virtual IPs", sub="Several IP pools with the nodes on their network, addresses held by projects, and virtual IPs (H-20, H-50, D-85, D-88, D-109).",
         cols=[[("ref", "node")],
               ["ip_pool_node", ("gap", 70), ("ref", "subnet")],
               ["ip_pool", ("gap", 60), "virtual_ip", "virtual_ip_status"],
               ["public_ip", ("gap", 80), "virtual_ip_member"],
               [("ref", "project"), ("ref", "nic")]]),
    dict(key="8-operations", title="8 · Operations", sub="Job queue and locks, metrics history, saved dashboards, alert policies and alerts, the notification outbox and the audit log (H-41, H-44, H-48, D-23, D-73, D-81, D-105; policies MVP 1, Tae 19 Dec).",
         cols=[["job_step", "store_lock", "store_applied", "idempotency_key", "audit_event"],
               ["job", ("gap", 300), "alert_policy_label"],
               [("ref", "project"), ("ref", "node"), ("ref", "storage_pool"), ("ref", "workload"), "dashboard", "alert_policy"],
               ["metric_series", "alert", "notification", "alert_policy_workload"],
               ["metric_point", "metric_hourly", "notification_delivery"],
               [("gap", 330), "notification_provider"]]),
    dict(key="9-strata-cluster", title="9 · Strata cluster store (raft.db, control nodes)", sub="openraft's vote, log and snapshots, with every entry tagged by owner, and Strata's own state machine (D-54..D-61, D-87, D-98, D-104, H-27).",
         cols=[["raft_vote", "raft_purged", "sm_applied"],
               ["raft_log", "raft_snapshot"],
               ["cluster", "member", "revoked_certificate"], ["activation_attempt", "join_token", "node_certificate"], ["ca_certificate"]]),
    dict(key="10-strata-node", title="10 · Strata node store (node.db, every node)", sub="The local spec the node follows, its runtime and storage facts, running tasks, and status and metrics waiting for Nephos (H-1, H-10, H-25, H-40, D-14, D-63, D-70).",
         cols=[["image_origin"], ["node_identity", "order_log", "local_task", "metric_buffer"],
               ["spec_workload", ("gap", 20), "spec_vpc", ("gap", 20), "spec_node"],
               ["runtime_unit", "workload_observed", "volume_lv", "local_device"],
               ["thin_pool", "image_cache", "snapshot_lv"]]),
]
PAGE_OF = {}
for i, p in enumerate(PAGES[1:], start=2):  # every table's home page
    for col in p["cols"]:
        for e in col:
            if isinstance(e, str):
                PAGE_OF[e] = i
assert set(PAGE_OF) == set(TABLES), set(TABLES) - set(PAGE_OF)

# ---------------------------------------------------------------- boxes
def col_flags(t, c):
    tb = TABLES[t]
    fkcols = {x for fk in tb["fks"] for x in fk["cols"]}
    m = []
    if c["name"] in tb["pk"]:
        m.append("PK")
    if c["name"] in fkcols:
        m.append("FK")
    if not m and (c["name"],) in tb["uniq"]:
        m.append("UQ")
    return ",".join(m)

def fk_parent(t, col):
    for fk in TABLES[t]["fks"]:
        if col in fk["cols"]:
            return fk["parent"]
    return None

def is_by(col):
    return col.endswith("_by") or col == "created_by"

class Box:
    def __init__(self, t, mode, page_tables):
        self.t, self.mode = t, mode
        self.dom = "ref" if mode == "ref" else HOME[t]
        self.mvp = MVP.get(t)
        self.rows = []
        if mode == "full":
            for c in TABLES[t]["cols"]:
                typ = c["type"]
                if not c["notnull"] and not c["pk"]:
                    typ += " [0..1]"
                par = fk_parent(t, c["name"])
                note = ""
                if par and (is_by(c["name"]) or par not in page_tables):
                    note = f"→ {par}"
                self.rows.append(dict(mark=col_flags(t, c), name=c["name"], type=typ, note=note))
        elif mode == "ref":
            for c in TABLES[t]["pk"]:
                ctype = next(x["type"] for x in TABLES[t]["cols"] if x["name"] == c)
                self.rows.append(dict(mark="PK", name=c, type=ctype, note=""))
        self.head = HEAD
        self.title = t
        st = "" if STORE[t] == "nephos.db" else f" · {STORE[t]}"
        self.stereo = f"«table»{st}" if mode != "ref" else f"«table» · page {PAGE_OF[t]}"
        if mode == "name":
            self.head = 34
        w = 0
        for r in self.rows:
            right = r["type"] + ("   " + r["note"] if r["note"] else "")
            w = max(w, MARK_W + tw(r["name"], 11) + 22 + tw(right, 10) + PAD)
        hw = tw(self.title, 12, True) + 2 * PAD + (54 if self.mvp else 0)
        self.w = int(max(w, hw, tw(self.stereo, 9) + 2 * PAD, 150 if mode == "ref" else 170) + 0.999)
        self.w = (self.w + 3) // 4 * 4
        self.extra = 0
        self.x = self.y = 0
    @property
    def h(self):
        if self.mode == "name":
            return 64 + self.extra
        return self.head + ROW * len(self.rows) + self.extra
    def row_y(self, i):
        return self.y + self.head + ROW * i + ROW / 2

# ---------------------------------------------------------------- routing
def build(page):
    mode = page.get("mode", "full")
    page_tables = {e if isinstance(e, str) else e[1] for col in page["cols"] for e in col if not (isinstance(e, tuple) and e[0] == "gap")}
    boxes, col_of = {}, {}
    for ci, col in enumerate(page["cols"]):
        for e in col:
            if isinstance(e, tuple) and e[0] == "gap":
                continue
            t, m = (e, mode) if isinstance(e, str) else (e[1], e[0])
            boxes[t] = Box(t, m, page_tables)
            col_of[t] = ci
    # edges: (child, child_row_index or None, parent, multiplicities)
    edges = []
    if mode == "name":
        for c, p in page["overview_edges"]:
            fk = next(f for f in TABLES[c]["fks"] if f["parent"] == p and not any(is_by(x) for x in f["cols"]))
            edges.append(dict(c=c, p=p, cols=fk["cols"]))
    else:
        for t in boxes:
            if boxes[t].mode != "full":
                continue
            for fk in TABLES[t]["fks"]:
                if fk["parent"] in boxes and not any(is_by(x) for x in fk["cols"]):
                    edges.append(dict(c=t, p=fk["parent"], cols=fk["cols"]))
    for e in edges:
        cols_ = TABLES[e["c"]]["cols"]
        nullable = any(not next(x for x in cols_ if x["name"] == cc)["notnull"] for cc in e["cols"])
        unique = any(set(u) <= set(e["cols"]) for u in TABLES[e["c"]]["uniq"])
        e["pm"] = "0..1" if nullable else "1"
        e["cm"] = "0..1" if unique else "*"
        if mode == "name" or boxes[e["c"]].mode != "full":
            e["crow"] = None
        else:
            names = [x["name"] for x in cols_]
            others = {x for f in edges if f is not e and f["c"] == e["c"] and len(f["cols"]) == 1 for x in f["cols"]}
            pick = next((cc for cc in e["cols"] if cc not in others), e["cols"][0])
            e["crow"] = names.index(pick)
        cc, pc = col_of[e["c"]], col_of[e["p"]]
        if abs(cc - pc) > 1:
            raise SystemExit(f"{page['key']}: edge {e['c']}->{e['p']} spans non-adjacent columns")
        if cc < pc:
            e["ch"], e["cside"], e["pside"] = cc, "R", "L"
        elif cc > pc:
            e["ch"], e["cside"], e["pside"] = pc, "L", "R"
        else:
            e["same"] = True
    # same-column edges: pick the side with fewer edges
    ncol = len(page["cols"])
    load = [0] * (ncol + 1)  # channel i is left of column i
    for e in edges:
        if "ch" in e:
            load[e["ch"] + 1] += 1
    for e in edges:
        if e.get("same"):
            ci = col_of[e["c"]]
            left_ok, right_ok = ci > 0, ci < ncol - 1
            if (load[ci] <= load[ci + 1] and left_ok) or not right_ok:
                e["ch"], e["cside"], e["pside"] = ci - 1, "L", "L"
                load[ci] += 1
            else:
                e["ch"], e["cside"], e["pside"] = ci, "R", "R"
                load[ci + 1] += 1
    return boxes, col_of, edges

def layout(page, boxes, col_of, edges, chan_w):
    ncol = len(page["cols"])
    colw = [max([boxes[e if isinstance(e, str) else e[1]].w for e in col if not (isinstance(e, tuple) and e[0] == "gap")] or [0]) for col in page["cols"]]
    x = 40 + chan_w.get(-1, 0)
    top = 132
    for ci, col in enumerate(page["cols"]):
        y = top
        for e in col:
            if isinstance(e, tuple) and e[0] == "gap":
                y += e[1]
                continue
            b = boxes[e if isinstance(e, str) else e[1]]
            b.x = x + (colw[ci] - b.w) // 2 if b.mode == "ref" else x
            b.y = y
            y += b.h + VGAP
        x += colw[ci] + chan_w.get(ci, 60)
    return colw

def assign_ends(boxes, edges):
    # child ends: at the FK row (or box middle for name/ref boxes)
    occupied = {}
    for e in edges:
        b = boxes[e["c"]]
        if e["crow"] is not None:
            e["cy"] = b.row_y(e["crow"])
        else:
            e["cy"] = None
        occupied.setdefault((e["c"], e["cside"]), []).append(e)
    # parent ends: free slots on the parent side, ordered by the other end's y
    for (bname, side), _ in list(occupied.items()):
        pass
    by_parent = {}
    for e in edges:
        by_parent.setdefault((e["p"], e["pside"]), []).append(e)
    # first place child ends without rows (name/ref boxes) in slots too
    slots_used = {}
    for e in edges:
        if e["cy"] is not None:
            slots_used.setdefault((e["c"], e["cside"]), set()).add(round(e["cy"]))
    def slot_list(b, n, used):
        # preference: key row, then the header band, then the rows below
        pk_rows = [i for i, r in enumerate(b.rows) if r["mark"].startswith("PK")] if b.mode != "name" else []
        prefs = [b.row_y(i) for i in pk_rows]
        hb = [b.y + b.head - 10, b.y + b.head - 29]
        prefs += hb
        if b.mode == "name":
            prefs = [b.y + b.h / 2 + d for d in (0, -20, 20, -40, 40, -60, 60) if b.y + 7 < b.y + b.h / 2 + d < b.y + b.h - 7]
        else:
            prefs += [b.row_y(i) for i in range(len(b.rows)) if i not in pk_rows]
            base = b.y + b.head + ROW * len(b.rows)
            prefs += [base + 10 + 20 * k for k in range(int(b.extra // 20))]
        free = [c for c in prefs if all(abs(round(c) - u) >= 14 for u in used)]
        if len(free) < n:
            b.extra += 20
            return None
        return free[:n]
    changed = True
    while changed:
        changed = False
        for key, es in by_parent.items():
            b = boxes[key[0]]
            used = set(slots_used.get(key, set()))
            free = slot_list(b, len(es), used)
            if free is None:
                changed = True
                break
            # choose n slots: for full boxes prefer the top rows (PK first)
            if b.mode == "full":
                chosen = free[:len(es)]
            else:
                chosen = free[:len(es)]
            def other_y(e):
                ob = boxes[e["c"]]
                return e["cy"] if e["cy"] is not None else ob.y + ob.h / 2
            es_sorted = sorted(es, key=other_y)
            for e, y in zip(es_sorted, sorted(chosen)):
                e["py"] = y
        if changed:
            continue
    # child ends on name/ref boxes: spread like parent slots
    by_child = {}
    for e in edges:
        if e["cy"] is None:
            by_child.setdefault((e["c"], e["cside"]), []).append(e)
    for key, es in by_child.items():
        b = boxes[key[0]]
        used = {round(e["py"]) for e in edges if (e["p"], e["pside"]) == key}
        k = len(es)
        mid = b.y + b.h / 2
        cands = [mid + d * 20 for d in (0, -1, 1, -2, 2, -3, 3, -4, 4)]
        cands = [c for c in cands if b.y + 7 < c < b.y + b.h - 7 and all(abs(c - u) >= 18 for u in used)][:k]
        if len(cands) < k:
            b.extra += 20
            return False
        for e, y in zip(sorted(es, key=lambda e: e["py"]), sorted(cands)):
            e["cy"] = y
    return True

def x_side(b, side):
    return b.x if side == "L" else b.x + b.w

def order_tracks(es):
    """Order edges in one channel (left to right) to cut crossings."""
    def iv(e):
        return min(e["cy"], e["py"]), max(e["cy"], e["py"])
    def stubs(e):  # which half of the channel each stub lies in
        flip = {"R": "L", "L": "R"}
        return [(flip[e["cside"]], e["cy"]), (flip[e["pside"]], e["py"])]
    def cost(order):
        pos = {id(e): i for i, e in enumerate(order)}
        c = 0
        for e in order:
            for side, y in stubs(e):
                for f in order:
                    if f is e:
                        continue
                    lo, hi = iv(f)
                    if lo < y < hi:
                        if (side == "L" and pos[id(f)] < pos[id(e)]) or (side == "R" and pos[id(f)] > pos[id(e)]):
                            c += 1
                    # collinear stubs on opposite sides at the same height would merge
                    for side2, y2 in stubs(f):
                        if side2 != side and abs(y - y2) < 4:
                            if (side == "L" and pos[id(f)] < pos[id(e)]) or (side == "R" and pos[id(f)] > pos[id(e)]):
                                c += 100
        return c
    if len(es) <= 7:
        return list(min(itertools.permutations(es), key=cost))
    best = sorted(es, key=lambda e: (e["cy"] + e["py"]) / 2)
    improved = True
    while improved:
        improved = False
        for i in range(len(best) - 1):
            cand = best[:i] + [best[i + 1], best[i]] + best[i + 2:]
            if cost(cand) < cost(best):
                best, improved = cand, True
    return best

def route(page):
    boxes, col_of, edges = build(page)
    nch = {}
    for e in edges:
        nch[e["ch"]] = nch.get(e["ch"], 0) + 1
    chan_w = {ch: max(70, 2 * CH_MARGIN + TRACK * (n - 1) + 8) for ch, n in nch.items()}
    chan_w.setdefault(-1, 0)
    for b in boxes.values():
        b.extra = 0
    for _ in range(12):
        layout(page, boxes, col_of, edges, chan_w)
        if assign_ends(boxes, edges):
            break
    # tracks
    by_ch = {}
    for e in edges:
        by_ch.setdefault(e["ch"], []).append(e)
    colw = layout(page, boxes, col_of, edges, chan_w)
    assert assign_ends(boxes, edges)
    for ch, es in by_ch.items():
        # channel spans from right edge of column ch to left edge of column ch+1
        if ch >= 0:
            left = max(boxes[t].x + boxes[t].w for t in boxes if col_of[t] == ch)
        else:
            left = min(boxes[t].x for t in boxes if col_of[t] == 0) - chan_w[-1]
        if ch + 1 < len(page["cols"]):
            right = min(boxes[t].x for t in boxes if col_of[t] == ch + 1)
        else:
            right = left + chan_w[ch]
        order = order_tracks(es)
        n = len(order)
        mid = (left + right) / 2
        for i, e in enumerate(order):
            tx = mid + (i - (n - 1) / 2) * TRACK
            cb, pb = boxes[e["c"]], boxes[e["p"]]
            x1, x2 = x_side(cb, e["cside"]), x_side(pb, e["pside"])
            if abs(e["cy"] - e["py"]) < 0.5:
                e["pts"] = []
            else:
                e["pts"] = [(tx, e["cy"]), (tx, e["py"])]
            e["p1"], e["p2"] = (x1, e["cy"]), (x2, e["py"])
    return boxes, edges

# ---------------------------------------------------------------- output
def legend_rows(mode):
    if mode == "name":
        return ["Name-only boxes: each table's attributes are on its area page.",
                "1 / 0..1 = how many parent rows a child row has · * / 0..1 = how many child rows a parent row has"]
    return ["PK primary key · FK foreign key · UQ unique · [0..1] may be NULL · line ends: 1, 0..1, * (UML multiplicities)",
            "Grey box = table defined on the page shown · dashed box = MVP 2 or 3 · columns ending in _by point to account (lines left out)" if mode != "strata" else
            "Lines link tables in this store only; ids shared with nephos.db are shown on page 11 (Stores)"]

PAGE_W = {}

def page_bounds(boxes, edges):
    xs = [b.x + b.w for b in boxes.values()] + [p[0] for e in edges for p in e["pts"]]
    ys = [b.y + b.h for b in boxes.values()]
    return max(xs) + 40, max(ys) + 40

def esc(s):
    return html.escape(s, quote=True)

def drawio_page(pi, page, boxes, edges):
    W, H = page_bounds(boxes, edges)
    W = max(W, 900, tw(page["sub"], 13) + 80, max(tw(x, 11) for x in legend_rows(page.get("mode", "full"))) + 80)
    cells = []
    nid = itertools.count(2)
    def cell(**kw):
        cells.append(kw)
    ids = {}
    cell(id=f"p{pi}-title", value=esc(page["title"]), style="text;html=1;fontFamily=Inter;fontSize=24;fontStyle=1;fontColor=#141820;align=left;verticalAlign=middle;strokeColor=none;fillColor=none;", vertex=1, geo=(40, 24, 1100, 34))
    cell(id=f"p{pi}-sub", value=esc(page["sub"]), style="text;html=1;fontFamily=Inter;fontSize=13;fontColor=#4B5563;align=left;verticalAlign=middle;strokeColor=none;fillColor=none;", vertex=1, geo=(40, 58, 1400, 22))
    lg = legend_rows("strata" if page["key"].startswith(("9-", "10-")) else page.get("mode", "full"))
    cell(id=f"p{pi}-legend", value="<br>".join(esc(x) for x in lg), style="text;html=1;fontFamily=Inter;fontSize=11;fontColor=#6B7280;align=left;verticalAlign=top;strokeColor=none;fillColor=none;spacing=0;", vertex=1, geo=(40, 86, 1400, 34))
    for t, b in boxes.items():
        fill, stroke = DOMAIN[b.dom]
        tid = f"p{pi}-{t}"
        ids[t] = tid
        dash = "dashed=1;dashPattern=6 3;" if b.mvp else ""
        mvp = f"&nbsp;&nbsp;<span style=\"font-size:9px;font-weight:600;color:{stroke};border:1px solid {stroke};border-radius:6px;padding:0 4px;\">MVP {b.mvp}</span>" if b.mvp else ""
        label = (f"<div style=\"font-size:9px;color:#6B7280;line-height:12px;\">{esc(b.stereo)}</div>"
                 f"<div style=\"font-size:12px;font-weight:600;color:{INK};line-height:16px;\">{esc(b.title)}{mvp}</div>")
        sz = b.h if b.mode == "name" else b.head
        style = (f"shape=table;startSize={sz};container=1;collapsible=0;childLayout=tableLayout;fixedRows=1;rowLines=0;"
                 f"fontFamily=Inter;align=center;verticalAlign=middle;html=1;whiteSpace=wrap;resizeLast=1;"
                 f"fillColor={fill};strokeColor={stroke};strokeWidth=1.2;rounded=0;{dash}")
        cell(id=tid, value=label, style=style, vertex=1, geo=(b.x, b.y, b.w, b.h))
        for i, r in enumerate(b.rows):
            rid = f"{tid}-r{i}"
            cell(id=rid, value="", style="shape=tableRow;horizontal=0;startSize=0;swimlaneHead=0;swimlaneBody=0;fillColor=#FFFFFF;collapsible=0;dropTarget=0;points=[[0,0.5],[1,0.5]];portConstraint=eastwest;top=0;left=0;right=0;bottom=0;strokeColor=none;",
                 vertex=1, parent=tid, geo=(0, b.head + i * ROW, b.w, ROW))
            mc = PK_C if r["mark"].startswith("PK") else FK_C if "FK" in r["mark"] else MUTED
            cell(id=f"{rid}-m", value=esc(r["mark"]), style=f"shape=partialRectangle;connectable=0;fillColor=none;top=0;left=0;bottom=0;right=0;fontFamily=Inter;fontSize=9;fontStyle=1;fontColor={mc};align=left;spacingLeft=8;overflow=hidden;html=1;",
                 vertex=1, parent=rid, geo=(0, 0, MARK_W, ROW))
            right = r["type"] + (f"&nbsp;&nbsp; <font color=\"{FK_C}\">{esc(r['note'])}</font>" if r["note"] else "")
            namew = int(max(tw(x["name"], 11) for x in b.rows) + 14)
            cell(id=f"{rid}-n", value=esc(r["name"]), style=f"shape=partialRectangle;connectable=0;fillColor=none;top=0;left=0;bottom=0;right=0;fontFamily=Inter;fontSize=11;fontColor={INK};align=left;spacingLeft=0;overflow=hidden;html=1;",
                 vertex=1, parent=rid, geo=(MARK_W, 0, namew, ROW))
            cell(id=f"{rid}-t", value=right, style=f"shape=partialRectangle;connectable=0;fillColor=none;top=0;left=0;bottom=0;right=0;fontFamily=Inter;fontSize=10;fontColor={MUTED};align=right;spacingRight={PAD};overflow=hidden;html=1;",
                 vertex=1, parent=rid, geo=(MARK_W + namew, 0, b.w - MARK_W - namew, ROW))
        if b.extra:
            cell(id=f"{tid}-pad", value="", style="shape=tableRow;horizontal=0;startSize=0;swimlaneHead=0;swimlaneBody=0;fillColor=#FFFFFF;collapsible=0;dropTarget=0;top=0;left=0;right=0;bottom=0;strokeColor=none;",
                 vertex=1, parent=tid, geo=(0, b.head + len(b.rows) * ROW, b.w, b.extra))
    for k, e in enumerate(edges):
        cb, pb = boxes[e["c"]], boxes[e["p"]]
        ex = 0 if e["cside"] == "L" else 1
        en = 0 if e["pside"] == "L" else 1
        ey = (e["cy"] - cb.y) / cb.h
        ny = (e["py"] - pb.y) / pb.h
        eid = f"p{pi}-e{k}"
        style = (f"edgeStyle=none;rounded=0;html=1;endArrow=none;startArrow=none;strokeColor={LINE};strokeWidth=1.1;"
                 f"exitX={ex};exitY={ey:.5f};exitDx=0;exitDy=0;entryX={en};entryY={ny:.5f};entryDx=0;entryDy=0;")
        cell(id=eid, value="", style=style, edge=1, source=ids[e["c"]], target=ids[e["p"]], pts=e["pts"])
        for end, txt, side in ((-1, e["cm"], e["cside"]), (1, e["pm"], e["pside"])):
            dx = -(tw(txt, 10) / 2 + 5) if side == "L" else (tw(txt, 10) / 2 + 5)
            cell(id=f"{eid}-{'s' if end < 0 else 't'}", value=txt,
                 style=f"edgeLabel;html=1;resizable=0;align=center;verticalAlign=middle;fontFamily=Inter;fontSize=10;fontColor={INK};labelBackgroundColor=none;",
                 vertex=1, connectable=0, parent=eid, rel=(end, dx, -8))
    xml = [f'<diagram id="er-{page["key"]}" name="{esc(page["title"])}"><mxGraphModel dx="1600" dy="900" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="{int(W)}" pageHeight="{int(H)}" background="#FFFFFF" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>']
    for c in cells:
        attrs = f'id="{c["id"]}" value="{esc(c.get("value", ""))}" style="{esc(c["style"])}"'
        parent = c.get("parent", "1")
        if c.get("edge"):
            pts = "".join(f'<mxPoint x="{x:.1f}" y="{y:.1f}"/>' for x, y in c["pts"])
            xml.append(f'<mxCell {attrs} edge="1" parent="{parent}" source="{c["source"]}" target="{c["target"]}"><mxGeometry relative="1" as="geometry">'
                       + (f'<Array as="points">{pts}</Array>' if pts else "") + "</mxGeometry></mxCell>")
        elif "rel" in c:
            x, dx, dy = c["rel"]
            xml.append(f'<mxCell {attrs} vertex="1" connectable="0" parent="{parent}"><mxGeometry x="{x}" relative="1" as="geometry"><mxPoint x="{dx:.1f}" y="{dy:.1f}" as="offset"/></mxGeometry></mxCell>')
        else:
            x, y, w, h = c["geo"]
            xml.append(f'<mxCell {attrs} vertex="1" parent="{parent}"><mxGeometry x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" as="geometry"/></mxCell>')
    xml.append("</root></mxGraphModel></diagram>")
    return "".join(xml), (W, H)

def svg_page(page, boxes, edges, size):
    W, H = size
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W:.0f}" height="{H:.0f}" viewBox="0 0 {W:.0f} {H:.0f}" font-family="Inter">',
         f'<rect width="100%" height="100%" fill="#FFFFFF"/>']
    o.append(f'<text x="40" y="49" font-size="24" font-weight="700" fill="#141820">{esc(page["title"])}</text>')
    o.append(f'<text x="40" y="74" font-size="13" fill="#4B5563">{esc(page["sub"])}</text>')
    for i, line in enumerate(legend_rows("strata" if page["key"].startswith(("9-", "10-")) else page.get("mode", "full"))):
        o.append(f'<text x="40" y="{97 + i * 14}" font-size="11" fill="#6B7280">{esc(line)}</text>')
    for e in edges:
        pts = [e["p1"], *e["pts"], e["p2"]]
        o.append(f'<polyline points="{" ".join(f"{x:.1f},{y:.1f}" for x, y in pts)}" fill="none" stroke="{LINE}" stroke-width="1.1"/>')
    for t, b in boxes.items():
        fill, stroke = DOMAIN[b.dom]
        dash = ' stroke-dasharray="6 3"' if b.mvp else ""
        o.append(f'<rect x="{b.x}" y="{b.y}" width="{b.w}" height="{b.h}" fill="#FFFFFF" stroke="{stroke}" stroke-width="1.2"{dash}/>')
        hh = b.h if b.mode == "name" else b.head
        o.append(f'<rect x="{b.x}" y="{b.y}" width="{b.w}" height="{hh}" fill="{fill}" stroke="{stroke}" stroke-width="1.2"{dash}/>')
        cx = b.x + b.w / 2
        by0 = b.y + (hh - b.head) / 2
        tt = tw(b.title, 12, True) + (54 if b.mvp else 0)
        o.append(f'<text x="{cx:.1f}" y="{by0 + b.head / 2 - 3:.1f}" font-size="9" fill="#6B7280" text-anchor="middle">{esc(b.stereo)}</text>')
        tx = cx - tt / 2
        o.append(f'<text x="{tx:.1f}" y="{by0 + b.head / 2 + 11:.1f}" font-size="12" font-weight="600" fill="{INK}">{esc(b.title)}</text>')
        if b.mvp:
            bx = tx + tw(b.title, 12, True) + 8
            o.append(f'<rect x="{bx:.1f}" y="{b.y + b.head / 2 + 1:.1f}" width="44" height="13" rx="6" fill="none" stroke="{stroke}"/>')
            o.append(f'<text x="{bx + 22:.1f}" y="{b.y + b.head / 2 + 11:.1f}" font-size="9" font-weight="600" fill="{stroke}" text-anchor="middle">MVP {b.mvp}</text>')
        for i, r in enumerate(b.rows):
            y = b.y + b.head + i * ROW + 14
            mc = PK_C if r["mark"].startswith("PK") else FK_C if "FK" in r["mark"] else MUTED
            o.append(f'<text x="{b.x + 8}" y="{y - 0.5}" font-size="9" font-weight="700" fill="{mc}">{esc(r["mark"])}</text>')
            o.append(f'<text x="{b.x + MARK_W}" y="{y}" font-size="11" fill="{INK}">{esc(r["name"])}</text>')
            if r["note"]:
                o.append(f'<text x="{b.x + b.w - PAD}" y="{y}" font-size="10" fill="{MUTED}" text-anchor="end">{esc(r["type"])}<tspan dx="7" fill="{FK_C}">{esc(r["note"])}</tspan></text>')
            else:
                o.append(f'<text x="{b.x + b.w - PAD}" y="{y}" font-size="10" fill="{MUTED}" text-anchor="end">{esc(r["type"])}</text>')
        if b.rows:
            o.append(f'<line x1="{b.x}" y1="{b.y + b.head}" x2="{b.x + b.w}" y2="{b.y + b.head}" stroke="{stroke}" stroke-width="1"/>')
    for e in edges:
        for (x, y), txt, side in ((e["p1"], e["cm"], e["cside"]), (e["p2"], e["pm"], e["pside"])):
            dx = -(tw(txt, 10) / 2 + 5) if side == "L" else (tw(txt, 10) / 2 + 5)
            o.append(f'<text x="{x + dx:.1f}" y="{y - 8 + 3.6:.1f}" font-size="10" fill="{INK}" text-anchor="middle">{esc(txt)}</text>')
    o.append("</svg>")
    return "\n".join(o)


# ---------------------------------------------------------------- page 11: where data lives
def wrap(text, width, size=11, bold=False):
    out, line = [], ""
    for w in text.split():
        t = (line + " " + w).strip()
        if tw(t, size, bold) > width and line:
            out.append(line)
            line = w
        else:
            line = t
    if line:
        out.append(line)
    return out

def store_map():
    n_tables = {st: sum(1 for t in TABLES if STORE[t] == st) for st in STORE_FILES}
    B = {  # key: (x, y, w, h, fill, stroke, title, lines, rounded)
        "dash":   (160, 150, 240, 60, "#F3F4F6", "#9AA0A9", "Dashboard", ["browser"], True),
        "nephos": (540, 150, 320, 60, "#FCEFE1", "#B5651D", "Nephos", ["optional on the Strata leader (D-55)"], True),
        "ctl":    (1420, 150, 260, 60, "#F3F4F6", "#9AA0A9", "stratactl", ["root only, local socket (H-40)"], True),
        "lead":   (540, 290, 320, 60, "#E3ECF8", "#1F4E8C", "Strata on the leader", ["holds the virtual IP (D-12, D-54)"], True),
        "snode":  (1020, 290, 320, 60, "#E2F3F1", "#1F6F68", "Strata on each node", ["reconcile loop (H-25)"], True),
        "ndb":    (40, 450, 360, 175, "#FCEFE1", "#B5651D", f"nephos.db · managed only",
                   [f"{n_tables['nephos.db']} tables: the desired state (pages 2–8)",
                    "a copy on every control node, read locally",
                    "changed only by applying 'nephos' log entries (SQLite changesets)",
                    "store_applied = last log index in this copy"], False),
        "rdb":    (520, 450, 380, 175, "#E3ECF8", "#1F4E8C", f"raft.db · control nodes",
                   [f"{n_tables['raft.db']} tables (page 9)",
                    "the Raft log: every entry tagged strata, nephos or membership (D-61)",
                    "Strata's state: cluster settings, members, join tokens and CA",
                    "one snapshot per active owner"], False),
        "nodb":   (980, 450, 360, 175, "#E2F3F1", "#1F6F68", f"node.db · every node",
                   [f"{n_tables['node.db']} tables (page 10)",
                    "local spec: workloads and VPC config this node runs",
                    "units, cgroups, volumes, image cache, pools, devices, tasks",
                    "status and metrics waiting for Nephos"], False),
        "files":  (1400, 450, 340, 175, "#F3F4F6", "#9AA0A9", "Files, not databases",
                   ["/etc/strata/pki: node key and certificate",
                    "/etc/strata/cluster.key: control nodes only; seals CA and service secrets",
                    "/etc/strata/strata.toml: local settings (D-51)",
                    "backup folder: VM backups and database copies (D-92, D-93)",
                    "NAS share: image library (H-32)"], False),
    }
    A = [  # points, label, label position (x, y)
        ([(400, 180), (540, 180)], "HTTPS, SSE (D-22)", (470, 168)),
        ([(570, 210), (570, 250), (220, 250), (220, 450)], "reads its local copy", (395, 238)),
        ([(700, 210), (700, 290)], "writes as log entries (D-61), orders (D-65)", (712, 250)),
        ([(700, 350), (700, 450)], "appends; majority commits", (712, 400)),
        ([(520, 590), (400, 590)], "applies 'nephos'", (460, 578)),
        ([(860, 320), (1020, 320)], "forwards orders (D-65, D-80)", (940, 308)),
        ([(1180, 350), (1180, 450)], "local spec, runtime, status", (1192, 400)),
        ([(1550, 210), (1550, 410), (1300, 410), (1300, 450)], "orders, source stratactl", (1562, 300)),
        ([(1100, 290), (1100, 190), (860, 190)], "status, metrics (H-41)", (980, 178)),
    ]
    keys = [("node.id", "member.node_id = node_identity.node_id"),
            ("workload.id", "spec_workload.workload_id = the cgroup name (D-14)"),
            ("volume.id", "volume_lv.volume_id"), ("snapshot.id", "snapshot_lv.snapshot_id"),
            ("vpc.id", "spec_vpc.vpc_id"), ("image.id", "image_cache.image_id"),
            ("storage_pool.id", "thin_pool.pool_id"), ("job.id", "local_task.id"),
            ("node_certificate.serial", "revoked_certificate.serial when revoked (H-27)")]
    KY, KH = 670, 40 + 18 * ((len(keys) + 1) // 2)
    W, H = 1780, KY + KH + 40
    page = dict(key="11-stores", title="11 · Stores: which store owns what",
                sub="Three SQLite files and a few plain files. Ids are shared across stores, never foreign keys.")
    # drawio
    cells = []
    def esc_(x): return html.escape(x, quote=True)
    cells.append(f'<mxCell id="s-title" value="{esc_(page["title"])}" style="text;html=1;fontFamily=Inter;fontSize=24;fontStyle=1;fontColor=#141820;align=left;verticalAlign=middle;strokeColor=none;fillColor=none;" vertex="1" parent="1"><mxGeometry x="40" y="24" width="1100" height="34" as="geometry"/></mxCell>')
    cells.append(f'<mxCell id="s-sub" value="{esc_(page["sub"])}" style="text;html=1;fontFamily=Inter;fontSize=13;fontColor=#4B5563;align=left;verticalAlign=middle;strokeColor=none;fillColor=none;" vertex="1" parent="1"><mxGeometry x="40" y="58" width="1400" height="22" as="geometry"/></mxCell>')
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Inter">',
           '<defs><marker id="ah" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto"><path d="M0,0 L10,4 L0,8 z" fill="#5B6472"/></marker></defs>',
           '<rect width="100%" height="100%" fill="#FFFFFF"/>',
           f'<text x="40" y="49" font-size="24" font-weight="700" fill="#141820">{esc_(page["title"])}</text>',
           f'<text x="40" y="74" font-size="13" fill="#4B5563">{esc_(page["sub"])}</text>']
    for k, (x, y, w, h, fill, stroke, title, lines, rounded) in B.items():
        if rounded:
            label = f"<b>{esc_(title)}</b><br><span style=\"font-size:10px;color:#4B5563\">{esc_(lines[0])}</span>"
            cells.append(f'<mxCell id="s-{k}" value="{esc_(label)}" style="rounded=1;arcSize=18;whiteSpace=wrap;html=1;fontFamily=Inter;fontSize=12;fontColor={INK};fillColor={fill};strokeColor={stroke};strokeWidth=1.2;" vertex="1" parent="1"><mxGeometry x="{x}" y="{y}" width="{w}" height="{h}" as="geometry"/></mxCell>')
            svg.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{fill}" stroke="{stroke}" stroke-width="1.2"/>')
            svg.append(f'<text x="{x + w / 2}" y="{y + h / 2 - 3}" font-size="12" font-weight="700" fill="{INK}" text-anchor="middle">{esc_(title)}</text>')
            svg.append(f'<text x="{x + w / 2}" y="{y + h / 2 + 13}" font-size="10" fill="#4B5563" text-anchor="middle">{esc_(lines[0])}</text>')
        else:
            body = []
            for ln in lines:
                body += wrap(ln, w - 28, 11)
            label = (f"<div style=\"font-size:13px;font-weight:700;padding:2px 0 6px 0\">{esc_(title)}</div>" +
                     "".join(f"<div style=\"font-size:11px;line-height:16px;color:#374151\">{esc_(b)}</div>" for b in body))
            cells.append(f'<mxCell id="s-{k}" value="{esc_(label)}" style="rounded=0;whiteSpace=wrap;html=1;fontFamily=Inter;fontColor={INK};fillColor=#FFFFFF;strokeColor={stroke};strokeWidth=1.2;align=left;verticalAlign=top;spacingLeft=12;spacingTop=6;" vertex="1" parent="1"><mxGeometry x="{x}" y="{y}" width="{w}" height="{h}" as="geometry"/></mxCell>')
            cells.append(f'<mxCell id="s-{k}-band" value="" style="rounded=0;html=1;fillColor={fill};strokeColor={stroke};strokeWidth=1.2;" vertex="1" parent="1"><mxGeometry x="{x}" y="{y}" width="{w}" height="6" as="geometry"/></mxCell>')
            svg.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#FFFFFF" stroke="{stroke}" stroke-width="1.2"/>')
            svg.append(f'<rect x="{x}" y="{y}" width="{w}" height="6" fill="{fill}" stroke="{stroke}" stroke-width="1.2"/>')
            svg.append(f'<text x="{x + 12}" y="{y + 28}" font-size="13" font-weight="700" fill="{INK}">{esc_(title)}</text>')
            for i, b in enumerate(body):
                svg.append(f'<text x="{x + 12}" y="{y + 52 + 16 * i}" font-size="11" fill="#374151">{esc_(b)}</text>')
            assert 52 + 16 * len(body) < h, (title, len(body))
    for i, (pts, lab, (lx, ly)) in enumerate(A):
        (x1, y1), (x2, y2) = pts[0], pts[-1]
        mids = "".join(f'<mxPoint x="{x}" y="{y}"/>' for x, y in pts[1:-1])
        cells.append(f'<mxCell id="s-a{i}" value="" style="edgeStyle=none;rounded=0;html=1;endArrow=block;endFill=1;endSize=7;strokeColor=#5B6472;strokeWidth=1.2;" edge="1" parent="1"><mxGeometry relative="1" as="geometry"><mxPoint x="{x1}" y="{y1}" as="sourcePoint"/><mxPoint x="{x2}" y="{y2}" as="targetPoint"/>' + (f'<Array as="points">{mids}</Array>' if mids else "") + '</mxGeometry></mxCell>')
        lw = tw(lab, 11) + 8
        ax = lx - lw / 2 if lx < 1550 or i != 7 else lx
        anchor = "middle"
        if pts[0][0] == pts[1][0] and len(pts) == 2:  # vertical arrow: label to the right
            ax, anchor = lx, "start"
        if i == 7:
            ax, anchor = lx, "start"
        cells.append(f'<mxCell id="s-l{i}" value="{esc_(lab)}" style="text;html=1;fontFamily=Inter;fontSize=11;fontColor=#374151;align={"left" if anchor == "start" else "center"};verticalAlign=middle;strokeColor=none;fillColor=#FFFFFF;spacing=0;" vertex="1" parent="1"><mxGeometry x="{ax if anchor == "start" else lx - lw / 2:.0f}" y="{ly - 9}" width="{lw:.0f}" height="18" as="geometry"/></mxCell>')
        svg.append(f'<polyline points="{" ".join(f"{x},{y}" for x, y in pts)}" fill="none" stroke="#5B6472" stroke-width="1.2" marker-end="url(#ah)"/>')
        tx = ax if anchor == "start" else lx
        svg.append(f'<rect x="{(tx if anchor == "start" else lx - lw / 2):.0f}" y="{ly - 9}" width="{lw:.0f}" height="18" fill="#FFFFFF"/>')
        svg.append(f'<text x="{tx + (4 if anchor == "start" else 0)}" y="{ly + 4}" font-size="11" fill="#374151" text-anchor="{anchor}">{esc_(lab)}</text>')
    # shared keys box
    kx, kw = 40, 1700
    rows = [f"{a}  =  {b}" for a, b in keys]
    label = "<div style=\"font-size:13px;font-weight:700;padding-bottom:6px\">Shared ids across stores</div>" + "".join(f"<div style=\"font-size:11px;line-height:18px;color:#374151\">{esc_(r)}</div>" for r in rows)
    cells.append(f'<mxCell id="s-keys" value="{esc_(label)}" style="rounded=0;whiteSpace=wrap;html=1;fontFamily=Inter;fillColor=#FAFAFA;strokeColor=#D1D5DB;align=left;verticalAlign=top;spacingLeft=12;spacingTop=6;" vertex="1" parent="1"><mxGeometry x="{kx}" y="{KY}" width="{kw}" height="{KH}" as="geometry"/></mxCell>')
    svg.append(f'<rect x="{kx}" y="{KY}" width="{kw}" height="{KH}" fill="#FAFAFA" stroke="#D1D5DB"/>')
    svg.append(f'<text x="{kx + 12}" y="{KY + 26}" font-size="13" font-weight="700" fill="{INK}">Shared ids across stores</text>')
    half = (len(rows) + 1) // 2
    for i, r in enumerate(rows):
        cx = kx + 12 + (0 if i < half else 850)
        cy = KY + 50 + 18 * (i % half)
        svg.append(f'<text x="{cx}" y="{cy}" font-size="11" fill="#374151">{esc_(r)}</text>')
    svg.append("</svg>")
    xml = (f'<diagram id="er-{page["key"]}" name="{esc_(page["title"])}"><mxGraphModel dx="1600" dy="900" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="{W}" pageHeight="{H}" background="#FFFFFF" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>'
           + "".join(cells) + "</root></mxGraphModel></diagram>")
    return page, xml, "\n".join(svg), (W, H)

diagrams = []
report = []
for pi, page in enumerate(PAGES, start=1):
    boxes, edges = route(page)
    xml, size = drawio_page(pi, page, boxes, edges)
    diagrams.append(xml)
    if HAS_RSVG:
        svg = svg_page(page, boxes, edges, size)
        sp = OUT / "png" / f"{page['key']}.svg"
        sp.write_text(svg)
        subprocess.run(["rsvg-convert", "-z", "2", "-o", str(OUT / "png" / f"nephos-er-{page['key']}.png"), str(sp)], check=True)
        sp.unlink()
    report.append(f"{page['key']}: {len(boxes)} boxes, {len(edges)} lines, {size[0]:.0f}x{size[1]:.0f}")
page, xml, svg, size = store_map()
diagrams.append(xml)
if HAS_RSVG:
    sp = OUT / "png" / "s.svg"
    sp.write_text(svg)
    subprocess.run(["rsvg-convert", "-z", "2", "-o", str(OUT / "png" / f"nephos-er-{page['key']}.png"), str(sp)], check=True)
    sp.unlink()
else:
    report.append("(skipped PNGs: rsvg-convert not found; run `brew install librsvg` to render PNGs)")
report.append(f"{page['key']}: store map {size[0]}x{size[1]}")
(OUT / "nephos-er.drawio").write_text('<mxfile host="Electron" agent="nephos-er" version="24.7.17">' + "".join(diagrams) + "</mxfile>")
print("\n".join(report))
