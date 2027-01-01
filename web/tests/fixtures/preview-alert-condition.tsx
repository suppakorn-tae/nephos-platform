// The O6 fixture owner opens O23 from O20 and projects an authorized preview response.
import { Bell, ChartNoAxesColumn } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { CustomAlertActions, type CustomAlertIntent } from "../../app/project/monitoring/custom-alert-actions";
import {
  PreviewAlertCondition, type AlertConditionPreviewState, type PreviewCondition,
} from "../../app/project/monitoring/preview-alert-condition";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Input } from "../../components/ui/input";
import { referencePolicies } from "./custom-alert-actions";
import "./edit-alert-policy.css";

const summaries = [
  "CPU utilization > 80% for 15 min", "Any quota > 90% used", "Built in: a VPC range becomes reserved",
  "Built in: node stops answering", "Built in: a backup job fails", "Disk used > 90% for 30 min",
];
const targets = [
  "All Orbs in ml", "ml", "VPCs owned by ml", "Nodes running ml’s Orbs", "Orbs with backups", "train-data, db-1-data",
];

type Condition = PreviewCondition & { metric: string };

declare global {
  var observeConditionPreview: (intent: CustomAlertIntent & { condition: Condition }) => Promise<AlertConditionPreviewState>;
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const projectId = alternate ? "project-build" : "project-ml";
  const projectName = alternate ? "Build engineering" : "ml";
  const policy = alternate ? { ...referencePolicies[0], id: "memory-policy", name: "Memory reserve" } : referencePolicies[0];
  const rows = alternate ? [policy] : referencePolicies;
  const current: Condition = alternate
    ? { metric: "orb.memory", comparison: "below", threshold: 30, duration_s: 1800 }
    : { metric: "orb.cpu", comparison: "above", threshold: 80, duration_s: 900 };
  const draft = alternate ? { threshold: 35 } : {};
  const condition = { ...current, ...draft };
  const [canPreview, setCanPreview] = useState(!params.has("denied"));
  const [preview, setPreview] = useState<AlertConditionPreviewState>();
  const [filter, setFilter] = useState("");
  const revision = useRef(0);

  useEffect(() => {
    const revoke = () => { revision.current++; setCanPreview(false); };
    window.addEventListener("revoke-alert-preview", revoke);
    return () => window.removeEventListener("revoke-alert-preview", revoke);
  }, []);

  async function openPreview(intent: CustomAlertIntent) {
    if (!canPreview || intent.command !== "previewAlertPolicy" ||
      intent.projectId !== projectId || intent.policyId !== policy.id) return;
    const request = ++revision.current;
    setPreview({ kind: "pending" });
    const result = await globalThis.observeConditionPreview({ ...intent, condition });
    if (request === revision.current) setPreview(result);
  }

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Monitoring navigation" items={[
      { id: "metrics", label: "Metrics", href: "/project/metrics/", icon: <ChartNoAxesColumn size={16} />, group: "Monitoring" },
      { id: "alerts", label: "Alerts", href: "/project/alerts/", icon: <Bell size={16} />, current: "page", group: "Monitoring" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{projectName}</span>}>
    <main className="route-shell o22-fixture">
      <p>{projectName} › Monitoring › Alerts</p>
      <h1>Alerts</h1>
      <p>Problems in {projectName}. They ring the bell. Other channels come later.</p>
      <p className="o22-fixture-tabs">Incidents　2　　 <strong>Policies</strong></p>
      <section aria-label="Policies">
        <header>
          <h2>Policies ({rows.length})</h2>
          <Input type="search" aria-label="Filter policies" placeholder="Filter policies"
            value={filter} onChange={event => setFilter(event.target.value)} />
        </header>
        <div className="o22-fixture-table">
          <table>
            <thead><tr><th>Policy</th><th>Condition</th><th>Applies to</th><th>Actions</th></tr></thead>
            <tbody>{rows.filter(row => row.name.toLowerCase().includes(filter.toLowerCase())).map(row => {
              const index = rows.indexOf(row);
              return <tr key={row.id}>
                <th scope="row">{row.name}</th>
                <td>{alternate ? "Memory used < 30% for 30 min" : summaries[index]}</td>
                <td>{alternate ? "build-1" : targets[index]}</td>
                <td><CustomAlertActions projectId={projectId} policy={row}
                  allowedCommands={canPreview && row.id === policy.id ? ["previewAlertPolicy"] : []}
                  onCommand={openPreview} /></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </section>
    </main>
    {preview && <PreviewAlertCondition projectName={projectName} policyName={policy.name}
      condition={condition} unit="%" state={preview} canPreview={canPreview}
      onClose={() => { revision.current++; setPreview(undefined); }} />}
  </AppShell>;
}

createRoot(document.getElementById("o23-root")!).render(<Fixture />);
