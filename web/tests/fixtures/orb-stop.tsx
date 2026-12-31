import { Server } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbStop, type OrbStopProps, type OrbStopRequest } from "../../app/project/orbs/orb-stop";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orb-edit-labels.css";

type Review = NonNullable<OrbStopProps["review"]>;
type Intent = OrbStopRequest["intent"];
type FixtureData = Pick<OrbStopProps, "orb"> & Pick<Review, "timeoutSeconds" | "ifMatch" | "idempotencyKey"> & {
  projectName: string;
  details: Record<string, string>;
  canStop: boolean;
  stale?: boolean;
};

declare global {
  var c25Data: FixtureData;
  var c25Events: (["review" | "dismiss", Intent] | ["stop", OrbStopRequest] | ["progress", string])[];
}

function Fixture({ orb, projectName, details, canStop, stale, ...preconditions }: FixtureData) {
  const [open, setOpen] = useState(false);
  const [force, setForce] = useState(false);
  const [failure, setFailure] = useState<string>();
  const review: Review | undefined = open ? {
    ...preconditions,
    force,
    onForceChange: setForce,
    failure,
    onDismiss: intent => {
      globalThis.c25Events.push(["dismiss", intent]);
      setOpen(false);
    },
    onConfirm: canStop && !failure ? async request => {
      globalThis.c25Events.push(["stop", request]);
      if (stale) throw new Error("The Orb changed. Refresh it before stopping.");
      globalThis.c25Events.push(["progress", "operation-stop"]);
      setOpen(false);
    } : undefined,
    onError: error => setFailure(String((error as Error).message)),
  } : undefined;

  return <AppShell menuPlacement="rail"
    menu={matchMedia("(width >= 48rem)").matches && <NavRail label="Compute" onActivate={(_, event) => event.preventDefault()} items={[
      { id: "orbs", href: "/project/orbs/", label: "Orbs", icon: <Server size={16} />, current: "page", group: "Compute" },
    ]} />}
    project={<Button className="c35-fixture-project">{projectName}</Button>}>
    <main className="c35-fixture">
      <nav aria-label="Breadcrumb">{projectName} › Orbs › {orb.name}</nav>
      <header className="c35-fixture-tools" style={{ gap: "var(--panel-gap)", flexWrap: "wrap" }}>
        <h1>{orb.name} <StatusBadge variant="success">Running</StatusBadge></h1>
        <OrbStop orb={orb} review={review} onReview={canStop ? intent => {
          globalThis.c25Events.push(["review", intent]);
          setForce(false);
          setFailure(undefined);
          setOpen(true);
        } : undefined} />
      </header>
      <div className="c35-fixture-tabs">
        {["Details", "Observability", "Console", "Disks", "Networking", "Snapshots", "Backups", "Activity"]
          .map(tab => <span key={tab}>{tab}</span>)}
      </div>
      <div className="c35-fixture-panels">
        <section>
          <h2>Details</h2>
          <dl>{Object.entries(details).map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </section>
      </div>
    </main>
  </AppShell>;
}

globalThis.c25Events = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c25Data} />);
