// Mounts C45 over the Orb list with synthetic acceptance and operation read-back.
import { Bell, CircleHelp, HardDrive, Layers, LayoutGrid, Server } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbsListFrame, type ListOrbsOutput, type OrbRowAction } from "../../app/project/orbs/orbs-list";
import { StartProgress, type StartProgressState } from "../../app/project/orbs/start-progress";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import type { GetOperationInput, GetOperationOutput } from "../../data/contract";
import "./orbs-loading.css";

type FixtureData = {
  project: string;
  projectName: string;
  page: ListOrbsOutput;
  accepted: GetOperationOutput;
  canViewOperation: boolean;
  resume?: boolean;
};

declare global {
  var c45Data: FixtureData;
  var c45Actions: (OrbRowAction | GetOperationInput)[];
}

function Fixture({ project, projectName, page, accepted, canViewOperation, resume = false }: FixtureData) {
  const [open, setOpen] = useState(resume);
  const opener = useRef<HTMLElement>(null);
  const narrow = matchMedia("(width < 48rem)").matches;

  const progress: StartProgressState = canViewOperation ? {
    operation: accepted,
    onViewOperation: input => globalThis.c45Actions.push(input),
  } : {};

  return <AppShell menuPlacement="rail" menu={!narrow && <NavRail label="Compute"
    onActivate={(_, event) => event.preventDefault()} items={[
      { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
      { id: "images", label: "Images", href: "#images", group: "Compute", icon: <Layers size={16} /> },
      { id: "devices", label: "Devices", href: "#devices", group: "Compute", icon: <HardDrive size={16} /> },
    ]} />}
    services={!narrow && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!narrow && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!narrow && <span className="t7-shell-cluster">1 node down</span>}
    notifications={!narrow && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!narrow && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <OrbsListFrame projectName={projectName} request={{ project, page_size: 25 }}
      onBackToProject={() => {}} onCreateOrb={() => {}} onFilter={() => {}}
      rowActions={{
        allowedByOrb: { [accepted.target.id]: ["startOrb"] },
        onAction: action => {
          if (action.operation !== "startOrb") return;
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          globalThis.c45Actions.push(action);
          setOpen(true);
        },
      }}
      c1={{
        page, nodes: [], pageNumber: 1, offset: 0, pageSizes: [25], selectedIds: [],
        hiddenColumns: [], onColumnsChange: () => {}, onOpenOrb: () => {},
        selection: { onChange: () => {}, onOpenActions: () => {} },
      }} />
    {open && <StartProgress state={progress} returnFocus={opener} onClose={() => setOpen(false)} />}
  </AppShell>;
}

globalThis.c45Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c45Data} />);
