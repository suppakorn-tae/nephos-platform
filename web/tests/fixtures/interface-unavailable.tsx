import { useState } from "react";
import { createRoot } from "react-dom/client";
import { frameRailItems } from "../../app/_chrome/app-frame";
import type { ChooseServingInterfaceProps } from "../../app/admin/network/choose-serving-interface";
import type { NetworkEditorState } from "../../app/admin/network/network-editor";
import { NetworkSettingsView } from "../../app/admin/network/network-settings-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import type { AdminIpPool, IpPoolCreate, ListNodeInterfacesInput, PoolBinding, UpdateIpPoolInput } from "../../data/contract";

type Event =
  | { action: "open" | "refresh"; input: Pick<ListNodeInterfacesInput, "node"> }
  | { action: "apply"; input: UpdateIpPoolInput };

declare global {
  interface Window { recordA74Event: (event: Event) => Promise<void> }
}

const forge = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21", name: "forge-1" };
const hestia = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b22", name: "hestia" };
const atlas = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b23", name: "atlas" };
const forge2 = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b24", name: "forge-2" };
const home: AdminIpPool = {
  id: "home", name: "home-lan", subnet_cidr: "10.10.40.0/24",
  range_start: "10.10.40.100", range_end: "10.10.40.199",
  nodes: [forge, forge2, hestia, atlas], bindings: [],
  in_use: 14, size: 100, is_default: true,
};
const lab: AdminIpPool = {
  id: "lab", name: "lab-net", subnet_cidr: "10.10.60.0/24",
  range_start: "10.10.60.10", range_end: "10.10.60.59",
  nodes: [forge, hestia], bindings: [{ node_id: forge.id, interface: "enp3s0.120" }],
  in_use: 0, size: 50, is_default: false,
};
const ranges = [
  ["10.10.40.0/24", "Home LAN, pool home-lan"], ["10.10.60.0/24", "Lab LAN, pool lab-net"],
  ["100.64.0.0/10", "Tailscale"], ["192.168.50.0/24", "Old lab LAN"],
].map(([cidr, label], index) => ({
  id: String(index), cidr, label, created_at: "2026-12-28T12:00:00Z",
  conflicting_vpcs: index === 3 ? [{ id: "legacy", name: "lab-legacy" }] : [],
}));
const noop = () => undefined;

function Fixture() {
  const query = new URLSearchParams(window.location.search);
  const alternate = query.has("alternate");
  const node = alternate ? atlas : forge;
  const selectedName = alternate ? "uplink-8" : "enp3s0.120";
  const replacement = alternate ? "lan0.305" : "enp4s0";
  const target = alternate ? { ...lab, id: "storage", name: "storage-lan", nodes: [atlas] } : lab;
  const interfaces = [{ name: selectedName, vlan_id: alternate ? undefined : 120, link_up: true }];
  const [editor, setEditor] = useState<NetworkEditorState>();
  const [drawer, setDrawer] = useState(false);
  const [selected, setSelected] = useState<PoolBinding | undefined>({ node_id: node.id, interface: selectedName });
  const [missingBinding, setMissingBinding] = useState<ChooseServingInterfaceProps["missingBinding"]>();
  const [inventory, setInventory] = useState<ChooseServingInterfaceProps["inventory"]>({
    kind: "ready", data: { items: interfaces, total_size: interfaces.length },
  });
  const [draft, setDraft] = useState<IpPoolCreate>({
    name: target.name, subnet_cidr: target.subnet_cidr,
    range_start: target.range_start, range_end: target.range_end, bindings: [],
  });

  return <AppShell menuPlacement="rail" services="Services" project="Administration"
    cluster="1 node down" menu={<NavRail label="Administration navigation"
      items={frameRailItems("/admin/network/", "admin")} onActivate={(_item, event) => event.preventDefault()} />}>
    <NetworkSettingsView lists={{ ranges, pools: [home, target] }} editor={editor} busy={false} error="" notice=""
      rangeDraft={{ cidr: "", label: "" }} poolDraft={draft} setRangeDraft={noop} setPoolDraft={setDraft}
      submit={noop} close={() => setEditor(undefined)} refresh={noop} retryDetail={noop}
      open={entry => {
        if (entry.kind === "add-pool") {
          setEditor({ target: entry, detail: { kind: "add-pool", nodes: [{ ...node, interfaces }] } });
        }
      }}
      servingInterface={{
        onOpen: input => {
          void window.recordA74Event({ action: "open", input });
          setDrawer(true);
        },
        drawer: drawer ? {
          node: node.id, nodeName: node.name, inventory, selected, missingBinding,
          onClose: () => {
            setDrawer(false);
            setMissingBinding(undefined);
          },
          onSelect: setSelected,
          onApply: binding => {
            const update = { ip_pool: target.id, etag: '"pool-version"', bindings: [binding] };
            void window.recordA74Event({ action: "apply", input: update });
            setMissingBinding({
              update, poolName: target.name, problem: alternate ? { request_id: "req-a74" } : undefined,
            });
          },
          onRefresh: query.has("denied") ? undefined : input => {
            void window.recordA74Event({ action: "refresh", input });
            setMissingBinding(undefined);
            setSelected(undefined);
            setInventory(query.has("refresh-fails") ? {
              kind: "error", problem: { title: "Node unreachable", detail: "Retry the inventory read.", request_id: "req-refresh" },
            } : { kind: "ready", data: { items: [{ name: replacement, link_up: true }], total_size: 1 } });
          },
        } : undefined,
      }} />
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
