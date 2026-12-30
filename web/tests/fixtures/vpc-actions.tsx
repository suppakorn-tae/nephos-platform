// Mounts N13 in the active VPC collection with permissions supplied by the fixture owner.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { VpcsView, type VpcsState } from "../../app/project/vpcs/vpcs-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { allColumns, datasets } from "./vpcs";

type List = Extract<VpcsState, { kind: "ready" }>;

export function vpcActionList(alternate: boolean, onReviewDelete: (id: string) => void,
  onOpenActions?: (id: string) => void): List {
  const data = alternate ? datasets.alternate : datasets.reference;
  const idle = () => {};
  const rows = data.rows.map(row => {
    const canReview = alternate ? row.id === "vpc-camera" : !row.sharedIntoScope;
    return {
      ...row,
      onOpen: idle,
      onOpenActions,
      actions: {
        subnets: idle,
        ...(canReview ? { rename: idle, share: idle, reviewDelete: onReviewDelete } : {}),
      },
    };
  });
  return {
    kind: "ready",
    rows,
    total: rows.length,
    filters: { query: "", status: "" },
    sort: "descending",
    visibleColumns: allColumns,
    cursor: { number: 1, first: 1, last: rows.length, size: data.size, sizes: [data.size] },
    onCreate: alternate ? undefined : idle,
    onRefresh: idle,
    onFiltersChange: idle,
    onSortChange: idle,
    onColumnChange: idle,
    onPageSizeChange: idle,
  };
}

function VpcActionsFixture() {
  const alternate = new URLSearchParams(location.search).has("alternate");
  const projectName = (alternate ? datasets.alternate : datasets.reference).projectName;
  const [filters, setFilters] = useState<List["filters"]>({ query: "", status: "" });
  const list = vpcActionList(alternate, id => {
    const reviews = JSON.parse(sessionStorage.getItem("n13-reviews") ?? "[]") as string[];
    sessionStorage.setItem("n13-reviews", JSON.stringify([...reviews, id]));
  }, id => sessionStorage.setItem("n13-opened", id));
  const rows = list.rows.filter(row =>
    (!filters.status || row.status === filters.status) &&
    [row.name, row.cidr].some(value => value.includes(filters.query)));
  return <AppShell menuPlacement="rail" project={<span>{projectName}</span>}
    menu={!matchMedia("(max-width: 47.999rem)").matches && <NavRail label="VPC navigation" items={[{
      id: "vpcs", label: "VPCs", group: "Networking", href: "/project/vpcs/", current: "page",
      icon: <span className="services-menu-icon" data-service="vpc" />,
    }]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}>
    <VpcsView projectName={projectName} state={{
      ...list, rows, filters, total: rows.length, onFiltersChange: setFilters,
      cursor: { ...list.cursor, last: rows.length },
    }} />
  </AppShell>;
}

const container = typeof document === "undefined" ? null : document.getElementById("fixture");
if (container) createRoot(container).render(<VpcActionsFixture />);
