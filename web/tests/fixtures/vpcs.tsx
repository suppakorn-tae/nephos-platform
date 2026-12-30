// Mounts N1 through the existing Services entry with synthetic project data and permissions.
import { useLayoutEffect, useRef, useState } from "react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { VpcsView, type VpcRow, type VpcsState } from "../../app/project/vpcs/vpcs-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";

type Ready = Extract<VpcsState, { kind: "ready" }>;
type Result = "ready" | "loading" | "error" | "denied" | "stale";
type Data = { projectName: string; rows: VpcRow[]; member: boolean; size: number; result: Result };

declare global {
  var n1Fixture: "reference" | "alternate";
  var n1Result: Result;
  var n1Actions: [string, string?][];
}

const ml = { id: "project-ml", name: "ml" };
const edge = { id: "project-edge", name: "edge-observability" };

export const datasets: Record<"reference" | "alternate", Data> = {
  reference: {
    projectName: ml.name, member: true, size: 25, result: "ready",
    rows: [
      { id: "vpc-default", name: "default", cidr: "10.0.0.0/16", status: "active",
        owner: ml, subnetCount: 1, sharedWith: [] },
      { id: "vpc-training", name: "train-net", cidr: "10.20.0.0/16", status: "active",
        owner: ml, subnetCount: 2, sharedWith: [{ id: "project-course", name: "course-sen201" }] },
      { id: "vpc-legacy", name: "lab-legacy", cidr: "192.168.50.0/24", status: "in_conflict",
        owner: ml, subnetCount: 1, sharedWith: [],
        conflictReason: "An admin reserved 192.168.50.0/24 for the home LAN after this VPC was made. It keeps running, and new Orbs can’t join it." },
      { id: "vpc-dns", name: "dns-shared", cidr: "10.99.0.0/24", status: "active",
        owner: { id: "project-dns", name: "shared-dns" }, subnetCount: 1, sharedIntoScope: true },
    ],
  },
  alternate: {
    projectName: edge.name, member: false, size: 2, result: "ready",
    rows: [
      { id: "vpc-gateway", name: "gateway-network-with-a-long-name-for-the-edge-project", cidr: "172.31.0.0/20",
        status: "record_only", owner: edge, subnetCount: 0 },
      { id: "vpc-camera", name: "camera", cidr: "172.26.128.0/17", status: "active",
        owner: edge, subnetCount: 7, sharedWith: [{ id: "project-dev", name: "edge-devices" }] },
      { id: "vpc-archive", name: "archive", cidr: "172.28.0.0/16", status: "active",
        owner: edge, sharedWith: [] },
    ],
  },
};

export const allColumns: Ready["visibleColumns"] = ["range", "subnets", "owner", "sharing", "status"];

export function VpcsFixture() {
  const data = datasets[globalThis.n1Fixture];
  const open = location.pathname === "/project/vpcs/";
  const heading = useRef<HTMLHeadingElement>(null);
  const [result, setResult] = useState(data.result);
  const [filters, setFilters] = useState<Ready["filters"]>({ query: "", status: "" });
  const [sort, setSort] = useState<Ready["sort"]>("descending");
  const [columns, setColumns] = useState(allColumns);
  const [selectedId, setSelectedId] = useState<string>();
  const [reviewedId, setReviewedId] = useState<string>();
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(data.size);
  const record = (action: string) => (id?: string) => globalThis.n1Actions.push(id ? [action, id] : [action]);
  const read = () => setResult(globalThis.n1Result);
  const exit = () => location.assign("/n1-fixture/");
  useLayoutEffect(() => { if (open) heading.current?.focus(); }, [open]);

  const rows = data.rows.map(row => row.id === reviewedId ? { ...row, name: `${row.name}-updated` } : row);
  const matching = rows.filter(row =>
    (!filters.status || filters.status === row.status) &&
    [row.name, row.cidr].some(value => value.includes(filters.query.toLowerCase())));
  const ordered = matching.toSorted((a, b) => sort === "ascending"
    ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name));
  const first = (page - 1) * size;
  const ready: Ready = {
    kind: "ready",
    rows: ordered.slice(first, first + size).map(row => ({
      ...row,
      onOpen: id => { setSelectedId(id); record("open")(id); },
      actions: {
        subnets: record("subnets"),
        ...(data.member && !row.sharedIntoScope ? {
          rename: record("rename"), share: record("share"), reviewDelete: record("reviewDelete"),
        } : {}),
      },
    })),
    total: ordered.length, filters, sort, selectedId, visibleColumns: columns,
    cursor: {
      number: page, first: first + 1, last: Math.min(first + size, ordered.length), size, sizes: [2, 10, 25],
      previous: page > 1 ? () => setPage(page - 1) : undefined,
      next: first + size < ordered.length ? () => setPage(page + 1) : undefined,
    },
    onRefresh: read,
    onCreate: data.member ? record("create") : undefined,
    onFiltersChange: value => { setFilters(value); setPage(1); },
    onSortChange: value => { setSort(value); setPage(1); },
    onColumnChange: (column, visible) => setColumns(current =>
      visible ? [...current, column] : current.filter(value => value !== column)),
    onPageSizeChange: value => { setSize(value); setPage(1); },
  };

  let state: VpcsState = ready;
  if (result === "loading") state = { kind: "loading" };
  if (result === "error") state = { kind: "error", instruction: "Try reading the project VPCs again.",
    requestId: "n1-list-failed", onRetry: read };
  if (result === "denied") state = { kind: "denied", instruction: "Ask a project owner to restore your access.",
    exit: { label: "Back to project", onExit: exit } };
  if (result === "stale") ready.staleDelete = {
    id: "vpc-legacy", name: "lab-legacy",
    onRefreshAndReview: id => {
      record("refreshAndReview")(id);
      setReviewedId(id);
      setSelectedId(id);
      read();
    },
  };

  return <AppShell menuPlacement="rail"
    menu={open && !matchMedia("(max-width: 47.999rem)").matches && <NavRail label="VPC navigation" items={[{
      id: "vpcs", label: "VPCs", group: "Networking", href: "/project/vpcs/", current: "page",
      icon: <span className="services-menu-icon" data-service="vpc" />,
    }]} onActivate={(_, event) => { event.preventDefault(); heading.current?.focus(); }} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{data.projectName}</span>}>
    {open ? <VpcsView projectName={data.projectName} state={state} onBackToProject={exit} headingRef={heading} />
      : <main className="route-shell"><h1>{data.projectName}</h1></main>}
  </AppShell>;
}
