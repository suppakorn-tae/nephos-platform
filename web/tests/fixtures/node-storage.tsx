// Drives A76 through the existing Nodes view for Playwright.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { frameRailItems } from "../../app/_chrome/app-frame";
import { NodesView } from "../../app/admin/nodes/nodes-view";
import type { NodeStorageInput } from "../../app/admin/nodes/node-storage";
import { useNodes } from "../../app/admin/nodes/use-nodes";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { referenceMetrics, referenceWindow } from "./node-overview-data";
import { alternatePools, alternateVolumes, referencePools, referenceVolumes } from "./node-storage-data";

declare global {
  var a76Scenario: "reference" | "alternate" | "loading" | "failure" | "denied";
  var a76Actions: unknown[][];
  var resolveA76: () => void;
}

function Fixture() {
  const owner = useNodes();
  const [open, setOpen] = useState(false);
  const [pools, setPools] = useState<NodeStorageInput["pools"]["read"]>({ kind: "ready", page: referencePools });
  const [volumes, setVolumes] = useState<NodeStorageInput["volumes"]["read"]>({ kind: "ready", page: referenceVolumes });
  const scenario = globalThis.a76Scenario;
  const reference = scenario !== "alternate";
  const record = (...args: unknown[]) => { globalThis.a76Actions.push(args); };

  globalThis.resolveA76 = () => {
    setPools({ kind: "ready", page: referencePools });
    setVolumes({ kind: "ready", page: referenceVolumes });
  };

  function openStorage() {
    setOpen(true);
    setPools(scenario === "loading"
      ? { kind: "loading", expectedRows: 1, total_size: 1 }
      : { kind: "ready", page: reference ? referencePools : alternatePools });
    if (scenario === "loading") setVolumes({ kind: "loading", expectedRows: 6, total_size: 12 });
    else if (scenario === "failure" || scenario === "denied") {
      setVolumes({ kind: scenario === "failure" ? "error" : "denied", problem: { request_id: "a76-volume-read" } });
    } else setVolumes({ kind: "ready", page: reference ? referenceVolumes : alternateVolumes });
  }

  return <AppShell menuPlacement="rail" project="Administration"
    menu={<NavRail label="Administration navigation" items={frameRailItems("/admin/nodes/", "admin")}
      onActivate={(_item, event) => event.preventDefault()} />}>
    <NodesView owner={{ ...owner, close: () => { setOpen(false); owner.close(); } }} overviewFor={() => ({
      metrics: referenceMetrics, window: referenceWindow, autoRefresh: true, refreshSeconds: 60,
      canRemove: scenario === "reference", onRange: () => {}, onAutoRefresh: () => {}, onExpand: () => {},
      onRefresh: (id, target) => record("refresh", id, target),
      onRemove: id => record("review", id),
      onTab: (id, tab) => {
        record("tab", id, tab);
        if (tab === "Storage") openStorage();
      },
      storage: open ? {
        pools: { read: pools, onRead: input => record("pools", input) },
        volumes: {
          read: volumes,
          query: reference ? undefined : { page_size: 1, page_token: "bulk-current", order_by: "name" },
          offset: reference ? 0 : 1,
          previousPageToken: reference ? undefined : null,
          onRead: input => {
            record("volumes", input);
            if (scenario === "failure") setVolumes({ kind: "ready", page: { total_size: 0, items: [] } });
          },
        },
        onOverview: id => { record("tab", id, "Overview"); setOpen(false); },
      } : undefined,
    })} />
  </AppShell>;
}

globalThis.a76Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
