// Mounts the existing node list and its A5 state on Playwright's fixture route.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { frameRailItems } from "../../app/_chrome/app-frame";
import { NodesView } from "../../app/admin/nodes/nodes-view";
import type { NodeOverviewInput } from "../../app/admin/nodes/node-overview";
import { useNodes } from "../../app/admin/nodes/use-nodes";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { alternateMetrics, referenceMetrics, referenceWindow } from "./node-overview-data";

declare global {
  var a5Scenario: "reference" | "alternate" | "failed";
  var a5Actions: unknown[][];
}

function Fixture() {
  const owner = useNodes();
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [range, setRange] = useState(referenceWindow.range);
  const scenario = globalThis.a5Scenario;
  const metrics = scenario === "reference" ? referenceMetrics : scenario === "alternate" ? alternateMetrics : { kind: "error" } as const;
  const record = (action: string, ...args: unknown[]) => { globalThis.a5Actions.push([action, ...args]); };
  function onRange(id: string, next: NodeOverviewInput["window"]["range"]) {
    record("range", id, next);
    setRange(next);
  }
  return <AppShell menuPlacement="rail" project="Administration"
    menu={<NavRail label="Administration navigation" items={frameRailItems("/admin/nodes/", "admin")}
      onActivate={(_item, event) => event.preventDefault()} />}>
    <NodesView owner={owner} overviewFor={() => ({
      metrics, window: { ...referenceWindow, range, start: range === "6 hours" ? "2026-12-18T05:51:00Z" : referenceWindow.start },
      autoRefresh, refreshSeconds: scenario === "reference" ? 60 : 30,
      canRemove: scenario === "reference", onRange,
      onAutoRefresh: (id, enabled) => { record("auto", id, enabled); setAutoRefresh(enabled); },
      onRefresh: (id, target) => record("refresh", id, target),
      onTab: (id, tab) => record("tab", id, tab),
      onExpand: (id, chart) => record("expand", id, chart),
      onRemove: id => record("remove", id),
    })} />
  </AppShell>;
}

globalThis.a5Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
