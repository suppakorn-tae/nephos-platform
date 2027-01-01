// Mounts O20 from each policy row's entry action over a listAlertPolicies page and records the owner's intents.
// The O6 table owns the surrounding row; this fixture stands in for it until O6 lands.
import { createRoot } from "react-dom/client";
import {
  CustomAlertActions, type AlertPolicyRow, type CustomAlertCommand, type CustomAlertIntent,
} from "../../app/project/monitoring/custom-alert-actions";

export type CustomAlertFixtureData = {
  projectId: string;
  /** One page of listAlertPolicies for the project. */
  policies: AlertPolicyRow[];
  /** The owner's permitted commands per policy id. */
  allowedByPolicy: Record<string, CustomAlertCommand[]>;
};

// The rows from O20-custom-alert-actions.png: three custom policies and three built-ins.
export const referencePolicies: AlertPolicyRow[] = [
  { id: "policy-high-cpu", name: "High CPU", enabled: true, built_in: null },
  { id: "policy-quota-cap", name: "Quota near cap", enabled: true, built_in: null },
  { id: "policy-network", name: "Network conflict", enabled: true, built_in: "range_reserved" },
  { id: "policy-node-down", name: "Node down", enabled: true, built_in: "node_down" },
  { id: "policy-backup", name: "Backup failed", enabled: true, built_in: "backup_failed" },
  { id: "policy-low-disk", name: "Low disk", enabled: false, built_in: null },
];

// Changed values and permissions: a renamed custom policy, a built-in with write commands, and a viewer row.
export const alternatePolicies: AlertPolicyRow[] = [
  { id: "policy-disk-pressure", name: "Disk pressure", enabled: false, built_in: null },
  { id: "policy-reboot-loop", name: "Reboot loop", enabled: true, built_in: "workload_crashed" },
];

declare global {
  var o20Data: CustomAlertFixtureData;
  var o20Intents: CustomAlertIntent[];
}

function Fixture() {
  const { projectId, policies, allowedByPolicy } = globalThis.o20Data;
  return <ul className="o20-rows">
    {policies.map(policy =>
      <li key={policy.id} data-policy={policy.id}>
        <span className="o20-name">{policy.name}</span>
        <CustomAlertActions projectId={projectId} policy={policy}
          allowedCommands={allowedByPolicy[policy.id] ?? []}
          onCommand={intent => { globalThis.o20Intents.push(intent); }} />
      </li>)}
  </ul>;
}

globalThis.o20Intents = [];
const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
