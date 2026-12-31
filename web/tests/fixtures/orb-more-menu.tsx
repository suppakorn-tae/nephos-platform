// Mounts C14 in a synthetic Orb details toolbar using the shared console shell.
import { Bell, ChevronDown, CircleHelp, Layers, LayoutGrid, Network, RotateCw, Server, Square } from "lucide-react";
import { createRoot } from "react-dom/client";
import { OrbMoreMenu, type OrbMoreAction } from "../../app/project/orbs/orb-more-menu";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orbs-loading.css";
import "./orb-more-menu.css";

type Data = {
  project: string;
  orb: { id: string; name: string };
  state: "Running" | "Stopped";
  allowedActions: readonly OrbMoreAction[];
  image: string;
  node: string;
  host: string;
};

declare global {
  var c14Data: Data;
  var c14Events: Array<["open", boolean] | ["action", OrbMoreAction, string]>;
}

function Fixture({ project, orb, state, allowedActions, image, node, host }: Data) {
  const phone = matchMedia("(width < 48rem)").matches;
  return <AppShell menuPlacement="rail" menu={!phone && <NavRail label="Compute" onActivate={(_, event) => event.preventDefault()} items={[
    { id: "orbs", label: "Orbs", href: "#orbs", icon: <Server size={16} />, current: "page", group: "Compute" },
    { id: "images", label: "Images", href: "#images", icon: <Layers size={16} />, group: "Compute" },
    { id: "devices", label: "Devices", href: "#devices", icon: <Network size={16} />, group: "Compute" },
  ]} flyout={{ service: { label: "Compute", icon: <span className="services-menu-icon" data-service="orbs" /> } }} />}
    services={!phone && <Button className="t7-shell-control"><LayoutGrid size={14} />Services</Button>}
    project={<Button className="t7-shell-control">{project}</Button>}
    search={!phone && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    notifications={!phone && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!phone && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <main className="c14-fixture" id="orbs">
      <p className="c14-path">{project} › Orbs › {orb.name}</p>
      <div className="c14-toolbar">
        <div className="c14-heading">
          <h1>{orb.name}</h1>
          <StatusBadge variant={state === "Running" ? "success" : "neutral"}>{state}</StatusBadge>
        </div>
        <div className="c14-actions">
          <Button>Connect <ChevronDown size={14} /></Button>
          <Button><Square size={14} /> Stop</Button>
          <Button><RotateCw size={14} /> Restart</Button>
          <OrbMoreMenu orb={orb} allowedActions={allowedActions}
            onOpenChange={open => globalThis.c14Events.push(["open", open])}
            onAction={(action, id) => globalThis.c14Events.push(["action", action, id])} />
        </div>
      </div>
      <div className="c14-tabs">
        {["Details", "Observability", "Console", "Disks", "Networking", "Snapshots", "Backups", "Activity"].map(tab =>
          <span key={tab}>{tab}</span>)}
      </div>
      <div className="c14-panels">
        <section>
          <h2>Details</h2>
          <dl><dt>Image</dt><dd>{image}</dd><dt>Node</dt><dd>{node}</dd></dl>
        </section>
        <div className="c14-panels-side">
          <section><h2>Connect</h2><pre><code>ssh {host}</code></pre></section>
          <section><h2>Backups</h2><p>Off</p></section>
        </div>
      </div>
    </main>
  </AppShell>;
}

globalThis.c14Events = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c14Data} />);
