// Mounts C35 from a test-only Orb Details owner and records its callbacks.
import { Server } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  OrbEditLabels, type OrbEditLabelsProps, type OrbLabelRow, type UpdateOrbLabels,
} from "../../app/project/orbs/orb-edit-labels";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orb-edit-labels.css";

type FixtureData = Pick<OrbEditLabelsProps, "target" | "labels"> & {
  name: string;
  projectName: string;
  details: Record<string, string>;
  draft?: OrbLabelRow[];
  ifMatch: string;
  canEdit: boolean;
  stale?: boolean;
};

declare global {
  var c35Data: FixtureData;
  var c35Actions: (
    ["edit" | "cancel", OrbEditLabelsProps["target"]] | ["updateOrb", UpdateOrbLabels]
  )[];
}

function Fixture({ target, labels, name, projectName, details, draft, ifMatch, canEdit, stale }: FixtureData) {
  const desktop = matchMedia("(width >= 48rem)").matches;
  const [rows, setRows] = useState<(OrbLabelRow & { id: string })[]>();
  const [failure, setFailure] = useState<string>();
  const edit = rows && {
    rows, ifMatch, failure,
    onChange: (id: string, row: OrbLabelRow) => {
      setRows(rows.map(previous => previous.id === id ? { id, ...row } : previous));
    },
    onSave: failure ? undefined : (request: UpdateOrbLabels) => {
      globalThis.c35Actions.push(["updateOrb", request]);
      if (stale) {
        setFailure("Labels changed since you opened the editor. Refresh the Orb and review your draft before saving.");
      } else {
        setRows(undefined);
      }
    },
    onCancel: (orb: OrbEditLabelsProps["target"]) => {
      globalThis.c35Actions.push(["cancel", orb]);
      setRows(undefined);
      setFailure(undefined);
    },
  };

  return <AppShell menuPlacement="rail"
    menu={desktop && <NavRail label="Compute" onActivate={(_, event) => event.preventDefault()} items={[
      { id: "orbs", href: "/project/orbs/", label: "Orbs", icon: <Server size={16} />, current: "page", group: "Compute" },
    ]} />}
    project={<Button className="c35-fixture-project">{projectName}</Button>}>
    <main className="c35-fixture">
      <nav aria-label="Breadcrumb">{projectName} › Orbs › {name}</nav>
      <header><h1>{name} <StatusBadge variant="success">Running</StatusBadge></h1></header>
      <div className="c35-fixture-tabs">
        {["Details", "Observability", "Console", "Disks", "Networking", "Snapshots", "Backups", "Activity"]
          .map(tab => <span key={tab}>{tab}</span>)}
      </div>
      <div className="c35-fixture-panels">
        <section>
          <div className="c35-fixture-tools">
            <h2>Details</h2>
            <OrbEditLabels target={target} labels={labels} edit={edit}
              onEdit={canEdit ? orb => {
                globalThis.c35Actions.push(["edit", orb]);
                const source = draft ?? Object.entries(labels).map(([key, value]) => ({ key, value }));
                setRows(source.map((row, index) => ({ ...row, id: String(index) })));
              } : undefined} />
          </div>
          <dl>
            {Object.entries(details).map(([label, value]) =>
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            <div><dt>Labels</dt><dd>{Object.entries(labels).map(([key, value]) =>
              <StatusBadge key={key} variant="neutral">{key}: {value}</StatusBadge>)}</dd></div>
          </dl>
        </section>
        {desktop && <section>
          <h2>Connect</h2>
          <code>ssh ubuntu@10.10.40.121</code>
        </section>}
      </div>
    </main>
  </AppShell>;
}

globalThis.c35Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c35Data} />);
