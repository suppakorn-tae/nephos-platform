// Mounts S22 from S2’s synthetic acceptance or a scoped operation read over the shared Volumes view.
import { Bell, Camera, CircleHelp, HardDrive, LayoutGrid } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CreateVolume, type CreateVolumeDraft, type CreateVolumeIntent, type PoolChoice,
} from "../../app/project/volumes/create-volume";
import { VolumeCreation } from "../../app/project/volumes/volume-creation";
import { VolumesView, type VolumeListRow } from "../../app/project/volumes/volumes-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import type { CreateResult, GetOperationInput, GetOperationOutput } from "../../data/contract";
import "./orbs-loading.css";

type Ready = Extract<Parameters<typeof VolumesView>[0]["state"], { kind: "ready" }>;
type VolumeCreateResult = CreateResult & { resource: Pick<VolumeListRow, "node"> };
type FixtureData = {
  projectId: string;
  projectName: string;
  rows: VolumeListRow[];
  draft: CreateVolumeDraft;
  pool: PoolChoice;
  accepted: VolumeCreateResult;
  observed?: GetOperationOutput;
  resume?: boolean;
  canCreate: boolean;
  canViewOperation: boolean;
};

declare global {
  var s22Data: FixtureData;
  var s22Creates: CreateVolumeIntent[];
  var s22Views: GetOperationInput[];
}

function Fixture({ projectId, projectName, rows, draft: initialDraft, pool, accepted, observed,
  resume, canCreate, canViewOperation }: FixtureData) {
  const [screen, setScreen] = useState<"list" | "draft" | "progress">(resume ? "progress" : "list");
  const [draft, setDraft] = useState(initialDraft);
  const [query, setQuery] = useState<Ready["query"]>({ q: "", attachment: "", node: "", order_by: "name desc", page_size: 25 });
  const [selected, setSelected] = useState<string[]>([]);
  const returnFocus = useRef<HTMLElement>(null);
  const narrow = matchMedia("(width < 48rem)").matches;
  const filteredRows = rows.filter(row => row.name.includes(query.q));

  return <AppShell menuPlacement="rail" menu={!narrow && <NavRail label="Storage navigation"
    onActivate={(_, event) => event.preventDefault()} items={[
      { id: "volumes", label: "Volumes", href: "#volumes", current: "page", group: "Storage", icon: <HardDrive size={16} /> },
      { id: "snapshots", label: "Snapshots", href: "#snapshots", group: "Storage", icon: <Camera size={16} /> },
    ]} />}
    services={!narrow && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!narrow && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!narrow && <span className="t7-shell-cluster">1 node down</span>}
    notifications={!narrow && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!narrow && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <VolumesView projectId={projectId} projectName={projectName} state={{
      kind: "ready", result: { items: filteredRows, total_size: filteredRows.length }, query,
      nodes: [...new Map(rows.map(row => [row.node.id, row.node])).values()],
      pageNumber: 1, offset: 0, selectedIds: selected, hiddenColumns: [], canCreate,
      allowedActions: () => canCreate ? ["edit", "grow", "attach"] : [],
      onQueryChange: setQuery, onSelectionChange: setSelected, onColumnChange: () => {}, onPage: () => {},
    }} onAction={action => {
      if (action.kind !== "create" || !canCreate) return;
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setScreen("draft");
    }} />
    {screen === "draft" && <CreateVolume projectId={projectId} projectName={projectName}
      draft={draft} pools={[pool]} orbs={[]} diskUseAfterGib={1070} diskCapGib={null}
      canCreate={canCreate} onDraftChange={setDraft} onClose={() => setScreen("list")}
      onSubmit={intent => {
        globalThis.s22Creates.push(intent);
        setScreen("progress");
      }} />}
    {screen === "progress" && <VolumeCreation returnFocus={returnFocus} onClose={() => setScreen("list")}
      state={canViewOperation ? {
        operation: observed ?? accepted.operation,
        node: observed ? undefined : accepted.resource.node,
        onViewOperation: input => {
          globalThis.s22Views.push(input);
          setScreen("list");
        },
      } : {}} />}
  </AppShell>;
}

globalThis.s22Creates = [];
globalThis.s22Views = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s22Data} />);
