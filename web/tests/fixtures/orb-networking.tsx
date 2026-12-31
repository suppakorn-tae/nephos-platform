// Mounts C22 from a minimal C12 test host and supplies two scoped data sets.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ChevronDown, CircleHelp, Layers, LayoutGrid, Menu, RotateCw, Server, Square } from "lucide-react";
import type { UpdateOrbInterfaceIntent } from "../../app/project/orbs/orb-edit-security-groups";
import { OrbNetworking, type OrbNetworkingProps } from "../../app/project/orbs/orb-networking";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";

type Data = Pick<OrbNetworkingProps, "projectId" | "orb" | "networkInterface" | "securityGroups" | "dnsRecords"> & {
  projectName: string;
};

const reference: Data = {
  projectId: "project-ml", projectName: "ml", orb: { id: "orb-dev", name: "dev-1" },
  networkInterface: {
    id: "nic-dev", name: "eth0", vpc: { id: "vpc-default", name: "default" },
    subnet: { id: "subnet-default-a", name: "default-a" },
    private_ip: "10.0.1.21", public_ip: { address: "10.10.40.121" }, mac: "52:54:00:3a:8f:21",
    security_groups: [{ id: "group-default", name: "default" }, { id: "group-ssh", name: "ssh" }],
  },
  securityGroups: { kind: "ready", rows: [{ id: "group-default", name: "default" }, { id: "group-ssh", name: "ssh" }] },
  dnsRecords: { kind: "ready", rows: [
    { id: "dns-dev-a", name: "dev-1.default", value: "10.0.1.21", type: "A", source: "automatic" },
    { id: "dns-dev-ptr", name: "21.1.0.10.in-addr.arpa", value: "dev-1.default", type: "PTR", source: "automatic" },
  ] },
};

const alternate: Data = {
  projectId: "project-edge", projectName: "edge", orb: { id: "orb-proxy", name: "edge-proxy" },
  networkInterface: {
    id: "nic-proxy", name: "ens18", vpc: { id: "vpc-edge", name: "edge-net" },
    subnet: { id: "subnet-ingress", name: "edge-ingress" }, private_ip: "192.0.2.40", public_ip: null,
    mac: "52:54:00:00:00:40", security_groups: [{ id: "group-edge", name: "allow-proxy" }],
  },
  securityGroups: { kind: "ready", rows: [{ id: "group-edge", name: "proxy-ingress" }] },
  dnsRecords: { kind: "ready", rows: [
    { id: "dns-proxy-a", name: "proxy-with-a-long-name.edge-net", value: "2001:db8::40", type: "AAAA", source: "user" },
  ] },
};

type Target = Parameters<NonNullable<OrbNetworkingProps["onEditSecurityGroups" | "onAddRecord" | "onOpenSubnet"]>>[0];
declare global {
  interface Window {
    observeNetworking?: (event: { action: string; target?: Target; intent?: UpdateOrbInterfaceIntent }) => void;
  }
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const data = params.has("alternate") ? alternate : reference;
  const [networking, setNetworking] = useState(location.hash === "#networking");
  const [failed, setFailed] = useState(params.has("failure"));
  const [action, setAction] = useState("");
  const [draft, setDraft] = useState<string[]>();
  const [saveFailure, setSaveFailure] = useState<string>();
  const compact = matchMedia("(width < 48rem)").matches;
  const viewer = params.has("viewer");
  const c36 = params.has("c36");
  const extraGroup = data === reference ? { id: "group-web", name: "web" } : { id: "group-metrics", name: "metrics-only" };
  const groups = data.securityGroups;

  function select(open: boolean) {
    history.replaceState(null, "", open ? "#networking" : "#details");
    setNetworking(open);
    setAction("");
    setDraft(undefined);
  }

  function delegate(action: string, target: Target) {
    window.observeNetworking?.({ action, target });
    setAction(action);
  }

  return <AppShell menuPlacement="rail" menu={compact ? undefined : <NavRail label="Project navigation" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", current: "page", icon: <Server size={16} /> },
    { id: "volumes", label: "Volumes", href: "#volumes", group: "Storage", icon: <Layers size={16} /> },
  ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<span className="c22-fixture-inline"><LayoutGrid size={14} /> Services</span>}
    project={<strong>{data.projectName}</strong>}
    search={!compact && <Input className="form-field-control" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" style={{ width: "min(30rem, 100%)", minHeight: "var(--control-height)",
        color: "var(--header-text)", background: "var(--header-control)", borderColor: "var(--header-border)" }} />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    help={!compact && <CircleHelp size={16} />} account={<strong>TK</strong>}>
    <main className="c22-fixture">
      <div className="c22-fixture-breadcrumb">{data.projectName} › Orbs › {data.orb.name}</div>
      <div className="c22-fixture-heading">
        <div className="c22-fixture-inline"><h1>{data.orb.name}</h1><StatusBadge variant="success">Running</StatusBadge></div>
        {!compact && <div className="c22-fixture-inline" aria-hidden="true">
          <span>Connect <ChevronDown size={12} /></span><span><Square size={12} /> Stop</span>
          <span><RotateCw size={14} /> Restart</span><span>More <Menu size={14} /></span>
        </div>}
      </div>
      <nav aria-label="Orb views">
        <Button aria-current={!networking ? "page" : undefined} onClick={() => select(false)}>Details</Button>
        {!compact && <><span>Observability</span><span>Console</span><span>Disks</span></>}
        <Button aria-current={networking ? "page" : undefined} onClick={() => select(true)}>Networking</Button>
        {!compact && <><span>Snapshots</span><span>Backups</span><span>Activity</span></>}
      </nav>
      {networking && <OrbNetworking {...data} networkInterface={params.has("no-interface") ? null : data.networkInterface}
        dnsRecords={failed ? {
          kind: "error", instruction: "Retry the current Orb’s DNS lookup.", requestId: "c22-read-test",
          onRetry: () => { window.observeNetworking?.({ action: "retry" }); setFailed(false); },
        } : data.dnsRecords}
        securityGroups={c36 && groups.kind === "ready" ? { kind: "ready", rows: [...groups.rows, extraGroup] } : groups}
        onEditSecurityGroups={viewer || (!c36 && data === alternate) ? undefined : target => {
          if (c36) {
            window.observeNetworking?.({ action: "edit-security-groups", target });
            const attached = data.networkInterface?.security_groups?.map(group => group.id) ?? [];
            setDraft(data === reference ? [...attached, extraGroup.id] : attached);
            setSaveFailure(undefined);
          } else {
            delegate("edit-security-groups", target);
          }
        }}
        editSecurityGroups={draft && {
          ifMatch: saveFailure ? "" : data === reference ? '"nic-dev-1"' : '"nic-edge-2"',
          selectedGroupIds: draft,
          failure: saveFailure,
          onSelectionChange: setDraft,
          onSave: viewer || params.has("read-only") ? undefined : intent => {
            window.observeNetworking?.({ action: "updateOrbInterface", intent });
            if (params.has("stale")) setSaveFailure("The interface changed. Reload it before saving again.");
            else setDraft(undefined);
          },
          onCancel: target => {
            window.observeNetworking?.({ action: "cancel-security-groups", target });
            setDraft(undefined);
          },
        }}
        onAddRecord={viewer ? undefined : target => delegate("add-record", target)}
        onOpenSubnet={target => delegate("open-subnet", target)}
        onOpenSecurityGroups={target => delegate("open-security-groups", target)}
      />}
      {action && <p role="status">{action}</p>}
    </main>
  </AppShell>;
}

const root = document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
