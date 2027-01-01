import { Bell, CircleHelp, HardDrive, Layers, LayoutGrid, Server } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { OrbStatusFilter } from "../../app/project/orbs/orb-status-filter";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import "./orbs-loading.css";

type Frame = ComponentProps<typeof OrbStatusFilter>;
type FixtureData = Pick<Frame, "projectName" | "request" | "nodeSummary"> & {
  items: Frame["c1"]["page"]["items"];
  member: boolean;
  allowedByOrb?: NonNullable<Frame["rowActions"]>["allowedByOrb"];
  nodesDown: number;
  initials: string;
};

declare global {
  var c4Data: FixtureData;
  var c4Intents: unknown[];
}

function Fixture({ projectName, request: initial, nodeSummary, items, member, allowedByOrb, nodesDown, initials }: FixtureData) {
  const [request, setRequest] = useState(initial);
  const [selectedIds, setSelection] = useState<Frame["c1"]["selectedIds"]>([]);
  const [hiddenColumns, setColumns] = useState<Frame["c1"]["hiddenColumns"]>([]);
  const narrow = matchMedia("(width < 48rem)").matches;
  const filtered = items.filter(orb => (!request.state?.length || request.state.includes(orb.state))
    && (!request.node || orb.home_node.id === request.node)
    && (!request.q || orb.name.includes(request.q)));

  function report(action: string, value: unknown) {
    globalThis.c4Intents.push([action, value]);
  }

  return <AppShell menuPlacement="rail" menu={!narrow && <NavRail label="Compute" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", icon: <Server size={16} />, group: "Compute", current: "page" },
    { id: "images", label: "Images", href: "#images", icon: <Layers size={16} />, group: "Compute" },
    { id: "devices", label: "Devices", href: "#devices", icon: <HardDrive size={16} />, group: "Compute" },
  ]} onActivate={(_item, event) => event.preventDefault()}
    flyout={{ service: { label: "Compute", icon: <span className="services-menu-icon" data-service="orbs" /> } }} />}
    services={!narrow && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!narrow && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!narrow && !!nodesDown && <span className="t7-shell-cluster">{nodesDown} {nodesDown === 1 ? "node" : "nodes"} down</span>}
    notifications={!narrow && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!narrow && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">{initials}</Button>}>
    <OrbStatusFilter projectName={projectName} request={request} nodeSummary={nodeSummary}
      onBackToProject={project => report("back", project)}
      onCreateOrb={member ? project => report("create", project) : undefined}
      onStatusOpenChange={open => report("status-menu", open)}
      onFilter={next => {
        report("listOrbs", next);
        setRequest(next);
        setSelection([]);
      }}
      rowActions={allowedByOrb && { allowedByOrb, onAction: target => report("row-action", target) }}
      c1={{
        page: { items: filtered, total_size: filtered.length },
        pageNumber: 1, offset: 0, pageSizes: [25, 50, 100], selectedIds, hiddenColumns,
        onColumnsChange: setColumns,
        onOpenOrb: target => report("open-orb", target),
        selection: member ? {
          onChange: ({ orbIds }) => setSelection(orbIds),
          onOpenActions: target => report("open-actions", target),
        } : undefined,
      }} />
  </AppShell>;
}

globalThis.c4Intents = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c4Data} />);
