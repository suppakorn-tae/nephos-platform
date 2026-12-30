// Supplies synthetic A19 values and owner callbacks for the A68 tests.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { EditIpPool } from "../../app/admin/network/edit-ip-pool";
import { NetworkSettingsView } from "../../app/admin/network/network-settings-view";
import { AppShell } from "../../components/app-shell";
import type { AdminIpPool, IpPoolUpdate } from "../../data/contract";

const forge = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21", name: "forge-1" };
const hestia = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b22", name: "hestia" };
const atlas = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b23", name: "atlas" };
const home: AdminIpPool = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b31", name: "home-lan",
  subnet_cidr: "10.10.40.0/24", range_start: "10.10.40.100", range_end: "10.10.40.199",
  nodes: [forge, hestia], bindings: [
    { node_id: forge.id, interface: "enp3s0" }, { node_id: hestia.id, interface: "enp2s0" },
  ], in_use: 14, size: 100, is_default: true,
};
const lab: AdminIpPool = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b32", name: "lab-net",
  subnet_cidr: "172.20.0.0/23", range_start: "172.20.0.200", range_end: "172.20.1.10",
  nodes: [atlas], bindings: [{ node_id: atlas.id, interface: "eth2" }],
  in_use: 0, size: 67, is_default: false,
};
const interfaces = { [forge.id]: ["enp3s0", "eth9"], [hestia.id]: ["enp2s0"], [atlas.id]: ["eth2", "eth3"] };
const ranges = [
  ["10.10.40.0/24", "Home LAN, pool home-lan"],
  ["10.10.60.0/24", "Lab LAN"],
  ["100.64.0.0/10", "Tailscale"],
  ["192.168.50.0/24", "Old lab LAN"],
].map(([cidr, label], index) => ({ id: String(index), cidr, label, created_at: "2026-12-28T12:00:00Z" }));
const noop = () => undefined;
const rejection = "An allocated address would fall outside this range.";

declare global {
  interface Window {
    submitPool: (draft: IpPoolUpdate) => Promise<boolean>;
  }
}

function Fixture() {
  const query = new URLSearchParams(window.location.search);
  const denied = query.has("denied");
  const readOnly = query.has("read-only");
  const pools = query.has("alternate") ? [lab] : [home, lab];
  const [pool, setPool] = useState<AdminIpPool>();
  const [draft, setDraft] = useState<IpPoolUpdate>({});
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  return <AppShell project={<span>Administration</span>}>
    <NetworkSettingsView
      lists={denied ? undefined : { ranges, pools }}
      editor={undefined} busy={false}
      error={denied ? "Only administrators can manage network settings." : ""} notice=""
      rangeDraft={{ cidr: "", label: "" }}
      poolDraft={{ name: "", subnet_cidr: "", range_start: "", range_end: "", bindings: [] }}
      setRangeDraft={noop} setPoolDraft={noop} submit={noop} refresh={noop} retryDetail={noop} close={noop}
      open={target => {
        if (target.kind !== "edit-pool") return;
        setDraft({});
        setProblem(undefined);
        setPool(pools.find(item => item.id === target.id));
      }} />
    {pool && <EditIpPool pool={pool} draft={draft} interfaces={interfaces} canSave={!readOnly}
      busy={busy} problem={problem} onChange={setDraft} onClose={() => setPool(undefined)}
      onSubmit={async update => {
        setBusy(true);
        setProblem(undefined);
        try {
          if (await window.submitPool(update)) setPool(undefined);
          else setProblem(rejection);
        } finally {
          setBusy(false);
        }
      }} />}
  </AppShell>;
}

const target = typeof document !== "undefined" && document.getElementById("fixture");
if (target) createRoot(target).render(<Fixture />);

export { home, lab };
