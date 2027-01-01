// Mounts O21 in a fixture policies view and handles its intents as the O6 owner would.
import { Bell, ChartLine } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import {
  BuiltInAlertActions, type BuiltInAlertCommand, type BuiltInAlertIntent,
} from "../../app/project/monitoring/built-in-alert-actions";
import { CustomAlertActions, type AlertPolicyRow } from "../../app/project/monitoring/custom-alert-actions";
import "./built-in-alert-actions.css";

type Policy = AlertPolicyRow & { condition: string; appliesTo: string; open: number };
type Props = {
  projectId: string;
  projectName: string;
  policies: Policy[];
  allowed: Record<string, BuiltInAlertCommand[]>;
};

declare global {
  var o21Data: Props;
  var o21Intents: BuiltInAlertIntent[];
}

function Fixture({ projectId, projectName, policies, allowed }: Props) {
  const [rows, setRows] = useState(policies);
  const [incidentPolicy, setIncidentPolicy] = useState<Policy>();
  const opener = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    if (incidentPolicy) heading.current?.focus();
    else if (opener.current?.isConnected) {
      opener.current.focus();
      opener.current = null;
    }
  }, [incidentPolicy]);

  function handleCommand(intent: BuiltInAlertIntent, trigger: HTMLButtonElement) {
    globalThis.o21Intents.push(intent);
    if (intent.command === "listIncidents") {
      opener.current = trigger;
      setIncidentPolicy(rows.find(row => row.id === intent.policyId));
    } else {
      setRows(rows.map(row => row.id === intent.policyId ? { ...row, enabled: intent.enabled } : row));
    }
  }

  return <AppShell project={<span>{projectName}</span>} menuPlacement="rail"
    menu={<NavRail label="Monitoring" onActivate={(_, event) => event.preventDefault()} items={[
      { id: "metrics", label: "Metrics", href: "#metrics", icon: <ChartLine />, group: "Monitoring" },
      { id: "alerts", label: "Alerts", href: "#alerts", icon: <Bell />, group: "Monitoring", current: "page" },
    ]} />}>
    <main className="o21-main" id="alerts">
      <div className="o21-breadcrumb">{projectName} › Monitoring › Alerts</div>
      <h1>Alerts</h1>
      <p>Problems in {projectName}. They ring the bell; other channels come later.</p>
      <div className="o21-tabs" aria-label="Alert views">
        <span data-active={!!incidentPolicy}>Incidents</span><span data-active={!incidentPolicy}>Policies</span>
      </div>
      <section className="o21-panel" aria-labelledby="o21-policies" hidden={!!incidentPolicy}>
        <header>
          <h2 id="o21-policies">Policies ({rows.length})</h2>
          <Input aria-label="Filter policies" placeholder="Filter policies" readOnly />
        </header>
        <div className="o21-columns" aria-hidden="true">
          <span>Policy</span><span>Condition</span><span>Applies to</span><span>Open</span><span>On</span>
        </div>
        <ul aria-label="Policies">
          {rows.map(policy => <li key={policy.id} data-policy={policy.id}>
            <strong>{policy.name}</strong><span>{policy.condition}</span><span>{policy.appliesTo}</span>
            <span className="o21-open">{policy.open}<span className="visually-hidden"> open incidents</span></span>
            <span className="o21-enabled" data-enabled={policy.enabled}>
              <span className="visually-hidden">Policy {policy.enabled ? "on" : "off"}</span>
            </span>
            <div className="o21-actions">
              <BuiltInAlertActions projectId={projectId} policy={policy}
                allowedCommands={allowed[policy.id] ?? []} onCommand={handleCommand} />
              <CustomAlertActions projectId={projectId} policy={policy}
                allowedCommands={["updateAlertPolicy", "previewAlertPolicy", "deleteAlertPolicy"]}
                onCommand={() => {}} />
            </div>
          </li>)}
        </ul>
        <footer>Rows per page　25 <span>{rows.length} policies</span></footer>
      </section>
      {incidentPolicy && <section className="o21-panel" aria-labelledby="o21-incidents">
        <header>
          <h2 id="o21-incidents" tabIndex={-1} ref={heading}>Incidents for {incidentPolicy.name}</h2>
          <Button onClick={() => setIncidentPolicy(undefined)}>Back to policies</Button>
        </header>
      </section>}
    </main>
  </AppShell>;
}

globalThis.o21Intents = [];
const root = document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture {...globalThis.o21Data} />);
