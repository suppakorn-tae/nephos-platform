// Flow 9 fixture owner. It mounts the real Policies panel from O5 and records intents.
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { Bell, ChartLine } from "lucide-react";
import { AlertsIncidentsView, type AlertsTab } from "../../app/project/monitoring/alerts-incidents.tsx";
import {
  AlertsPoliciesPanel, type PolicyAction, type PolicyColumn, type PolicyQuery,
} from "../../app/project/monitoring/alerts-policies.tsx";
import { AppShell } from "../../components/app-shell.tsx";
import { NavRail } from "../../components/nav-rail.tsx";

type PolicyState = ComponentProps<typeof AlertsPoliciesPanel>["state"];
type Ready = Extract<PolicyState, { kind: "ready" }>;

declare global {
  var o6Data: { projectId: string; name: string; canCreate: boolean; state: PolicyState };
  var o6Intents: Array<PolicyAction | { kind: "retry" | "page"; token?: string }>;
}

function Fixture() {
  const { projectId, name, canCreate, state: initialState } = globalThis.o6Data;
  const [tab, setTab] = useState<AlertsTab>(() => location.hash === "#policies" ? "policies" : "incidents");
  const [state, setState] = useState(initialState);
  const heading = useRef<HTMLHeadingElement>(null);
  const policiesHeading = useRef<HTMLHeadingElement>(null);
  const incidentsTab = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    if (tab === "policies") policiesHeading.current?.focus();
    else incidentsTab.current?.focus();
  }, [tab]);

  function changeTab(next: AlertsTab) {
    if (next === tab) return;
    if (tab === "incidents") {
      incidentsTab.current = document.querySelector<HTMLButtonElement>('.o5-tabs button[aria-current="page"]');
    }
    history.replaceState(null, "", next === "policies" ? "#policies" : location.pathname);
    setTab(next);
  }

  function updateReady(update: (current: Ready) => Ready) {
    setState(current => current.kind === "ready" ? update(current) : current);
  }

  function changeQuery(query: PolicyQuery) {
    if (initialState.kind !== "ready") return;
    updateReady(current => {
      const matched = initialState.result.items.filter(row => row.name.toLowerCase().includes(query.filter.toLowerCase()));
      const items = query.order_by === initialState.query.order_by ? matched : matched.reverse();
      return {
        ...current, query,
        result: { ...initialState.result, items, total_size: query.filter ? items.length : initialState.result.total_size },
      };
    });
  }

  const rail = <NavRail label="Monitoring" onActivate={(_, event) => { event.preventDefault(); }} items={[
    { id: "metrics", label: "Metrics explorer", href: "/project/metrics/", icon: <ChartLine size={16} />, group: "Monitoring" },
    { id: "alerts", label: "Alerts", href: "/project/alerts/", icon: <Bell size={16} />, group: "Monitoring", current: "location" },
  ]} />;

  return <AppShell menuPlacement="rail" project={name} menu={rail}>
    <AlertsIncidentsView project={projectId} projectName={name} headingRef={heading} tab={tab} onTabChange={changeTab}
      state={{ kind: "ready", result: { items: [], total_size: 0 }, query: { q: "", status: "", order_by: "message", page_size: 25 },
        timeWindow: null, pageNumber: 1, offset: 0, hiddenColumns: [], openIncidents: 2,
        canCreatePolicy: canCreate, canAcknowledge: false }}
      onAction={() => {}} onQueryChange={() => {}} onClearFilters={() => {}} onRemoveTimeWindow={() => {}}
      onColumnChange={() => {}} onPage={() => {}}
      policiesPanel={<AlertsPoliciesPanel projectId={projectId} state={state} headingRef={policiesHeading}
        onAction={action => {
          globalThis.o6Intents.push(action);
          if (action.kind === "getAlertPolicy") updateReady(current => ({ ...current, selectedPolicyId: action.policyId }));
        }}
        onQueryChange={changeQuery}
        onColumnChange={(column: PolicyColumn, visible) => updateReady(current => ({
          ...current, hiddenColumns: visible
            ? current.hiddenColumns.filter(key => key !== column)
            : [...current.hiddenColumns, column],
        }))}
        onPage={token => { globalThis.o6Intents.push({ kind: "page", token }); }}
        onRetry={() => { globalThis.o6Intents.push({ kind: "retry" }); }}
        onExit={() => changeTab("incidents")} />}
    />
  </AppShell>;
}

globalThis.o6Intents = [];
const root = document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
