// A fixture owner mounts T11 around an Orb list and supplies observed access and action permissions.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { AppShell } from "../../components/app-shell";
import { NoPermission, PermissionAction } from "../../components/feedback/no-permission";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { StatusBadge } from "../../components/ui/status-badge";
import "../../app/dashboard.css";

type Result = "viewer" | "member" | "denied";
type Row = [name: string, status: "Running" | "Unknown" | "Stopped" | "Failed", image: string,
  size: string, privateIp: string, publicIp: string, node: string, created: string];

declare global {
  var fixture: { project: string; result: Result; rows: Row[]; exitLabel: string; instruction: string };
  var commands: string[];
}

const headings = ["Name", "Status", "Image", "Size", "Private IP", "Pseudo public IP", "Node", "Created"];
const statusTone = { Running: "success", Unknown: "warning", Stopped: "neutral", Failed: "error" } as const;
const serviceIcon = (id: string) => <span className="services-menu-icon" data-service={id} aria-hidden="true" />;
const navItems = serviceCatalogue.filter(({ id }) => ["orbs", "volumes", "vpc"].includes(id))
  .map(({ id, label, href, group }) => ({ id, label, href, group, icon: serviceIcon(id),
    current: id === "orbs" ? "page" as const : undefined }));

function OrbFixture() {
  const [result, setResult] = useState<Result>();
  const [surface, setSurface] = useState("Orbs");
  const [query, setQuery] = useState("");
  const destination = useRef<HTMLHeadingElement>(null);
  const { project, rows } = globalThis.fixture;
  const matches = rows.filter(row => row.some(value => value.toLowerCase().includes(query.toLowerCase())));
  const open = () => setResult(globalThis.fixture.result);
  const exit = () => {
    setResult(undefined);
    setSurface("Projects");
    destination.current?.focus();
  };
  const shellMenu = <NavRail items={navItems} label="Project navigation" onActivate={(_, event) => {
    event.preventDefault();
    open();
  }} />;

  return <AppShell menuPlacement="rail" menu={matchMedia("(min-width: 48rem)").matches && shellMenu}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={open} onToggleFavorite={() => {}} />}
    project={<span>{project}</span>}>
    <main className="t11-fixture">
      <p className="t11-crumb">{project} › {surface}</p>
      <h1 ref={destination} tabIndex={-1}>{surface === "Orbs" && serviceIcon("orbs")}{surface}
        {result && result !== "denied" && <small>({rows.length})</small>}
      </h1>
      {result ? <NoPermission access={result === "denied"
        ? { kind: "denied", instruction: globalThis.fixture.instruction, requestId: "t11-fixture-request",
          exit: { label: globalThis.fixture.exitLabel, onExit: exit } }
        : result === "viewer"
          ? { kind: "read-only", notice: `You’re a viewer in ${project}. You can see everything but change nothing.` }
          : { kind: "allowed" }}>
        <section className="t11-list" aria-label="Orb list">
          <div className="t11-actions">
            <Button onClick={open} aria-label="Refresh Orbs"><span aria-hidden="true">↻</span></Button>
            <PermissionAction permission={{ allowed: false, reason: `Only owners can run these actions in ${project}.` }}>
              Actions <span aria-hidden="true">⌄</span>
            </PermissionAction>
            <PermissionAction variant="primary" permission={result === "member"
              ? { allowed: true, onAction: () => { globalThis.commands.push("open-create"); } }
              : { allowed: false, reason: `Only owners and members can create Orbs. Ask an owner of ${project}.` }}>
              <span aria-hidden="true">+ </span>Create Orb
            </PermissionAction>
          </div>
          <div className="t11-filters">
            <input className="form-field-control" type="search" aria-label="Filter by name, IP or label"
              placeholder="Filter by name, IP or label" value={query} onChange={event => setQuery(event.target.value)} />
            <select className="form-field-control" aria-label="Status"><option>Status</option></select>
            <select className="form-field-control" aria-label="Node"><option>Node</option></select>
          </div>
          <table aria-label="Orbs">
            <thead><tr>{headings.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{matches.map(([name, status, ...values]) => <tr key={name}>
              <th scope="row" data-label="Name"><a href={`#${name}`}>{name}</a></th>
              <td data-label="Status"><StatusBadge variant={statusTone[status]}>{status}</StatusBadge></td>
              {values.map((value, index) => <td key={headings[index + 2]} data-label={headings[index + 2]}>{value}</td>)}
            </tr>)}</tbody>
          </table>
          <footer className="t11-footer">
            <label>Rows per page <select className="form-field-control"><option>25</option></select></label>
            <span>{matches.length ? `1–${matches.length}` : 0} of {rows.length}</span>
          </footer>
        </section>
      </NoPermission> : <Button onClick={() => { setSurface("Orbs"); open(); }}>Open Orbs</Button>}
    </main>
  </AppShell>;
}

globalThis.commands = [];
createRoot(document.getElementById("fixture")!).render(<OrbFixture />);
