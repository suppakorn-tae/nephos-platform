// Drives the N7 Add rule entry with synthetic scopes, permissions and responses.
import { LayoutGrid, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import type { AddSecurityRuleDraft, AddSecurityRuleIntent, AddSecurityRuleState } from "../../app/project/security-groups/add-security-rule";
import { SecurityGroupActions } from "../../app/project/security-groups/security-group-actions";
import type { SecurityGroupPresetsState } from "../../app/project/security-groups/security-group-presets";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";

const tcp = { direction: "ingress", protocol: "tcp", remote_cidr: "0.0.0.0/0" } as const;
const reference: SecurityGroupPresetsState["group"] = {
  id: "group-web", name: "web", etag: '"web-rev"', vpc: { id: "vpc-default", name: "default" },
  used_by: [{ id: "orb-web", name: "web-1" }, { id: "orb-dev", name: "dev-1" }],
  rules: [
    { ...tcp, id: "rule-http", port_from: 80, description: "From preset web" },
    { ...tcp, id: "rule-https", port_from: 443, description: "From preset web" },
    { ...tcp, id: "rule-dev", port_from: 8080, remote_cidr: "10.0.1.0/24", description: "Dev server, added by Tae" },
  ],
};
const alternateGroup: SecurityGroupPresetsState["group"] = {
  id: "group-telemetry", name: "field-telemetry", etag: '"telemetry-rev"',
  vpc: { id: "vpc-research", name: "research-net" }, rules: [],
};
const collectors = { id: "group-collectors", name: "Regional collectors" };

declare global {
  var n8Intents: AddSecurityRuleIntent[];
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const project = alternate ? { id: "project-lab", name: "lab" } : { id: "project-ml", name: "ml" };
  const group = alternate ? alternateGroup : reference;
  const initial: AddSecurityRuleDraft = alternate
    ? { protocol: "udp", ports: "4000-4010", peer: { kind: "group", id: collectors.id }, description: "Telemetry uplink" }
    : { protocol: "tcp", ports: "5432", peer: { kind: "cidr", value: "10.20.0.0/16" }, description: "Postgres from train-net" };
  const [tab, setTab] = useState<SecurityGroupPresetsState["tab"]>(alternate ? "egress" : "ingress");
  const [trigger, setTrigger] = useState<HTMLButtonElement>();
  const [draft, setDraft] = useState(initial);
  const [failure, setFailure] = useState<AddSecurityRuleState["failure"]>();
  const [refreshed, setRefreshed] = useState(false);

  return <AppShell menuPlacement="rail" project={<span>{project.name}</span>}
    menu={<NavRail label="VPC navigation" items={[
      { id: "vpcs", label: "VPCs", href: "#vpcs", group: "VPC", icon: <LayoutGrid size={16} /> },
      { id: "groups", label: "Security groups", href: "#groups", group: "VPC", icon: <ShieldCheck size={16} />, current: "page" },
    ]} onActivate={(_item, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}>
    <SecurityGroupActions project={project} groups={[]} detailState={{
      group: refreshed ? { ...group, etag: '"telemetry-reloaded"' } : group,
      tab, onTabChange: setTab, onMenuChange: () => {}, onBackToGroups: () => {},
      onAddRule: params.has("viewer") ? undefined : (_intent, entry) => {
        setDraft(initial);
        setFailure(undefined);
        setTrigger(entry);
      },
      addRuleState: trigger ? {
        draft, failure, returnFocusTo: trigger, peerGroups: alternate ? [collectors] : undefined,
        onCancel: () => setTrigger(undefined),
        onDraftChange: next => {
          setDraft(next);
          if (failure?.kind !== "stale") setFailure(undefined);
        },
        onSubmit: intent => {
          globalThis.n8Intents.push(intent);
          if (intent.body.port_from === 80) {
            setFailure({ kind: "ports", message: "TCP 80 from 0.0.0.0/0 already exists in web." });
          } else if (alternate && !refreshed) {
            setFailure({ kind: "stale", message: "The group changed. Reload it and review this rule before adding it.",
              onRefresh: () => { setRefreshed(true); setFailure(undefined); } });
          } else {
            setTrigger(undefined);
          }
        },
      } : undefined,
    }} />
  </AppShell>;
}

globalThis.n8Intents = [];
const root = document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
