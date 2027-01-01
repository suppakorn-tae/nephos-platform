// Mounts C31 from the failed Orb entry with synthetic reads and action callbacks.
import { Bell, CircleHelp, Database, Layers, LayoutGrid, Server } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbFailed, type OrbFailedProps } from "../../app/project/orbs/orb-failed";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orbs-loading.css";

declare global {
  interface Window { c31Intent?: (action: string, input: object) => void }
}

const memberOrb: OrbFailedProps["orb"] = {
  id: "orb-ci", project_id: "project-ml", name: "ci-runner", state: "failed", etag: '"ci-v2"',
  state_message: "No node had 12 GiB of RAM free when Nephos placed it. Nothing was kept except the record.",
};

const viewerOrb: OrbFailedProps["orb"] = {
  id: "orb-render", project_id: "project-art", name: "render-worker", state: "failed", etag: '"art-v4"',
  state_message: "The image clone failed on atlas.",
};

const history: NonNullable<OrbFailedProps["history"]> = [
  { id: "headroom", at: "2026-11-10T03:12:01Z", step: "Placement",
    message: "Needed 6 vCPU, 12 GiB. Largest free: forge-2 with 9.25 vCPU, 9 GiB." },
  { id: "placement", at: "2026-11-10T03:12:01Z", step: "Placement",
    message: "No node fits. Nephos never queues an Orb, so it stopped here." },
];

function Fixture() {
  const query = new URLSearchParams(location.search);
  const viewer = query.has("viewer");
  const missing = query.has("missing");
  const orb = viewer ? viewerOrb : missing ? { ...memberOrb, state_message: null, etag: undefined } : memberOrb;
  const projectName = viewer ? "art" : "ml";
  const compact = matchMedia("(width < 48rem)").matches;
  const [selected, setSelected] = useState(location.hash === "#failure");
  const entry = useRef<HTMLButtonElement>(null);
  const record = (action: string, input: object) => window.c31Intent?.(action, input);
  const tabActions: OrbFailedProps["tabActions"] = {
    Activity: scope => record("Activity", scope),
    Console: scope => record("Console", scope),
  };

  useLayoutEffect(() => { if (!selected) entry.current?.focus(); }, [selected]);

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
    { id: "images", label: "Images", href: "#images", group: "Compute", icon: <Layers size={16} /> },
    { id: "devices", label: "Devices", href: "#devices", group: "Compute", icon: <Database size={16} /> },
  ]} flyout={{ service: { label: "Compute", icon: <span className="services-menu-icon" data-service="orbs" /> } }}
    onActivate={(_, event) => event.preventDefault()} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} />Services</Button>}
    project={<Button className="t7-shell-control">{projectName}{!compact && !viewer && " · Model training"}</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Bell size={16} />} help={!compact && <CircleHelp size={16} />}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <main>{selected ? <OrbFailed projectName={projectName} orb={orb}
      history={missing ? undefined : viewer
        ? [{ id: "image", at: "2026-12-15T09:41:32Z", step: "Image clone", message: "Image version is unavailable." }]
        : history}
      onBackToOrbs={scope => {
        record("back", scope);
        window.history.replaceState(null, "", location.pathname + location.search);
        setSelected(false);
      }}
      onRetryOrb={viewer ? undefined : intent => record("retryOrb", intent)}
      tabActions={tabActions}
      more={{ allowedActions: viewer ? [] : ["copy-id"], onAction: record }} />
      : <section className="route-shell" aria-labelledby="orbs-heading">
        <h1 id="orbs-heading">Orbs</h1>
        <p>{orb.name} <StatusBadge variant="error">Failed</StatusBadge></p>
        <Button ref={entry} onClick={() => {
          record("getOrb", { project: orb.project_id, orb: orb.id });
          window.history.replaceState(null, "", "#failure");
          setSelected(true);
        }}>View failure</Button>
      </section>}
    </main>
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
