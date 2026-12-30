import { useState } from "react";
import { createRoot } from "react-dom/client";
import type { NetworkEditorState, PoolAllocation } from "../../app/admin/network/network-editor";
import { NetworkSettingsView } from "../../app/admin/network/network-settings-view";
import { AppShell } from "../../components/app-shell";
import type { AdminIpPool, ReservedRange } from "../../data/contract";

const nodes = ["forge-1", "forge-2", "hestia", "atlas"].map(name => ({ id: name, name }));
const home: AdminIpPool = {
  id: "home", name: "home-lan", subnet_cidr: "10.10.40.0/24",
  range_start: "10.10.40.100", range_end: "10.10.40.199", in_use: 14, size: 100, is_default: true,
  nodes, bindings: nodes.map(node => ({ node_id: node.id, interface: "eth0" })),
};
const lab: AdminIpPool = {
  id: "lab", name: "lab-net", subnet_cidr: "10.10.60.0/24",
  range_start: "10.10.60.10", range_end: "10.10.60.59", in_use: 0, size: 50, is_default: false,
  nodes: [nodes[0], nodes[2]], bindings: [{ node_id: nodes[0].id, interface: "eth0" }, { node_id: nodes[2].id, interface: "eth0" }],
};
const annex: AdminIpPool = {
  ...lab, id: "annex", name: "research-annex", subnet_cidr: "172.20.0.0/23",
  range_start: "172.20.0.250", range_end: "172.20.1.10", in_use: undefined, size: 17,
};
const ranges: ReservedRange[] = [
  ["10.10.40.0/24", "Home LAN, pool home-lan"],
  ["10.10.60.0/24", "Lab LAN, pool lab-net"],
  ["100.64.0.0/10", "Tailscale"],
  ["192.168.50.0/24", "Old lab LAN"],
].map(([cidr, label], index) => ({
  id: cidr, cidr, label, created_at: "2026-12-28T12:00:00Z",
  conflicting_vpcs: index === 0 ? [{ id: "legacy", name: "lab-legacy" }] : undefined,
}));
const allocations: Record<string, PoolAllocation> = {
  home: { address: "10.10.40.121", orbName: "dev-1" },
  annex: { address: "172.20.1.4", orbName: "research-observability-workload-east" },
};
const noop = () => undefined;

declare global {
  interface Window {
    recordPoolMutation: () => Promise<void>;
  }
}

function Fixture() {
  const query = new URLSearchParams(window.location.search);
  const denied = query.has("denied");
  const pools = query.has("alternate") ? [annex] : [home, lab];
  const [editor, setEditor] = useState<NetworkEditorState>();

  return <AppShell project={<span>Administration</span>}>
    <NetworkSettingsView lists={denied ? undefined : { ranges, pools }} editor={editor} busy={false}
      error={denied ? "Only administrators can manage network settings." : ""} notice=""
      rangeDraft={{ cidr: "", label: "" }}
      poolDraft={{ name: "", subnet_cidr: "", range_start: "", range_end: "", bindings: [] }}
      setRangeDraft={noop} setPoolDraft={noop} refresh={noop} retryDetail={noop}
      submit={() => { void window.recordPoolMutation(); }} close={() => setEditor(undefined)}
      open={target => {
        if (denied || target.kind !== "delete-pool") return;
        const pool = pools.find(item => item.id === target.id);
        if (pool) setEditor({
          target, detail: { kind: target.kind, pool },
          poolInUse: allocations[pool.id] && { allocation: allocations[pool.id] },
        });
      }} />
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
