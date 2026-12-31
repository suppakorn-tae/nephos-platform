// Mounts C3 through C1 selection and records review intents at the owner boundary.
import { Bell, CircleHelp, HardDrive, Layers, LayoutGrid, Server } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { OrbsListFrame } from "../../app/project/orbs/orbs-list";
import type { OrbBulkActionsState } from "../../app/project/orbs/orb-bulk-actions";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import "./orbs-loading.css";

type Frame = Extract<ComponentProps<typeof OrbsListFrame>, { c1: object }>;
type Data = Pick<Frame, "request" | "projectName"> & Pick<Frame["c1"], "page" | "nodes"> & {
  allowedByOrb?: NonNullable<Frame["rowActions"]>["allowedByOrb"];
  permissions?: Omit<OrbBulkActionsState, "onReview">;
};

declare global {
  var c3Data: Data;
  var c3Intents: unknown[];
  var c3Permissions: (permissions: Data["permissions"]) => void;
}

function Fixture({ request, projectName, page, nodes, allowedByOrb, permissions: initial }: Data) {
  const [selectedIds, setSelected] = useState<readonly string[]>([]);
  const [permissions, setPermissions] = useState(initial);
  globalThis.c3Permissions = setPermissions;
  const narrow = matchMedia("(width < 48rem)").matches;

  return <AppShell menuPlacement="rail" menu={!narrow && <NavRail label="Compute" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", icon: <Server size={16} />, group: "Compute", current: "page" },
    { id: "images", label: "Images", href: "#images", icon: <Layers size={16} />, group: "Compute" },
    { id: "devices", label: "Devices", href: "#devices", icon: <HardDrive size={16} />, group: "Compute" },
  ]} flyout={{ service: { label: "Compute", icon: <span className="services-menu-icon" data-service="orbs" /> } }}
    onActivate={(_, event) => event.preventDefault()} />}
    services={!narrow && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!narrow && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!narrow && <span className="t7-shell-cluster">1 node down</span>}
    notifications={!narrow && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!narrow && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <OrbsListFrame projectName={projectName} request={request}
      rowActions={allowedByOrb && { allowedByOrb, onAction: () => {} }}
      onBackToProject={() => {}} onFilter={() => {}} onCreateOrb={permissions?.canManage ? () => {} : undefined}
      c1={{
        page, nodes, selectedIds, pageNumber: 1, offset: 0, hiddenColumns: [], pageSizes: [25, 50, 100],
        onColumnsChange: () => {}, onOpenOrb: () => {},
        selection: {
          onChange: ({ orbIds }) => setSelected(orbIds),
          onOpenActions: target => globalThis.c3Intents.push(["open", target]),
        },
        c3: permissions && { ...permissions, onReview: action => globalThis.c3Intents.push(["review", action]) },
      }} />
  </AppShell>;
}

globalThis.c3Intents = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c3Data} />);
