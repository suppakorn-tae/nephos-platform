import { ChevronDown, RotateCw, Server, Square } from "lucide-react";
import { createRoot } from "react-dom/client";
import { OrbConnectMenu, type OrbConnectMenuProps } from "../../app/project/orbs/orb-connect-menu";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orb-connect-menu.css";

type FixtureData = Pick<OrbConnectMenuProps, "scope" | "ssh"> & {
  projectName: string;
  orbName: string;
  details: Record<string, string>;
  canCopy: boolean;
  canWatchConsole: boolean;
  canDownload: boolean;
};

declare global {
  var c13Data: FixtureData;
  var c13Actions: Array<
    ["copySshCommand", string] |
    ["openConnect" | "openOrbConsole" | "getOrbSshConfig", OrbConnectMenuProps["scope"]]
  >;
}

function Fixture({ scope, ssh, projectName, orbName, details, canCopy, canWatchConsole, canDownload }: FixtureData) {
  const desktop = matchMedia("(width >= 48rem)").matches;
  return <AppShell menuPlacement="rail"
    menu={desktop && <NavRail label="Compute" onActivate={(_, event) => event.preventDefault()} items={[
      { id: "orbs", href: "/project/orbs/", label: "Orbs", icon: <Server size={16} />, current: "page", group: "Compute" },
    ]} />}
    project={<Button className="c13-fixture-project">{projectName}</Button>}>
    <main className="c13-fixture">
      <nav aria-label="Breadcrumb">{projectName} › Orbs › {orbName}</nav>
      <header>
        <h1>{orbName} <StatusBadge variant="success">Running</StatusBadge></h1>
        <div className="c13-fixture-tools">
          <OrbConnectMenu scope={scope} ssh={ssh}
            onOpen={target => globalThis.c13Actions.push(["openConnect", target])}
            onCopyCommand={canCopy ? command => globalThis.c13Actions.push(["copySshCommand", command]) : undefined}
            onOpenConsole={canWatchConsole ? target => globalThis.c13Actions.push(["openOrbConsole", target]) : undefined}
            onDownloadSshConfig={canDownload ? target => globalThis.c13Actions.push(["getOrbSshConfig", target]) : undefined} />
          {desktop && <>
            <Button disabled><Square size={12} aria-hidden="true" /> Stop</Button>
            <Button disabled><RotateCw size={14} aria-hidden="true" /> Restart</Button>
            <Button disabled>More <ChevronDown size={14} aria-hidden="true" /></Button>
          </>}
        </div>
      </header>
      <div className="c13-fixture-tabs">
        {["Details", "Observability", "Console", "Disks", "Networking", "Snapshots", "Backups", "Activity"]
          .map(tab => <span key={tab}>{tab}</span>)}
      </div>
      <div className="c13-fixture-panels">
        <section>
          <h2>Details</h2>
          <dl>{Object.entries(details).map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          )}</dl>
        </section>
        {ssh && <section>
          <h2>SSH</h2>
          <code>{ssh.command}</code>
        </section>}
      </div>
    </main>
  </AppShell>;
}

globalThis.c13Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c13Data} />);
