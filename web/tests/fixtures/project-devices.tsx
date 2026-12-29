// Mounts C33 from the Compute rail and supplies synthetic owner reads and action permissions.
import "../../app/dashboard.css";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { ProjectDevicesView } from "../../app/project/devices/devices-view";
import { AppShell } from "../../components/app-shell";
import { NavRail, type NavRailItem } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import type { Device } from "../../data/contract";

type State = ComponentProps<typeof ProjectDevicesView>["state"];
type Ready = Extract<State, { kind: "ready" }>;
type Result = "viewer" | "limited" | "loading" | "error" | "empty" | "denied";
type Fixture = { projectName: string; rows: Device[]; pageSize: number; result: Result };

declare global {
  var c33Fixture: Fixture;
  var c33Actions: [action: string, id: string][];
}

const columns = ["kind", "node", "usedBy", "status"] as const;
const icon = (id: string) => <span className="services-menu-icon" data-service={id} />;

function ComputeFixture() {
  const [result, setResult] = useState<Result>();
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<Ready["sort"]>("descending");
  const [visibleColumns, setColumns] = useState<Ready["visibleColumns"]>(columns);
  const [selectedId, setSelectedId] = useState<string>();
  const [number, setNumber] = useState(1);
  const { projectName, pageSize, rows } = globalThis.c33Fixture;
  const [size, setSize] = useState(pageSize);
  const heading = useRef<HTMLHeadingElement>(null);
  const entry = useRef<HTMLButtonElement>(null);
  const open = result !== undefined;
  const read = () => setResult(globalThis.c33Fixture.result);
  const exit = () => setResult(undefined);

  useLayoutEffect(() => {
    if (open) heading.current?.focus();
    else entry.current?.focus();
  }, [open]);

  const filtered = (result === "empty" ? [] : rows).filter(row =>
    [row.description, row.node.name, row.pci_address].some(value => value.toLowerCase().includes(filter.toLowerCase())));
  const ordered = filtered.toSorted((a, b) =>
    sort === "ascending" ? a.description.localeCompare(b.description) : b.description.localeCompare(a.description));
  const start = (number - 1) * size;
  const allowed = result === "viewer";
  const ready: Ready = {
    kind: "ready", rows: ordered.slice(start, start + size), total: ordered.length, filter, sort, visibleColumns, selectedId,
    cursor: {
      number, first: start + 1, last: Math.min(start + size, ordered.length), size, sizes: [2, 10, 25],
      previous: number > 1 ? () => setNumber(number - 1) : undefined,
      next: start + size < ordered.length ? () => setNumber(number + 1) : undefined,
    },
    onRefresh: read,
    onFilter: value => { setFilter(value); setNumber(1); },
    onSort: direction => { setSort(direction); setNumber(1); },
    onColumnChange: (column, visible) => setColumns(previous =>
      visible ? [...previous, column] : previous.filter(value => value !== column)),
    onPageSize: value => { setSize(value); setNumber(1); },
    onSelectDevice: allowed ? id => { setSelectedId(id); globalThis.c33Actions.push(["device", id]); } : undefined,
    onOpenOrb: allowed ? id => { globalThis.c33Actions.push(["orb", id]); } : undefined,
    onCopyId: allowed ? id => { globalThis.c33Actions.push(["copy", id]); } : undefined,
  };
  let state: State = ready;
  if (result === "loading") state = { kind: "loading" };
  if (result === "error") state = { kind: "error", instruction: "Try reading the project devices again.",
    requestId: "c33-test-read", onRetry: read };
  if (result === "denied") state = { kind: "denied", instruction: "Ask a project owner to restore access.",
    exit: { label: "Back to Orbs", onExit: exit } };

  const items: NavRailItem[] = [
    { id: "orbs", label: "Orbs", href: "/project/orbs/", icon: icon("orbs"), group: "Compute" },
    { id: "images", label: "Images", href: "/project/images/", icon: icon("volumes"), group: "Compute" },
    { id: "devices", label: "Devices", href: "/project/devices/", group: "Compute",
      icon: <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor">
        <rect x="2" y="4" width="16" height="11" rx="2" /><circle cx="8" cy="9.5" r="2.5" /><path d="M13 8h3m-3 3h3M5 15v3m4-3v3" />
      </svg>, current: open ? "page" : undefined },
  ];
  const compact = matchMedia("(max-width: 47.999rem)").matches;
  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute navigation" items={items}
      onActivate={(item, event) => { event.preventDefault(); if (item.id === "devices") read(); else exit(); }} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{projectName}</span>}
    search={!compact && <input className="form-field-control" aria-label="Search console"
      style={{ width: "100%", maxWidth: "30rem", minHeight: "var(--control-height)", paddingBlock: 0,
        color: "var(--header-text)", background: "var(--header-control)", borderColor: "var(--header-border)" }}
      placeholder="Search resources, services and docs" />}>
    {open ? <ProjectDevicesView projectName={projectName} state={state} onBackToOrbs={exit} headingRef={heading} />
      : <main className="route-shell"><h1>Orbs</h1><Button ref={entry} onClick={read}>Open Devices</Button></main>}
  </AppShell>;
}

globalThis.c33Actions = [];
createRoot(document.getElementById("fixture")!).render(<ComputeFixture />);
