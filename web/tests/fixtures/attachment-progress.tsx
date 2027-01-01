// Mounts S24 over the Volumes list with synthetic acceptance and operation read-back.
import { Bell, Camera, CircleHelp, HardDrive, LayoutGrid } from "lucide-react";
import { useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { AttachmentProgress, type AttachProgressState } from "../../app/project/volumes/attachment-progress";
import { VolumesView, type VolumeListRow } from "../../app/project/volumes/volumes-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import type { GetOperationInput, GetOperationOutput } from "../../data/contract";
import "./orbs-loading.css";

type Ready = Extract<ComponentProps<typeof VolumesView>["state"], { kind: "ready" }>;
type VolumeAction = Parameters<ComponentProps<typeof VolumesView>["onAction"]>[0];

type FixtureData = {
  project: string;
  projectName: string;
  rows: VolumeListRow[];
  accepted: GetOperationOutput;
  orbName?: string;
  canViewOperation: boolean;
  resume?: boolean;
};

declare global {
  var s24Data: FixtureData;
  var s24Actions: (VolumeAction | GetOperationInput)[];
}

function Fixture({ project, projectName, rows, accepted, orbName, canViewOperation, resume = false }: FixtureData) {
  const [open, setOpen] = useState(resume);
  const [query, setQuery] = useState<Ready["query"]>({ q: "", attachment: "", node: "", order_by: "name desc", page_size: 25 });
  const [selected, setSelected] = useState<string[]>([]);
  const opener = useRef<HTMLElement>(null);
  const narrow = matchMedia("(width < 48rem)").matches;

  const progress: AttachProgressState = canViewOperation ? {
    operation: accepted,
    orbName,
    onViewOperation: input => globalThis.s24Actions.push(input),
  } : {};

  return <AppShell menuPlacement="rail" menu={!narrow && <NavRail label="Storage navigation"
    onActivate={(_, event) => event.preventDefault()} items={[
      { id: "volumes", label: "Volumes", href: "/project/volumes/", icon: <HardDrive size={16} />, current: "page", group: "Storage" },
      { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, group: "Storage" },
    ]} />}
    services={!narrow && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!narrow && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!narrow && <span className="t7-shell-cluster">1 node down</span>}
    notifications={!narrow && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!narrow && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <VolumesView projectName={projectName} projectId={project}
      state={{
        kind: "ready", result: { items: rows, total_size: rows.length },
        query, nodes: [...new Map(rows.map(row => [row.node.id, row.node])).values()],
        pageNumber: 1, offset: 0, selectedIds: selected, hiddenColumns: [],
        canCreate: true, allowedActions: () => ["edit", "grow", "attach"],
        onQueryChange: setQuery, onSelectionChange: setSelected, onColumnChange: () => {}, onPage: () => {},
      }}
      onAction={action => {
        if (action.kind !== "attach") return;
        opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        globalThis.s24Actions.push(action);
        setOpen(true);
      }} />
    {open && <AttachmentProgress state={progress} returnFocus={opener} onClose={() => setOpen(false)} />}
  </AppShell>;
}

globalThis.s24Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s24Data} />);
