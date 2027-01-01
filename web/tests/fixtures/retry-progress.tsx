// Mounts C48 over C31 with a synthetic accepted retry or operation read-back.
import { Bell, CircleHelp, Database, Layers, LayoutGrid, Server } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbFailed, type OrbFailedProps } from "../../app/project/orbs/orb-failed";
import { RetryProgress, type RetryProgressProps } from "../../app/project/orbs/retry-progress";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import type { GetOperationInput } from "../../data/contract";
import "./orbs-loading.css";

type FixtureData = Pick<OrbFailedProps, "projectName" | "orb" | "history"> & {
  operation?: RetryProgressProps["state"]["operation"];
  resume?: "current-size" | "smaller-size";
};

declare global {
  var c48Data: FixtureData;
  var c48Views: GetOperationInput[];
}

function Fixture({ projectName, orb, history, operation, resume }: FixtureData) {
  const [attempt, setAttempt] = useState(resume);
  const opener = useRef<HTMLElement>(null);
  const compact = matchMedia("(width < 48rem)").matches;
  const state: RetryProgressProps["state"] = operation
    ? { operation, onViewOperation: input => globalThis.c48Views.push(input) }
    : {};

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
    { id: "images", label: "Images", href: "#images", group: "Compute", icon: <Layers size={16} /> },
    { id: "devices", label: "Devices", href: "#devices", group: "Compute", icon: <Database size={16} /> },
  ]} flyout={{ service: { label: "Compute", icon: <span className="services-menu-icon" data-service="orbs" /> } }}
    onActivate={(_, event) => event.preventDefault()} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} />Services</Button>}
    project={<Button className="t7-shell-control">{projectName}{!compact && " · Model training"}</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Bell size={16} />} help={!compact && <CircleHelp size={16} />}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <main>
      <OrbFailed projectName={projectName} orb={orb} history={history} onBackToOrbs={() => {}}
        onRetryOrb={({ mode }) => {
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setAttempt(mode);
        }} />
      {attempt && <RetryProgress state={state} usesSmallerSize={attempt === "smaller-size"}
        returnFocus={opener} onClose={() => setAttempt(undefined)} />}
    </main>
  </AppShell>;
}

globalThis.c48Views = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c48Data} />);
