// Drives the A75 state through the existing Nodes view in the Playwright fixture.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { frameRailItems } from "../../app/_chrome/app-frame";
import { NodesView } from "../../app/admin/nodes/nodes-view";
import type { NodeWorkloadsInput } from "../../app/admin/nodes/node-workloads";
import { useNodes } from "../../app/admin/nodes/use-nodes";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { referenceMetrics, referenceWindow } from "./node-overview-data";
import { alternateWorkloads, referenceWorkloads } from "./node-workloads-data";

declare global {
  var a75Scenario: "reference" | "alternate" | "loading" | "denied" | "failure";
  var a75Actions: unknown[][];
  var resolveA75: () => void;
}

function Fixture() {
  const owner = useNodes();
  const [read, setRead] = useState<NodeWorkloadsInput["read"]>();
  const scenario = globalThis.a75Scenario;
  const record = (...args: unknown[]) => { globalThis.a75Actions.push(args); };
  const query = scenario === "alternate" ? { page_size: 1, order_by: "name" } : undefined;
  const initialRead = (): NodeWorkloadsInput["read"] => {
    if (scenario === "loading") return { kind: "loading", expectedRows: referenceWorkloads.items.length, total_size: referenceWorkloads.total_size };
    if (scenario === "denied") return { kind: "denied", problem: { request_id: "a75-denied" } };
    if (scenario === "failure") return { kind: "error", problem: { request_id: "a75-read" } };
    return { kind: "ready", page: scenario === "alternate" ? alternateWorkloads : referenceWorkloads };
  };
  globalThis.resolveA75 = () => setRead({ kind: "ready", page: referenceWorkloads });

  return <AppShell menuPlacement="rail" project="Administration"
    menu={<NavRail label="Administration navigation" items={frameRailItems("/admin/nodes/", "admin")}
      onActivate={(_item, event) => event.preventDefault()} />}>
    <NodesView owner={{ ...owner, close: () => { setRead(undefined); owner.close(); } }} overviewFor={() => ({
      metrics: referenceMetrics, window: referenceWindow, autoRefresh: true, refreshSeconds: 60,
      canRemove: scenario === "reference", onRange: () => {}, onAutoRefresh: () => {}, onExpand: () => {},
      onRefresh: (id, target) => record("refresh", id, target),
      onRemove: id => record("review", id),
      onTab: (id, tab) => {
        record("tab", id, tab);
        if (tab === "Workloads") setRead(initialRead());
      },
      workloads: read && {
        read, query,
        onOverview: id => { record("tab", id, "Overview"); setRead(undefined); },
        onRead: input => {
          record("read", input);
          if (scenario === "failure") setRead({ kind: "ready", page: { total_size: 0, items: [] } });
        },
      },
    })} />
  </AppShell>;
}

globalThis.a75Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
