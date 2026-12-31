import { useState } from "react";
import { createRoot } from "react-dom/client";
import { frameRailItems } from "../../app/_chrome/app-frame";
import type { ChooseServingInterfaceProps } from "../../app/admin/network/choose-serving-interface";
import { NetworkSettingsView } from "../../app/admin/network/network-settings-view";
import type { NetworkEditorState } from "../../app/admin/network/network-editor";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import type { AdminIpPool, IpPoolCreate, ListNodeInterfacesInput, PoolBinding } from "../../data/contract";

const forge = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21", name: "forge-1" };
const atlas = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b23", name: "atlas" };
const home: AdminIpPool = {
  id: "home", name: "home-lan", subnet_cidr: "10.10.40.0/24",
  range_start: "10.10.40.100", range_end: "10.10.40.199",
  nodes: [forge, atlas], bindings: [{ node_id: forge.id, interface: "enp3s0.120" }],
  in_use: 14, size: 100, is_default: true,
};
const lab: AdminIpPool = {
  id: "lab", name: "lab-net", subnet_cidr: "10.10.60.0/24",
  range_start: "10.10.60.10", range_end: "10.10.60.59",
  nodes: [atlas], bindings: [{ node_id: atlas.id, interface: "uplink-8" }],
  in_use: 0, size: 50, is_default: false,
};
const ranges = [
  ["10.10.40.0/24", "Home LAN, pool home-lan"], ["10.10.60.0/24", "Lab LAN"],
  ["100.64.0.0/10", "Tailscale"], ["192.168.50.0/24", "Old lab LAN"],
].map(([cidr, label], index) => ({
  id: String(index), cidr, label, created_at: "2026-12-28T12:00:00Z",
  conflicting_vpcs: index === 3 ? [{ id: "legacy", name: "lab-legacy" }] : [],
}));

type Event =
  | { action: "open" | "refresh"; input: Pick<ListNodeInterfacesInput, "node"> }
  | { action: "select" | "apply"; input: PoolBinding }
  | { action: "submit"; input: IpPoolCreate };

declare global {
  interface Window { recordInterfaceEvent: (event: Event) => Promise<void> }
}

const noop = () => undefined;

function Fixture() {
  const query = new URLSearchParams(window.location.search);
  const alternate = query.has("alternate");
  const node = alternate ? atlas : forge;
  const interfaces = alternate
    ? [{ name: "uplink-8", link_up: false }, { name: "lan0.305", vlan_id: 305, link_up: true }]
    : [{ name: "enp3s0.120", vlan_id: 120, link_up: true }, { name: "enp4s0", link_up: false }];
  const [editor, setEditor] = useState<NetworkEditorState>();
  const [draft, setDraft] = useState<IpPoolCreate>({
    name: "isolated-lan", subnet_cidr: "192.0.2.0/24", range_start: "192.0.2.10", range_end: "192.0.2.40", bindings: [],
  });
  const [drawer, setDrawer] = useState(false);
  const [selected, setSelected] = useState<PoolBinding>();
  const ready: ChooseServingInterfaceProps["inventory"] = {
    kind: "ready", data: { items: interfaces, total_size: interfaces.length },
  };
  const [inventory, setInventory] = useState<ChooseServingInterfaceProps["inventory"]>(() => {
    if (query.has("empty")) return { kind: "ready", data: { items: [], total_size: 0 } };
    if (query.has("missing")) return {
      kind: "missing", problem: { title: "Interface disappeared", detail: "Refresh the node inventory.", request_id: "req-a73" },
    };
    return ready;
  });
  const readOnly = query.has("read-only");

  return <AppShell menuPlacement="rail" services="Services" project="Administration"
    cluster="1 node down" menu={<NavRail label="Administration navigation"
      items={frameRailItems("/admin/network/", "admin")} onActivate={(_item, event) => event.preventDefault()} />}>
    <NetworkSettingsView lists={{ ranges, pools: [home, lab] }} editor={editor} busy={false} error="" notice=""
      rangeDraft={{ cidr: "", label: "" }} poolDraft={draft} setRangeDraft={noop} setPoolDraft={setDraft}
      submit={update => { window.recordInterfaceEvent({ action: "submit", input: update as IpPoolCreate }); }}
      close={() => setEditor(undefined)} refresh={noop} retryDetail={noop}
      open={target => {
        if (target.kind === "add-pool") setEditor({ target, detail: { kind: "add-pool", nodes: [{ ...node, interfaces }] } });
      }}
      servingInterface={{
        onOpen: query.has("denied") ? undefined : input => {
          window.recordInterfaceEvent({ action: "open", input });
          setSelected(draft.bindings.find(binding => binding.node_id === input.node) ??
            (query.has("empty") ? undefined : { node_id: input.node, interface: interfaces[0].name }));
          setDrawer(true);
        },
        drawer: drawer ? {
          node: node.id, nodeName: node.name, inventory, selected,
          blockedRemoval: query.has("missing") ? "This node still serves an allocated pool address." : undefined,
          onClose: () => setDrawer(false),
          onSelect: readOnly ? undefined : input => {
            window.recordInterfaceEvent({ action: "select", input });
            setSelected(input);
          },
          onApply: readOnly ? undefined : input => {
            window.recordInterfaceEvent({ action: "apply", input });
            setDraft(current => ({
              ...current, bindings: [...current.bindings.filter(binding => binding.node_id !== input.node_id), input],
            }));
            setDrawer(false);
          },
          onRefresh: readOnly ? undefined : async input => {
            setInventory({ kind: "loading" });
            await window.recordInterfaceEvent({ action: "refresh", input });
            setInventory(ready);
          },
        } : undefined,
      }} />
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
