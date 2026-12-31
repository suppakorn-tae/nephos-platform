// Mounts C26 from the existing More menu and records the Details owner's callbacks.
import { Server } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbMoreMenu } from "../../app/project/orbs/orb-more-menu";
import { OrbResize, type OrbResizeProps } from "../../app/project/orbs/orb-resize";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orb-resize.css";

type FixtureData = Omit<OrbResizeProps, "returnFocus" | "onCancel" | "onResize"> & {
  projectName: string;
  details: Record<string, string>;
  command: string;
  canEnter: boolean;
  canResize: boolean;
  reject?: string;
};

declare global {
  var c26Data: FixtureData;
  var c26Actions: unknown[][];
}

function Fixture({ projectName, details, command, canEnter, canResize, reject, ...resize }: FixtureData) {
  const { project, orb } = resize;
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string>();
  const menu = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  return <AppShell menuPlacement="rail"
    menu={matchMedia("(width >= 48rem)").matches && <NavRail label="Compute" onActivate={(_, event) => event.preventDefault()} items={[
      { id: "orbs", href: "/project/orbs/", label: "Orbs", icon: <Server size={16} />, current: "page", group: "Compute" },
    ]} />}
    project={<Button>{projectName}</Button>}>
    <main className="c26-fixture">
      <nav aria-label="Breadcrumb">{projectName} › Orbs › {orb.name}</nav>
      <header>
        <h1>{orb.name} <StatusBadge variant={resize.power === "running" ? "success" : "neutral"}>{resize.power}</StatusBadge></h1>
        <div ref={menu}>
          <OrbMoreMenu orb={orb} allowedActions={canEnter ? ["resize"] : []} onAction={(action, orbId) => {
            if (action !== "resize") return;
            opener.current = menu.current?.querySelector("button") ?? null;
            globalThis.c26Actions.push(["open", { project, orb: orbId }]);
            setOpen(true);
          }} />
        </div>
      </header>
      <nav className="c26-fixture-tabs" aria-label="Orb views">
        {["Details", "Observability", "Console", "Disks", "Networking", "Snapshots", "Backups", "Activity"]
          .map((tab, index) => <span key={tab} aria-current={index === 0 ? "page" : undefined}>{tab}</span>)}
      </nav>
      <div className="c26-fixture-panels">
        <section>
          <h2>Details</h2>
          <dl>{Object.entries(details).map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </section>
        <section><h2>Connect</h2><code>{command}</code></section>
      </div>
      {open && <OrbResize {...resize} returnFocus={opener} failure={failure}
        onCancel={target => {
          globalThis.c26Actions.push(["cancel", target]);
          setOpen(false);
          setFailure(undefined);
        }}
        onResize={canResize ? (request, mode) => {
          globalThis.c26Actions.push(["resizeOrb", request, mode]);
          if (reject && mode === "live") setFailure(reject);
          else setOpen(false);
        } : undefined} />}
    </main>
  </AppShell>;
}

globalThis.c26Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c26Data} />);
