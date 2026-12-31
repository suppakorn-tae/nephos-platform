// Simulates the listOrbs owner so the browser can enter and leave T9 without a live API.
import { Bell, CircleHelp, Layers, LayoutGrid, Network, Server } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbsListFrame, type ListOrbsInput, type ListOrbsOutput } from "../../app/project/orbs/orbs-list";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import "./orbs-loading.css";

type Data = {
  projectName: string;
  request: ListOrbsInput;
  ready: ListOrbsOutput;
  miss: ListOrbsOutput;
  canCreate: boolean;
};

declare global {
  var t9Data: Data;
  var t9Actions: Array<["listOrbs", ListOrbsInput] | ["open-create", string]>;
}

function Fixture({ projectName, request: initial, ready, miss, canCreate }: Data) {
  const [request, setRequest] = useState(initial);
  const phone = matchMedia("(width < 48rem)").matches;
  function filter(next: ListOrbsInput) {
    globalThis.t9Actions.push(["listOrbs", next]);
    setRequest(next);
  }

  return <AppShell menuPlacement="rail" menu={!phone && <NavRail label="Compute"
    onActivate={(_, event) => event.preventDefault()} items={[
    { id: "orbs", label: "Orbs", href: "#orbs", icon: <Server size={16} />, current: "page", group: "Compute" },
    { id: "images", label: "Images", href: "#images", icon: <Layers size={16} />, group: "Compute" },
    { id: "devices", label: "Devices", href: "#devices", icon: <Network size={16} />, group: "Compute" },
  ]} flyout={{ service: { label: "Compute", icon: <span className="services-menu-icon" data-service="orbs" /> } }} />}
    services={!phone && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!phone && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!phone && <span className="t7-shell-cluster">1 node down</span>}
    notifications={!phone && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!phone && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <OrbsListFrame request={request} projectName={projectName} rowSlots={1}
      onBackToProject={() => {}} onFilter={filter}
      onCreateOrb={canCreate ? id => globalThis.t9Actions.push(["open-create", id]) : undefined}
      state={{ kind: "ready", page: request.q ? miss : ready, renderCells: orb => ({
        name: orb.name, status: orb.state, image: orb.image?.name, size: orb.size?.name,
        privateIp: orb.interface?.private_ip, publicIp: orb.interface?.public_ip?.address,
        node: orb.home_node.name, created: orb.created_at.slice(0, 10),
      }) }} />
  </AppShell>;
}

globalThis.t9Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.t9Data} />);
