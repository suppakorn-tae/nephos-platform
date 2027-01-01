// Mounts C24 through C12 and records the intents received by its fixture owner.
import { Bell, CircleHelp, LayoutGrid, Server } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import type { OrbActivityProps } from "../../app/project/orbs/orb-activity";
import { OrbDetails, type GetOrbDetails } from "../../app/project/orbs/orb-details";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orbs-loading.css";

type FixtureData = {
  orb: GetOrbDetails;
  projectName: string;
  filters: OrbActivityProps["filters"];
  read: OrbActivityProps["read"];
  recoveredRead?: OrbActivityProps["read"];
  pagination: OrbActivityProps["pagination"];
  timeZone: string;
  canOpen: boolean;
  canExport: boolean;
  canPower: boolean;
};

declare global {
  var c24Data: FixtureData;
  var c24Intents: unknown[][];
}

function Fixture(data: FixtureData) {
  const { orb, projectName, canOpen, canExport, canPower } = data;
  const target = { project: orb.project_id, orb: orb.id };
  const [active, setActive] = useState(new URLSearchParams(location.search).get("tab") === "activity");
  const [read, setRead] = useState(data.read);
  const [filters, setFilters] = useState(data.filters);
  const [size, setSize] = useState(data.pagination.size);
  const [hiddenColumns, setHiddenColumns] = useState<NonNullable<OrbActivityProps["hiddenColumns"]>>([]);
  const compact = matchMedia("(width < 48rem)").matches;

  function record(action: string, input: unknown) {
    globalThis.c24Intents.push([action, input]);
  }

  function selectTab(next: boolean) {
    const url = new URL(location.href);
    if (next) url.searchParams.set("tab", "activity");
    else url.searchParams.delete("tab");
    history.replaceState(null, "", url);
    setActive(next);
  }

  function readActivity(scope: typeof target, query: Record<string, unknown> = {}) {
    const { range, q } = filters;
    record("listAuditEvents", { project: scope.project, resource_type: "orb", resource_id: scope.orb,
      since: range?.since, until: range?.until, q, page_size: size, order_by: "at desc", ...query });
  }

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute"
    onActivate={(_, event) => event.preventDefault()}
    items={[{ id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" }]} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} />Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Bell size={16} />} help={!compact && <CircleHelp size={16} />}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <main>
      <OrbDetails target={target} state={{ orb }} projectName={projectName}
        onBackToOrbs={scope => record("orbs", scope)}
        actions={{
          tabs: canOpen ? { Activity: scope => { readActivity(scope); selectTab(true); } } : undefined,
          power: canPower ? { stopOrb: scope => record("stopOrb", scope), restartOrb: scope => record("restartOrb", scope) } : undefined,
        }}
        activity={active ? {
          target, read, filters, timeZone: data.timeZone, order: "descending",
          pagination: { ...data.pagination, size }, hiddenColumns,
          onBackToDetails: scope => { record("details", scope); selectTab(false); },
          onColumnsChange: setHiddenColumns,
          onFiltersChange: (scope, next) => {
            setFilters(next);
            readActivity(scope, { q: next.q, since: next.range?.since, until: next.range?.until });
          },
          onPageChange: (scope, token) => readActivity(scope, { page_token: token }),
          onPageSizeChange: (scope, value) => {
            setSize(value);
            readActivity(scope, { page_size: value });
          },
          onRetry: scope => {
            readActivity(scope);
            if (data.recoveredRead) setRead(data.recoveredRead);
          },
          onExport: canExport ? scope => record("export", scope) : undefined,
        } : undefined} />
    </main>
  </AppShell>;
}

globalThis.c24Intents = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c24Data} />);
