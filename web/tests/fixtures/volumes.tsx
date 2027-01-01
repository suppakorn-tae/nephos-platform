// Exercises the view with a test owner for project navigation, scoped reads and action intents.
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { Camera, HardDrive, LayoutGrid } from "lucide-react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { VolumesView, type VolumeListRow } from "../../app/project/volumes/volumes-view";
import { AppShell } from "../../components/app-shell";
import { NavRail, type NavRailItem } from "../../components/nav-rail";
import { Input } from "../../components/ui/input";

type View = ComponentProps<typeof VolumesView>;
type Ready = Extract<View["state"], { kind: "ready" }>;
type Mode = "ready" | "error" | "denied";
type Data = {
  projectId: string;
  projectName: string;
  rows: VolumeListRow[];
  canWrite: boolean;
  allowedByVolume?: Partial<Record<string, ReturnType<Ready["allowedActions"]>>>;
  pageSize: number;
  orderBy: Ready["query"]["order_by"];
  mode: Mode;
};

declare global {
  var s1Fixture: Data;
  var s1Events: unknown[];
}

function Fixture() {
  const data = globalThis.s1Fixture;
  const { projectId, projectName } = data;
  const [mode, setMode] = useState<Mode | undefined>(() => location.pathname === "/project/volumes/" ? data.mode : undefined);
  const [query, setQuery] = useState<Ready["query"]>({ q: "", attachment: "", node: "", order_by: data.orderBy, page_size: data.pageSize });
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [hidden, setHidden] = useState<Ready["hiddenColumns"]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const entry = useRef<HTMLAnchorElement>(null);
  const open = mode !== undefined;

  useLayoutEffect(() => {
    if (open) heading.current?.focus();
    else entry.current?.focus();
  }, [open]);

  function read() {
    globalThis.s1Events.push({ kind: "listVolumes", projectId });
    setMode(data.mode);
  }

  function enter() {
    history.replaceState(null, "", `/project/volumes/?project=${encodeURIComponent(projectId)}`);
    read();
  }

  const onAction: View["onAction"] = action => {
    globalThis.s1Events.push(action);
    if (action.kind === "refresh") read();
    if (action.kind === "exit") {
      history.replaceState(null, "", "/project/overview/");
      setMode(undefined);
    }
  };

  const rows = data.rows.filter(row =>
    (!query.attachment || row.attachment === query.attachment) && (!query.node || row.node.id === query.node) &&
    [row.name, row.attached_to?.name].some(name => name?.toLowerCase().includes(query.q.toLowerCase())));
  if (query.order_by !== data.orderBy) {
    rows.sort((a, b) => query.order_by === "name" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name));
  }
  const end = offset + query.page_size;
  const nodes = [...new Map(data.rows.map(row => [row.node.id, row.node])).values()];
  const ready: Ready = {
    kind: "ready",
    result: { items: rows.slice(offset, end), total_size: rows.length, next_page_token: end < rows.length ? String(end) : null },
    query, nodes, offset, pageNumber: offset / query.page_size + 1,
    previousPageToken: offset > 0 ? String(offset - query.page_size) : undefined,
    selectedIds: selected, hiddenColumns: hidden, canCreate: data.canWrite,
    allowedActions: row => data.allowedByVolume?.[row.id] ?? (data.canWrite ? ["edit", "grow", "attach", "deleteVolume"] : []),
    onQueryChange: next => { globalThis.s1Events.push(next); setQuery(next); setOffset(0); },
    onPage: token => { globalThis.s1Events.push({ kind: "page", token }); setOffset(Number(token)); },
    onSelectionChange: setSelected,
    onColumnChange: (column, visible) => setHidden(previous =>
      visible ? previous.filter(key => key !== column) : [...previous, column]),
  };
  const state: View["state"] = mode === "error"
    ? { kind: "error", instruction: "Try reading volumes again.", requestId: "s1-list-failed" }
    : mode === "denied" ? { kind: "denied", instruction: "Ask a project owner to restore access." }
    : ready;

  const items: NavRailItem[] = [
    { id: "volumes", label: "Volumes", href: "/project/volumes/", icon: <HardDrive size={16} />,
      group: "Storage", current: open ? "page" : undefined },
    { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, group: "Storage" },
    { id: "overview", label: "Project overview", href: "/project/overview/", icon: <LayoutGrid size={16} />, group: "Project" },
  ];

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Storage navigation" items={items} onActivate={(item, event) => {
      event.preventDefault();
      if (item.id === "volumes") {
        entry.current = event.currentTarget;
        enter();
      } else if (item.id === "overview") onAction({ kind: "exit", projectId });
    }} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={(id, event) => { if (id === "volumes") { event?.preventDefault(); enter(); } }} onToggleFavorite={() => {}} />}
    project={<span>{projectName}</span>}
    search={<Input className="form-field-control" aria-label="Search console" placeholder="Search resources, services and docs" />}
  >
    {open ? <VolumesView projectName={projectName} projectId={projectId} state={state} onAction={onAction} headingRef={heading} />
      : <main className="route-shell"><h1>Project overview</h1></main>}
  </AppShell>;
}

globalThis.s1Events = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
