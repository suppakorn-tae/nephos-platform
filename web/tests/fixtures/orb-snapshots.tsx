// Mounts C23 in the shared Orb Details shell with synthetic reads and recorded intents.
import { Bell, CircleHelp, LayoutGrid, Server } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbDetails, type GetOrbDetails } from "../../app/project/orbs/orb-details";
import type { OrbSnapshotsProps } from "../../app/project/orbs/orb-snapshots";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Role } from "../../data/contract";
import "./orbs-loading.css";

type FixtureData = {
  orb: GetOrbDetails;
  project: string;
  projectLabel: string;
  role: Role;
  page: OrbSnapshotsProps["page"];
  initialName: string;
  idempotencyKey: string;
  blockedReason?: string;
  failure?: string;
};

declare global {
  var c23Data: FixtureData;
  var c23Actions: unknown[][];
}

function Fixture({ orb, project, projectLabel, role, page, initialName, idempotencyKey, blockedReason, failure }: FixtureData) {
  const [tab, setTab] = useState<"details" | "snapshots">("snapshots");
  const [open, setOpen] = useState(false);
  const [pageSize, setPageSize] = useState(25);
  const [nameOrder, setNameOrder] = useState<NonNullable<OrbSnapshotsProps["nameOrder"]>>("name");
  const [error, setError] = useState<string>();
  const target = { project: orb.project_id, orb: orb.id };
  const compact = matchMedia("(width < 48rem)").matches;
  const record = (event: string, input: unknown) => globalThis.c23Actions.push([event, input]);
  const allowed = role !== "viewer";

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute"
    onActivate={(_, event) => event.preventDefault()}
    items={[{ id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" }]} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} />Services</Button>}
    project={<Button className="t7-shell-control">{projectLabel}</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Bell size={16} />} help={!compact && <CircleHelp size={16} />}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <main>
      <OrbDetails target={target} state={{ orb }} projectName={project} onBackToOrbs={() => {}}
        actions={{ tabs: { Snapshots: () => setTab("snapshots") },
          power: allowed ? { stopOrb: () => {}, restartOrb: () => {} } : undefined }}
        snapshots={tab === "snapshots" ? {
          target, page: { ...page, items: nameOrder === "name" ? page.items : [...page.items].reverse() },
          pageSize, pageNumber: 1, offset: 0, nameOrder,
          onBackToDetails: () => setTab("details"),
          onPageSize: size => {
            setPageSize(size);
            record("listSnapshots", { project: target.project, workload: target.orb, page_size: size, order_by: nameOrder });
          },
          onNameOrder: order => {
            setNameOrder(order);
            record("listSnapshots", { project: target.project, workload: target.orb, page_size: pageSize, order_by: order });
          },
          actions: allowed ? {
            rollback: row => record("rollback", row.id),
            "create-volume": row => record("create-volume", row.id),
            delete: row => record("delete", row.id),
          } : undefined,
          review: allowed ? {
            open, initialName, idempotencyKey, blockedReason, failure: error,
            onOpenChange: next => {
              setOpen(next);
              setError(undefined);
            },
            onTake: request => {
              record("takeOrbSnapshot", request);
              if (failure) setError(failure);
              else setOpen(false);
            },
          } : undefined,
        } : undefined} />
    </main>
  </AppShell>;
}

globalThis.c23Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c23Data} />);
