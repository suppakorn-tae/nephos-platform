// Mounts O24 through O20 in an O6 policy list with a synthetic request owner.
import { Bell, ChartNoAxesColumn } from "lucide-react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { CustomAlertActions, type CustomAlertIntent } from "../../app/project/monitoring/custom-alert-actions";
import {
  DeleteAlertPolicy, type DeleteAlertPolicyFeedback, type DeleteAlertPolicyIntent,
} from "../../app/project/monitoring/delete-alert-policy";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Input } from "../../components/ui/input";
import { referencePolicies, alternatePolicies } from "./custom-alert-actions";
import "./delete-alert-policy.css";

const conditions = [
  "CPU utilization > 80% for 15 min", "Any quota > 90% used", "Built in: a VPC range becomes reserved",
  "Built in: node stops answering", "Built in: a backup job fails", "Disk used > 90% for 30 min",
];
const targets = [
  "All Orbs in ml", "ml", "VPCs owned by ml", "Nodes running ml’s Orbs", "Orbs with backups", "train-data, db-1-data",
];

declare global {
  var observeDeleteAlertPolicy: (intent: DeleteAlertPolicyIntent) => Promise<204 | 412>;
  var observeRefreshAlertPolicy: (scope: Omit<DeleteAlertPolicyIntent, "ifMatch">) => Promise<void>;
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const projectId = alternate ? "project-build" : "project-ml";
  const projectName = alternate ? "Build engineering" : "ml";
  const [rows, setRows] = useState(() => (alternate ? alternatePolicies : referencePolicies).map((policy, index) => ({
    ...policy, etag: `"${policy.id}-1"`,
    condition: alternate ? "Disk used > 95% for 5 min" : conditions[index],
    appliesTo: alternate ? "Build volumes" : targets[index],
    impact: alternate ? "New disk samples will no longer open incidents for build volumes."
      : "New CPU samples will no longer open incidents under this policy.",
  })));
  const [selected, setSelected] = useState<string>();
  const [filter, setFilter] = useState("");
  const [canDelete, setCanDelete] = useState(!params.has("viewer"));
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<DeleteAlertPolicyFeedback>();
  const policy = rows.find(row => row.id === selected);

  useEffect(() => {
    const revoke = () => setCanDelete(false);
    window.addEventListener("revoke-alert-policy-delete", revoke);
    return () => window.removeEventListener("revoke-alert-policy-delete", revoke);
  }, []);

  function open(intent: CustomAlertIntent) {
    if (intent.command !== "deleteAlertPolicy" || !canDelete) return;
    setFeedback(undefined);
    setSelected(intent.policyId);
  }

  async function remove(intent: DeleteAlertPolicyIntent) {
    if (!canDelete || pending || feedback?.kind === "stale" || !policy || intent.ifMatch !== policy.etag) return;
    setPending(true);
    const status = await globalThis.observeDeleteAlertPolicy(intent);
    setPending(false);
    if (status === 204) {
      setRows(current => current.filter(row => row.id !== intent.policyId));
      setSelected(undefined);
    } else {
      setFeedback({ kind: "stale", instruction: "This policy changed. Refresh and review it before deleting.", requestId: "policy-412" });
    }
  }

  async function refresh(scope: Omit<DeleteAlertPolicyIntent, "ifMatch">) {
    setPending(true);
    await globalThis.observeRefreshAlertPolicy(scope);
    setRows(current => current.map(row => row.id === scope.policyId ? {
      ...row, name: "Training CPU", impact: "New CPU samples from the training pool will no longer open incidents.",
      etag: '"policy-high-cpu-2"',
    } : row));
    setFeedback({ kind: "review" });
    setPending(false);
  }

  // Keep the original trigger mounted while reviewing so Cancel can restore keyboard focus.
  const commandsAllowed = canDelete || policy !== undefined;
  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Monitoring navigation" items={[
      { id: "metrics", label: "Metrics", href: "/project/metrics/", icon: <ChartNoAxesColumn size={16} />, group: "Monitoring" },
      { id: "alerts", label: "Alerts", href: "/project/alerts/", icon: <Bell size={16} />, current: "page", group: "Monitoring" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{projectName}</span>}>
    <main className="route-shell o24-fixture">
      <p>{projectName} › Monitoring › Alerts</p>
      <h1>Alerts</h1>
      <p>Problems in {projectName}. They ring the bell.</p>
      <p className="o24-fixture-tabs">Incidents　2　　 <strong>Policies</strong></p>
      <section aria-labelledby="o24-policies">
        <header>
          <h2 id="o24-policies">Policies ({rows.length})</h2>
          <Input className="form-field-control" type="search" aria-label="Filter policies" placeholder="Filter policies"
            value={filter} onChange={event => setFilter(event.target.value)} />
        </header>
        <div className="o24-fixture-table">
          <table>
            <thead><tr><th>Policy</th><th>Condition</th><th>Applies to</th><th>Open</th><th>On</th><th>Actions</th></tr></thead>
            <tbody>{rows.filter(row => row.name.toLowerCase().includes(filter.toLowerCase())).map(row =>
              <tr key={row.id}>
                <th scope="row">{row.name}</th><td>{row.condition}</td><td>{row.appliesTo}</td>
                <td>{row.built_in === "range_reserved" ? 1 : 0}</td><td>{row.enabled ? "On" : "Off"}</td>
                <td><CustomAlertActions projectId={projectId} policy={row}
                  allowedCommands={commandsAllowed ? ["updateAlertPolicy", "previewAlertPolicy", "deleteAlertPolicy"] : []}
                  onCommand={open} /></td>
              </tr>)}</tbody>
          </table>
        </div>
      </section>
    </main>
    {policy && <DeleteAlertPolicy projectId={projectId} policy={policy} impact={policy.impact} canDelete={canDelete}
      pending={pending} feedback={feedback} onDelete={remove} onRefresh={refresh} onCancel={() => setSelected(undefined)} />}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
