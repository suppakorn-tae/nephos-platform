// Mounts the S12 → S23 handoff and records the dashboard owner's intents.
import { Bell, Camera, ChevronDown, CircleHelp, HardDrive, LayoutGrid, Menu, Search, ShieldCheck } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { VolumeDelete, type DeleteVolumeRequest } from "../../app/project/volumes/volume-delete";
import { VolumeDeletion, type VolumeDeletionState } from "../../app/project/volumes/volume-deletion";
import { VolumesView, type VolumeListRow } from "../../app/project/volumes/volumes-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import type { GetOperationInput } from "../../data/contract";
import "../../app/account/services-menu.css";
import "./orbs-loading.css";
import "./volume-deletion.css";

type Ready = Extract<Parameters<typeof VolumesView>[0]["state"], { kind: "ready" }>;
type FixtureData = {
  projectId: string;
  projectName: string;
  rows: VolumeListRow[];
  accepted: NonNullable<VolumeDeletionState["operation"]>;
  resume?: boolean;
  canDelete: boolean;
  canViewOperation: boolean;
};

declare global {
  var s23Data: FixtureData;
  var s23Deletes: DeleteVolumeRequest[];
  var s23Views: GetOperationInput[];
}

function Fixture({ projectId, projectName, rows, accepted, resume, canDelete, canViewOperation }: FixtureData) {
  const [review, setReview] = useState<VolumeListRow>();
  const [open, setOpen] = useState(Boolean(resume));
  const [query, setQuery] = useState<Ready["query"]>({ q: "", attachment: "", node: "", order_by: "name desc", page_size: 25 });
  const [selected, setSelected] = useState<string[]>([]);
  const returnFocus = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const narrow = matchMedia("(width < 48rem)").matches;
  const filtered = rows.filter(row => row.name.includes(query.q)
    && (!query.attachment || row.attachment === query.attachment) && (!query.node || row.node.id === query.node));

  return <div className="s23-fixture"><AppShell menuPlacement="rail" menu={!narrow && <NavRail label="Storage navigation"
    flyout={{ service: { label: "Volume", icon: <span className="services-menu-icon" data-service="volumes" aria-hidden="true" /> },
      canPin: false, footerGroup: "Project" }}
    onActivate={(_, event) => event.preventDefault()} items={[
      { id: "volumes", label: "Volumes", href: "#volumes", current: "page", group: "Storage", icon: <HardDrive size={16} /> },
      { id: "snapshots", label: "Snapshots", href: "#snapshots", group: "Storage", icon: <Camera size={16} /> },
      { id: "settings", label: "Project settings", href: "#settings", group: "Project", icon: <ShieldCheck size={16} /> },
    ]} />}
    services={!narrow && <><Button className="t7-shell-control" aria-label="Menu"><Menu size={14} /></Button>
      <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button></>}
    project={<Button className="t7-shell-control s23-project">
      <span className="nav-rail-project-mark">{projectName[0].toUpperCase()}</span> {projectName}
      {!narrow && <><span>Model training</span><ChevronDown size={12} /></>}
    </Button>}
    search={!narrow && <div className="s23-search">
      <Search size={14} aria-hidden="true" />
      <Input className="t7-shell-search" aria-label="Search resources, services and docs"
        placeholder="Search resources, services and docs" readOnly />
      <kbd>/</kbd>
    </div>}
    cluster={!narrow && <span className="t7-shell-cluster s23-cluster">1 node down</span>}
    notifications={!narrow && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!narrow && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<><Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>
      {!narrow && <ChevronDown size={12} aria-hidden="true" />}</>}>
    <VolumesView projectId={projectId} projectName={projectName} headingRef={heading} state={{
      kind: "ready", result: { items: filtered, total_size: filtered.length }, query,
      nodes: [...new Map(rows.map(row => [row.node.id, row.node])).values()],
      pageNumber: 1, offset: 0, selectedIds: selected, hiddenColumns: [], canCreate: canDelete,
      allowedActions: () => canDelete ? ["edit", "grow", "attach", "deleteVolume"] : [],
      onQueryChange: setQuery, onSelectionChange: setSelected, onColumnChange: () => {}, onPage: () => {},
    }} onAction={action => {
      if (action.kind === "reviewDelete") {
        const row = rows.find(row => row.id === action.volumeId);
        if (!row) return;

        // The menu restores focus to its trigger after this callback returns.
        const label = CSS.escape(`More actions for ${row.name}`);
        const trigger = document.querySelector<HTMLButtonElement>(`#fixture button[aria-label="${label}"]`);
        returnFocus.current = trigger?.isConnected ? trigger : heading.current;
        setReview(row);
      }
    }} />
    {review && <VolumeDelete projectId={projectId} volume={review} canDelete={canDelete}
      onCancel={() => setReview(undefined)} onDelete={intent => {
        globalThis.s23Deletes.push(intent);
        setReview(undefined);
        setOpen(true);
      }} />}
    {open && <VolumeDeletion returnFocus={resume ? heading : returnFocus} onClose={() => setOpen(false)}
      state={canViewOperation ? {
        operation: accepted,
        onViewOperation: input => globalThis.s23Views.push(input),
      } : {}} />}
  </AppShell></div>;
}

globalThis.s23Deletes = [];
globalThis.s23Views = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s23Data} />);
