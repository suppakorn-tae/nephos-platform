// Mounts N3 through the VPC collection with synthetic reads and owner-controlled actions.
import { useLayoutEffect, useRef, useState } from "react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { VpcsView, type VpcsState } from "../../app/project/vpcs/vpcs-view";
import type { VpcSubnetsState } from "../../app/project/vpcs/vpc-subnets";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { allColumns, datasets } from "./vpcs";

declare global {
  var n3Scenario: "reference" | "viewer" | "retry";
  var n3Intent: (intent: [string, ...string[]]) => void;
}

const idle = () => {};
const record = (verb: string) => (...ids: string[]) => globalThis.n3Intent([verb, ...ids]);
const referenceSubnets = [
  { id: "subnet-train-a", name: "train-a", cidr: "10.20.1.0/24", gateway_ip: "10.20.1.1",
    free_addresses: 245, total_addresses: 251, orbCount: 2, natEnabled: true },
  { id: "subnet-train-b", name: "train-b", cidr: "10.20.2.0/24", gateway_ip: "10.20.2.1",
    free_addresses: 249, total_addresses: 251, orbCount: 1, natEnabled: false },
];
const viewerSubnets = [
  { id: "subnet-camera-east", name: "camera-east", cidr: "172.26.132.0/27", gateway_ip: "172.26.132.1",
    free_addresses: 0, total_addresses: 27, orbCount: 0 },
  { id: "subnet-camera-west", name: "camera-west", cidr: "172.26.133.0/28", gateway_ip: "172.26.133.1" },
];

export function VpcSubnetsFixture() {
  const scenario = globalThis.n3Scenario;
  const viewer = scenario === "viewer";
  const data = datasets[viewer ? "alternate" : "reference"];
  const [selectedId, setSelectedId] = useState(() => new URLSearchParams(location.search).get("id") ?? undefined);
  const [failed, setFailed] = useState(scenario === "retry");
  const [sort, setSort] = useState<"ascending" | "descending">("ascending");
  const [filters, setFilters] = useState<Extract<VpcsState, { kind: "ready" }>["filters"]>({ query: "", status: "" });
  const returnTo = useRef<string>(null);
  useLayoutEffect(() => {
    if (!selectedId && returnTo.current) {
      const trigger = globalThis.document.querySelector<HTMLButtonElement>(
        `[data-action="subnets"][aria-label=${JSON.stringify(returnTo.current)}]`);
      trigger?.focus();
      returnTo.current = null;
    }
  }, [selectedId]);

  function select(id?: string) {
    const url = new URL(location.href);
    if (id) {
      url.searchParams.set("id", id);
      url.searchParams.set("tab", "subnets");
    } else {
      url.searchParams.delete("id");
      url.searchParams.delete("tab");
    }
    history.replaceState(null, "", url);
    setSelectedId(id);
  }

  const selected = data.rows.find(row => row.id === selectedId);
  const subnets: VpcSubnetsState | undefined = selected && {
    kind: "ready",
    vpc: { id: selected.id, name: selected.name, owner_project: selected.owner, cidr: selected.cidr, state: selected.status },
    onBack: () => {
      returnTo.current = `View subnets for ${selected.name}`;
      select();
      record("back")(selected.id);
    },
    onOpenTab: viewer ? { activity: record("activity") } : {
      sharing: record("sharing"), securityGroups: record("groups"), virtualIps: record("ips"), activity: record("activity"),
    },
    onShare: viewer ? undefined : record("share"),
    onRenameVpc: viewer ? undefined : record("rename-vpc"),
    onAddSubnet: viewer ? undefined : record("add-subnet"),
    subnets: failed ? {
      kind: "error", instruction: "The subnet inventory is temporarily unavailable.", requestId: "test-req-n3",
      onRetry: () => { record("retry")(selected.id); setFailed(false); },
    } : {
      kind: "ready", total_size: 2,
      nameSort: { direction: sort, onChange: setSort },
      items: (viewer ? viewerSubnets : referenceSubnets).toSorted((a, b) =>
        sort === "ascending" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)).map(row => viewer ? row : {
        ...row, onRename: record("rename-subnet"), onReviewDelete: record("review-subnet-delete"),
      }),
    },
  };

  const rows = data.rows.filter(row => row.name.includes(filters.query)).map(row => ({
    ...row,
    actions: { subnets: (id: string) => {
      select(id);
      record("open")(id);
    } },
  }));
  return <AppShell menuPlacement="rail" project={<span>{data.projectName}</span>}
    menu={!matchMedia("(max-width: 47.999rem)").matches && <NavRail label="VPC navigation" items={[{
      id: "vpcs", label: "VPCs", group: "Networking", href: "/project/vpcs/", current: "page",
      icon: <span className="services-menu-icon" data-service="vpc" />,
    }]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={idle} onActivate={idle} onToggleFavorite={idle} />}>
    <VpcsView projectName={data.projectName} onBackToProject={record("project")} state={{
      kind: "ready", rows, filters, total: rows.length, sort: "ascending", visibleColumns: allColumns,
      cursor: { number: 1, first: 1, last: rows.length, size: data.size, sizes: [data.size] },
      onRefresh: idle, onFiltersChange: setFilters, onSortChange: idle, onColumnChange: idle, onPageSizeChange: idle,
      subnets,
    }} />
  </AppShell>;
}
