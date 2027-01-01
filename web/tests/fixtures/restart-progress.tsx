// Mounts C46 over the Orb list with synthetic acceptance and operation read-back.
import { Bell, CircleHelp, HardDrive, Layers, LayoutGrid, Server } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbsListFrame, type ListOrbsOutput } from "../../app/project/orbs/orbs-list";
import { OrbRestart, type OrbRestartIntent, type OrbRestartRequest } from "../../app/project/orbs/orb-restart";
import { RestartProgress, type RestartProgressState } from "../../app/project/orbs/restart-progress";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import type { GetOperationInput } from "../../data/contract";
import "./orbs-loading.css";

type FixtureData = {
  project: string;
  projectName: string;
  page: ListOrbsOutput;
  accepted: NonNullable<RestartProgressState["operation"]>;
  preconditions: Pick<OrbRestartRequest, "ifMatch" | "idempotencyKey">;
  canViewOperation: boolean;
  resume?: boolean;
};

declare global {
  var c46Data: FixtureData;
  var c46Actions: (OrbRestartRequest | GetOperationInput)[];
}

function Fixture({ project, projectName, page, accepted, preconditions, canViewOperation, resume = false }: FixtureData) {
  const [intent, setIntent] = useState<OrbRestartIntent>();
  const [open, setOpen] = useState(resume);
  const opener = useRef<HTMLElement>(null);
  const narrow = matchMedia("(width < 48rem)").matches;

  const progress: RestartProgressState = canViewOperation ? {
    operation: accepted,
    onViewOperation: input => globalThis.c46Actions.push(input),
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
        allowedByOrb: { [accepted.target.id]: ["restartOrb"] },
        onAction: action => {
          if (action.operation !== "restartOrb") return;
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setIntent({ ...action, operation: "restartOrb" });
        },
      }}
      c1={{
        page, nodes: [], pageNumber: 1, offset: 0, pageSizes: [25], selectedIds: [],
        hiddenColumns: [], onColumnsChange: () => {}, onOpenOrb: () => {},
        selection: { onChange: () => {}, onOpenActions: () => {} },
      }} />
    {intent && <OrbRestart intent={intent} name={accepted.target.name ?? accepted.target.id}
      availability={{ kind: "ready", ...preconditions }}
      onRestart={async request => {
        globalThis.c46Actions.push(request);
        setIntent(undefined);
        setOpen(true);
      }}
      onRestartError={error => { throw error; }}
      onDismiss={() => setIntent(undefined)}
      restoreFocus={() => opener.current?.focus()} />}
    {open && <RestartProgress state={progress} returnFocus={opener} onClose={() => setOpen(false)} />}
  </AppShell>;
}

globalThis.c46Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c46Data} />);
