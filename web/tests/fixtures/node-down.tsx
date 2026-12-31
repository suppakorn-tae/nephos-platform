// Supplies owner observations to the existing Nodes entry and Overview.
import { createRoot } from "react-dom/client";
import { frameRailItems } from "../../app/_chrome/app-frame";
import { NodesView } from "../../app/admin/nodes/nodes-view";
import type { NodeOverviewInput } from "../../app/admin/nodes/node-overview";
import { useNodes } from "../../app/admin/nodes/use-nodes";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { downInput, alternateDownInput } from "./node-down-data";

declare global {
  var a6Alternate: boolean;
  var a6Actions: unknown[][];
}

function Fixture() {
  const owner = useNodes();
  const input = globalThis.a6Alternate ? alternateDownInput : downInput;
  const record = (action: string, ...args: unknown[]) => { globalThis.a6Actions.push([action, ...args]); };
  const overview: NodeOverviewInput = {
    ...input,
    onRange: (id, range) => record("range", id, range),
    onAutoRefresh: (id, enabled) => record("auto", id, enabled),
    onRefresh: (id, target) => record("refresh", id, target),
    onTab: (id, tab) => record("tab", id, tab),
    onExpand: (id, chart) => record("expand", id, chart),
    onRemove: id => record("remove", id),
  };
  return <AppShell menuPlacement="rail" project="Administration"
    menu={<NavRail label="Administration navigation" items={frameRailItems("/admin/nodes/", "admin")}
      onActivate={(_item, event) => event.preventDefault()} />}>
    <NodesView owner={owner} overviewFor={() => overview} />
  </AppShell>;
}

globalThis.a6Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
