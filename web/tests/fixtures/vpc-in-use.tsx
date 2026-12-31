import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { VpcsView, type VpcsState } from "../../app/project/vpcs/vpcs-view";
import type { BlockedVpcDelete } from "../../app/project/vpcs/vpc-in-use";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { allColumns, datasets } from "./vpcs";

type Ready = Extract<VpcsState, { kind: "ready" }>;
export const referenceVpc = datasets.reference.rows[1];
export const alternateVpc = {
  ...datasets.alternate.rows[1],
  name: "camera-ingest",
  subnetCount: 1,
  sharedWith: [{ id: "research", name: "research-systems-consumer-west" }, { id: "qa", name: "qa" }],
};
export const resourceInUse = { status: 409, code: "RESOURCE_IN_USE" } satisfies BlockedVpcDelete["problem"];

function Fixture() {
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const data = alternate ? datasets.alternate : datasets.reference;
  const vpc = alternate ? alternateVpc : referenceVpc;
  // Keep the collection mounted when the test resizes an open drawer.
  const [showRail] = useState(() => !matchMedia("(max-width: 47.999rem)").matches);
  const [filters, setFilters] = useState<Ready["filters"]>({ query: "", status: "" });
  const [blocked, setBlocked] = useState(false);
  const [details, setDetails] = useState<string>();
  const idle = () => {};

  // The test owner supplies the observed deleteVpc refusal after the review entry.
  function reviewDelete(id: string) {
    const reviews = JSON.parse(sessionStorage.getItem("n18-reviewed") ?? "[]") as string[];
    sessionStorage.setItem("n18-reviewed", JSON.stringify([...reviews, id]));
    setBlocked(true);
  }

  function showDetails(id: string) {
    sessionStorage.setItem("n18-details", id);
    setBlocked(false);
    setDetails(id);
  }

  const rows = data.rows.map(row => row.id === vpc.id ? vpc : row).filter(row =>
    (!filters.status || row.status === filters.status) &&
    [row.name, row.cidr].some(value => value.includes(filters.query))).map(row => ({
    ...row, onOpen: showDetails, actions: row.id === vpc.id && !params.has("viewer") ? { reviewDelete } : undefined,
  }));

  return <AppShell menuPlacement="rail" project={<span>{data.projectName}</span>}
    menu={showRail && <NavRail label="VPC navigation" items={[{
      id: "vpcs", label: "VPCs", group: "Networking", href: "/project/vpcs/", current: "page",
      icon: <span className="services-menu-icon" data-service="vpc" />,
    }]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={idle} onActivate={idle} onToggleFavorite={idle} />}>
    {details ? <main className="route-shell"><h1 tabIndex={-1} ref={heading => { heading?.focus(); }}>
      {rows.find(row => row.id === details)?.name} details
    </h1></main> : <VpcsView projectName={data.projectName} state={{
      kind: "ready", rows, filters, total: rows.length, sort: "descending", visibleColumns: allColumns,
      onFiltersChange: setFilters, onRefresh: idle, onCreate: params.has("viewer") ? undefined : idle,
      onSortChange: idle, onColumnChange: idle, onPageSizeChange: idle,
      cursor: { number: 1, first: 1, last: rows.length, size: data.size, sizes: [data.size] },
      blockedDelete: blocked ? {
        vpc, problem: alternate ? { ...resourceInUse, request_id: "req-n18-alternate" } : resourceInUse,
        onClose: () => setBlocked(false), onBackToDetails: params.has("lost-details") ? undefined : showDetails,
      } : undefined,
    }} />}
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
