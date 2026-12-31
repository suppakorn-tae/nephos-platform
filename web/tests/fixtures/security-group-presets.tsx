// Drives N6 → N7 with synthetic reads and records the action intents.
import { createRoot } from "react-dom/client";
import { useLayoutEffect, useRef, useState } from "react";
import { LayoutGrid, ShieldCheck } from "lucide-react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { SecurityGroupActions } from "../../app/project/security-groups/security-group-actions";
import type { SecurityGroupPresetsState } from "../../app/project/security-groups/security-group-presets";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";

const project = { id: "project-ml", name: "ml" };
const vpc = { id: "vpc-default", name: "default" };
const tcp = { direction: "ingress", protocol: "tcp", remote_cidr: "0.0.0.0/0" } as const;
const group: SecurityGroupPresetsState["group"] = {
  id: "group-web", name: "web", vpc, etag: '"web-rev"',
  used_by: [{ id: "orb-web", name: "web-1" }, { id: "orb-dev", name: "dev-1" }],
  rules: [
    { ...tcp, id: "rule-http", port_from: 80, description: "From preset web" },
    { ...tcp, id: "rule-https", port_from: 443, description: "From preset web" },
    { ...tcp, id: "rule-dev", port_from: 8080, remote_cidr: "10.0.1.0/24", description: "Dev server, added by Tae" },
  ],
};
const alternate: SecurityGroupPresetsState["group"] = {
  id: "group-metrics", name: "remote-telemetry-gateways", vpc: { id: "vpc-research", name: "research-net" },
  rules: [{ id: "rule-sync", direction: "egress", protocol: "udp", port_from: 4000, port_to: 4010,
    remote_group: { id: "group-collectors", name: "regional-collectors" }, description: "Telemetry uplink" }],
};
const presets = [
  { id: "preset-web", name: "web", rules: [{ ...tcp, port_from: 80 }, { ...tcp, port_from: 443 }] },
  { id: "preset-ssh", name: "ssh", rules: [{ ...tcp, port_from: 22 }] },
  { id: "preset-egress", name: "egress", rules: [{ ...tcp, direction: "egress", port_from: 443 }] },
];

declare global {
  var n7Actions: unknown[][];
}

function Fixture() {
  const viewer = new URLSearchParams(location.search).has("viewer");
  const selected = viewer ? alternate : group;
  const scope = viewer ? { id: "project-lab", name: "field-station" } : project;
  const [detail, setDetail] = useState(false);
  const [tab, setTab] = useState<SecurityGroupPresetsState["tab"]>("ingress");
  const [menu, setMenu] = useState<SecurityGroupPresetsState["openMenu"]>();
  const heading = useRef<HTMLHeadingElement>(null);
  const entry = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (detail) heading.current?.focus();
    else entry.current?.focus();
  }, [detail]);

  const record = (action: string) => (intent: unknown, trigger: HTMLButtonElement) =>
    globalThis.n7Actions.push([action, intent, trigger.textContent?.trim()]);

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="VPC navigation" items={[
      { id: "vpcs", label: "VPCs", href: "#vpcs", group: "VPC", icon: <LayoutGrid size={16} /> },
      { id: "groups", label: "Security groups", href: "#groups", group: "VPC", icon: <ShieldCheck size={16} />, current: "page" },
    ]} onActivate={(_item, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{scope.name}</span>}>
    <SecurityGroupActions project={scope} listState={{ kind: "ready" }} groups={[{
      ...selected, members: selected.used_by, outboundAllOpen: !viewer,
      commands: { details: (id, button) => {
        globalThis.n7Actions.push(["details", id]);
        entry.current = button;
        setTab("ingress");
        setDetail(true);
      } },
    }]} detailState={detail ? {
      group: selected, presets, tab, openMenu: menu, headingRef: heading, outboundAllOpen: viewer ? undefined : true,
      onMenuChange: setMenu,
      onTabChange: next => { setMenu(undefined); setTab(next); },
      onBackToGroups: () => { setMenu(undefined); setDetail(false); },
      ...(!viewer && {
        onApplyPreset: record("applyPreset"),
        onRename: record("updateSecurityGroup"),
        onReviewRemove: record("removeSecurityRule"),
        onAddRule: record("addSecurityRule"),
      }),
    } : undefined} />
  </AppShell>;
}

globalThis.n7Actions = [];
const root = document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
