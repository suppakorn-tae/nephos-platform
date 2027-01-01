// Mounts O22 through O20's Edit command on a fixture policy list.
import { Bell, ChartNoAxesColumn } from "lucide-react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { CustomAlertActions } from "../../app/project/monitoring/custom-alert-actions";
import {
  EditAlertPolicy, type AlertPolicyEditDraft, type AlertPolicyEditFeedback, type AlertPolicyEditIntent,
} from "../../app/project/monitoring/edit-alert-policy";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Input } from "../../components/ui/input";
import { referencePolicies } from "./custom-alert-actions";
import "./edit-alert-policy.css";

const choices = {
  metric: [{ value: "orb.cpu", label: "CPU utilization" }, { value: "orb.memory", label: "Memory used" }],
  condition: [{ value: "above-80", label: "Above 80%" }, { value: "below-35", label: "Below 35%" }],
  duration: [{ value: "900", label: "15 minutes" }, { value: "1800", label: "30 minutes" }],
  appliesTo: [{ value: "all", label: "All Orbs in ml" }, { value: "build-1", label: "build-1" }],
};
const reference = { metric: "orb.cpu", condition: "above-80", duration: "900", appliesTo: "all" };
const alternate = { metric: "orb.memory", condition: "below-35", duration: "1800", appliesTo: "build-1" };
const summaries = [
  "CPU utilization > 80% for 15 min", "Any quota > 90% used", "Built in: a VPC range becomes reserved",
  "Built in: node stops answering", "Built in: a backup job fails", "Disk used > 90% for 30 min",
];
const targets = [
  "All Orbs in ml", "ml", "VPCs owned by ml", "Nodes running ml’s Orbs", "Orbs with backups", "train-data, db-1-data",
];

declare global {
  var observeAlertPolicySave: (intent: AlertPolicyEditIntent) => Promise<200 | 412 | 422>;
  var observeAlertPolicyRefresh: (scope: { projectId: string; policyId: string }) => Promise<void>;
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const useAlternate = params.has("alternate");
  const projectName = useAlternate ? "Build engineering" : "ml";
  const projectId = useAlternate ? "project-build" : "project-ml";
  const [policy, setPolicy] = useState(useAlternate
    ? { id: "memory-policy", built_in: null, enabled: false, name: "Memory reserve", etag: '"memory-1"' }
    : { ...referencePolicies[0], etag: '"cpu-1"' });
  const [current, setCurrent] = useState(useAlternate ? alternate : reference);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<AlertPolicyEditDraft>({});
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<AlertPolicyEditFeedback>();
  const [canEdit, setCanEdit] = useState(!params.has("viewer"));
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const revoke = () => setCanEdit(false);
    window.addEventListener("revoke-alert-policy-edit", revoke);
    return () => window.removeEventListener("revoke-alert-policy-edit", revoke);
  }, []);

  async function save(intent: AlertPolicyEditIntent) {
    if (!canEdit || pending) return;
    setPending(true);
    const status = await globalThis.observeAlertPolicySave(intent);
    setPending(false);
    if (status === 200) {
      setPolicy({ ...policy, name: draft.name ?? policy.name });
      setCurrent({ ...current, ...draft });
      setOpen(false);
      return;
    }
    setFeedback(status === 412
      ? { kind: "stale", instruction: "This policy changed. Refresh and review it before saving again.", requestId: "policy-412" }
      : { kind: "rejected", instruction: "Choose a supported condition and try again.", requestId: "policy-422" });
  }

  async function refresh(scope: { projectId: string; policyId: string }) {
    setPending(true);
    await globalThis.observeAlertPolicyRefresh(scope);
    setPolicy({ ...policy, name: "CPU during training", etag: '"cpu-2"' });
    setCurrent({ ...current, duration: "1800" });
    setFeedback({ kind: "review" });
    setPending(false);
  }

  const rows = useAlternate ? [policy] : [policy, ...referencePolicies.slice(1)];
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
      <p>Problems in {projectName}. They ring the bell.</p>
      <p className="o22-fixture-tabs">Incidents　2　　 <strong>Policies</strong></p>
      <section aria-labelledby="o22-fixture-policies">
        <header>
          <h2 id="o22-fixture-policies">Policies ({rows.length})</h2>
          <Input className="form-field-control" type="search" aria-label="Filter policies" placeholder="Filter policies" value={filter}
            onChange={event => setFilter(event.target.value)} />
        </header>
        <div className="o22-fixture-table">
          <table>
            <thead><tr><th>Policy</th><th>Condition</th><th>Applies to</th><th>Actions</th></tr></thead>
            <tbody>{rows.map((row, index) => row.name.toLowerCase().includes(filter.toLowerCase()) &&
              <tr key={row.id}>
                <th scope="row">{row.name}</th>
                <td>{useAlternate ? "Memory used < 35% for 30 min" : summaries[index]}</td>
                <td>{useAlternate ? "build-1" : targets[index]}</td>
                <td><CustomAlertActions projectId={projectId} policy={row}
                  allowedCommands={canEdit && row.id === policy.id ? ["updateAlertPolicy"] : []}
                  onCommand={intent => {
                    if (!canEdit || intent.command !== "updateAlertPolicy" || intent.policyId !== policy.id) return;
                    setDraft({});
                    setFeedback(undefined);
                    setOpen(true);
                  }} /></td>
              </tr>)}</tbody>
          </table>
        </div>
      </section>
    </main>
    {open && <EditAlertPolicy projectId={projectId} projectName={projectName} policy={policy}
      current={current} choices={choices} draft={draft} canEdit={canEdit} pending={pending} feedback={feedback}
      onDraftChange={setDraft} onRefresh={refresh} onSave={save} onClose={() => setOpen(false)} />}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
