// Mounts A77 through the same node list and detail controls as the dashboard.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { frameRailItems } from "../../app/_chrome/app-frame";
import type { NodeActivityInput } from "../../app/admin/nodes/node-activity";
import { NodesView } from "../../app/admin/nodes/nodes-view";
import { useNodes } from "../../app/admin/nodes/use-nodes";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { alternateActivity, alternateQuery, detailText, referenceActivity, referenceQuery } from "./node-activity-data";
import { referenceMetrics, referenceWindow } from "./node-overview-data";

declare global {
  var a77Scenario: "reference" | "alternate" | "loading" | "failure" | "denied";
  var a77Actions: unknown[][];
  var resolveA77: () => void;
}

function Fixture() {
  const owner = useNodes();
  const [read, setRead] = useState<NodeActivityInput["read"]>();
  const [pageToken, setPageToken] = useState<string>();
  const scenario = globalThis.a77Scenario;
  const alternate = scenario === "alternate";
  const query = alternate ? alternateQuery : referenceQuery;
  const record = (...args: unknown[]) => { globalThis.a77Actions.push(args); };
  globalThis.resolveA77 = () => setRead({ kind: "ready", page: referenceActivity });

  function openActivity() {
    setPageToken(undefined);
    if (scenario === "loading") setRead({ kind: "loading", expectedRows: referenceActivity.items.length });
    else if (scenario === "failure" || scenario === "denied") {
      setRead({ kind: scenario === "failure" ? "error" : "denied", problem: { request_id: "a77-audit-read" } });
    } else setRead({ kind: "ready", page: alternate ? alternateActivity : referenceActivity });
  }

  return <AppShell menuPlacement="rail" project="Administration"
    menu={<NavRail label="Administration navigation" items={frameRailItems("/admin/nodes/", "admin")}
      onActivate={(_item, event) => event.preventDefault()} />}>
    <NodesView owner={{ ...owner, close: () => { setRead(undefined); owner.close(); } }} overviewFor={() => ({
      metrics: referenceMetrics, window: { ...referenceWindow, timeZone: alternate ? "UTC" : "+07:00" },
      autoRefresh: true, refreshSeconds: 60, canRemove: scenario === "reference",
      onRange: () => {}, onAutoRefresh: () => {}, onExpand: () => {},
      onRefresh: (id, target) => record("refresh", id, target),
      onRemove: id => record("review", id),
      onTab: (id, tab) => {
        record("tab", id, tab);
        if (tab === "Activity") openActivity();
        else setRead(undefined);
      },
      activity: read && {
        read, query: { ...query, page_token: pageToken },
        rangeLabel: alternate ? "Last 24 hours" : "Last 7 days", detailText,
        onRead: scenario === "denied" ? undefined : input => {
          record("audit", input);
          setPageToken(input.page_token);
          setRead({ kind: "ready", page: { total_size: 0, items: [] } });
        },
        onOverview: id => { record("tab", id, "Overview"); setRead(undefined); },
      },
    })} />
  </AppShell>;
}

globalThis.a77Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
