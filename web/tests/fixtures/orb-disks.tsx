// Drives the real C12 Disks entry with synthetic scoped reads and navigation callbacks.
import { Bell, CircleHelp, Database, Layers, LayoutGrid, Server } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbDetails, type GetOrbDetails } from "../../app/project/orbs/orb-details";
import type { OrbDisk, OrbDisksProps } from "../../app/project/orbs/orb-disks";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orbs-loading.css";

declare global {
  interface Window { c21Intent?: (action: string, input: object) => void }
}

const gib = 2 ** 30;
const reference = { id: "orb-dev", name: "dev-1", project_id: "project-ml", home_node: { id: "node-1", name: "forge-1" } };
const alternate = { id: "orb-archive", name: "archive-2", project_id: "project-ops", home_node: { id: "node-7", name: "forge-7" } };

function Fixture() {
  const query = new URLSearchParams(location.search);
  const viewer = query.has("viewer");
  const selection = query.has("alternate") ? alternate : reference;
  const target = { project: selection.project_id, orb: selection.id };
  const projectName = selection === reference ? "ml" : "ops";
  const pool = selection === reference ? { id: "pool-nvme", name: "nvme-thin" } : { id: "pool-archive", name: "archive-hdd" };
  const disk: OrbDisk = {
    id: "root", name: `${selection.name}-root`, project_id: target.project, attached_to: selection,
    kind: "root", state: "ready", attachment: "in_use", size_gib: 20,
    used_bytes: Math.round(12.4 * gib), usageFresh: true, pool, delete_with_workload: true, device_name: "vda", etag: '"root-v2"',
  };
  const data: OrbDisk = {
    ...disk, id: "data", name: `${selection.name}-data`, kind: "data", size_gib: 100,
    used_bytes: 18 * gib, device_name: "vdb", etag: '"data-v3"',
  };
  const items = selection === reference ? [disk, data] : [
    { ...disk, size_gib: 32, used_bytes: 3.125 * gib, delete_with_workload: false },
    { ...data, size_gib: 64, usageFresh: false, device_name: "vdc", etag: undefined },
    { ...data, id: "logs", name: "archive-2-logs", attached_to: undefined, used_bytes: null, usageFresh: true, device_name: null },
    { ...data, id: "other-orb", name: "unrelated-disk", attached_to: reference },
  ];
  const orb: GetOrbDetails = {
    ...selection, state: "running", millivcpu: 2000, ram_mib: 4096, volumes: items,
    etag: '"orb-v1"', created_at: "2026-12-02T17:00:00Z",
  };
  const [showDisks, setShowDisks] = useState(() => query.get("tab") === "disks");
  const compact = matchMedia("(width < 48rem)").matches;

  const record = (action: string, input: object) => window.c21Intent?.(action, input);
  function navigate(open: boolean) {
    const url = new URL(location.href);
    if (open) url.searchParams.set("tab", "disks");
    else url.searchParams.delete("tab");
    history.replaceState(null, "", url);
    setShowDisks(open);
  }

  const disks: OrbDisksProps = {
    target,
    listVolumes: query.has("denied") ? { kind: "error", problem: {
      type: "about:blank", title: "Forbidden", status: 403, code: "PERMISSION_DENIED", request_id: "c21-denied",
    } } : { kind: "ready", data: { items, total_size: items.length } },
    actions: query.has("denied") ? undefined : {
      openVolume: input => record("openVolume", input),
      ...(!viewer && {
        createVolume: input => record("createVolume", input),
        attachVolume: input => record("attachVolume", input),
        updateVolume: input => record("updateVolume", input),
        growVolume: input => record("growVolume", input),
        openSnapshots: input => record("openSnapshots", input),
      }),
    },
    onBackToDetails: scope => {
      record("details", scope);
      navigate(false);
    },
  };

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
    { id: "images", label: "Images", href: "#images", group: "Compute", icon: <Layers size={16} /> },
    { id: "devices", label: "Devices", href: "#devices", group: "Compute", icon: <Database size={16} /> },
  ]} flyout={{ service: { label: "Compute", icon: <span className="services-menu-icon" data-service="orbs" /> } }}
    onActivate={(_, event) => event.preventDefault()} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}{!compact && selection === reference && " · Model training"}</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Bell size={16} />} help={!compact && <CircleHelp size={16} />}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <main><OrbDetails target={target} projectName={projectName} state={{ orb }} disks={showDisks ? disks : undefined}
      actions={{
        tabs: { Disks: scope => {
          record("listVolumes", { project: scope.project, workload: scope.orb, attachment: "in_use" });
          navigate(true);
        } },
        power: viewer ? undefined : { stopOrb: () => {}, restartOrb: () => {} },
        more: { allowedActions: ["copy-id"], onAction: () => {} },
      }}
      onBackToOrbs={() => {}} /></main>
  </AppShell>;
}

const root = document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
