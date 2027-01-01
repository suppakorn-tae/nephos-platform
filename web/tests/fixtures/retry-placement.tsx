// Mounts C38 from the C31 failed-Orb retry entries with synthetic reads and action callbacks.
import { Bell, CircleHelp, Layers, LayoutGrid, Server } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbFailed, type OrbFailedProps } from "../../app/project/orbs/orb-failed";
import { RetryPlacement, type RetryPlacementProps } from "../../app/project/orbs/retry-placement";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orbs-loading.css";

type FixtureData = Omit<RetryPlacementProps, "returnFocus" | "onCancel" | "onRetry" | "pending" | "failure"> & {
  projectName: string;
  orb: OrbFailedProps["orb"];
  history: NonNullable<OrbFailedProps["history"]>;
  canRetry: boolean;
  reject?: string;
};

declare global {
  var c38Data: FixtureData;
  var c38Actions: unknown[][];
}

function Fixture({
  projectName, orb, history, sizes, previous, ifMatch, idempotencyKey, initialSizeId, canRetry, reject,
}: FixtureData) {
  const query = new URLSearchParams(location.search);
  const direct = query.has("direct");
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string>();
  const opener = useRef<HTMLElement>(null);
  const record = (action: string, input: unknown) => globalThis.c38Actions.push([action, input]);

  const retry: RetryPlacementProps["onRetry"] = canRetry ? request => {
    record("retryOrb", request);
    if (reject) setFailure(reject);
    else setOpen(false);
  } : undefined;

  const compact = matchMedia("(width < 48rem)").matches;
  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
    { id: "images", label: "Images", href: "#images", group: "Compute", icon: <Layers size={16} /> },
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
      {direct ? <section className="route-shell" aria-labelledby="c38-heading">
        <h1 id="c38-heading">{orb.name} <StatusBadge variant="error">Failed</StatusBadge></h1>
        <Button onClick={event => {
          opener.current = event.currentTarget;
          record("open", { project: orb.project_id, orb: orb.id });
          setOpen(true);
        }}>Open retry placement</Button>
      </section> : <OrbFailed projectName={projectName} orb={orb} history={history}
        onBackToOrbs={scope => {
          record("back", scope);
          window.history.replaceState(null, "", location.pathname + location.search);
        }}
        onRetryOrb={canRetry ? intent => {
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          record("open", intent);
          setOpen(true);
        } : undefined}
        more={{ allowedActions: ["copy-id"], onAction: record }} />}
      {open && <RetryPlacement project={orb.project_id} orb={orb} sizes={sizes} previous={previous}
        ifMatch={ifMatch} idempotencyKey={idempotencyKey} initialSizeId={initialSizeId}
        pending={query.has("pending")} returnFocus={opener} failure={failure} onRetry={retry}
        onCancel={target => {
          record("cancel", target);
          setOpen(false);
          setFailure(undefined);
        }} />}
    </main>
  </AppShell>;
}

globalThis.c38Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c38Data} />);
