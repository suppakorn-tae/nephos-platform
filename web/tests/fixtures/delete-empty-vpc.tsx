// Mounts N19 from the VPC row action using synthetic VPCs and permissions.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { VpcsView, type VpcsState } from "../../app/project/vpcs/vpcs-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { allColumns, datasets } from "./vpcs";

type Ready = Extract<VpcsState, { kind: "ready" }>;
export const referenceVpc = {
  ...datasets.reference.rows[0], id: "vpc-spare", name: "lab-spare", status: "record_only", subnetCount: 0,
} as const;
export const alternateVpc = datasets.alternate.rows[0];

function Fixture() {
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const viewer = params.has("viewer");
  const data = alternate ? datasets.alternate : datasets.reference;
  const vpc = alternate ? alternateVpc : referenceVpc;
  const [showRail] = useState(() => !matchMedia("(max-width: 47.999rem)").matches);
  const [filters, setFilters] = useState<Ready["filters"]>({ query: "", status: "" });
  const [reviewed, setReviewed] = useState<string>();
  const [deleted, setDeleted] = useState<string>();
  const idle = () => {};

  function confirmDelete(id: string) {
    const confirms = JSON.parse(sessionStorage.getItem("n19-confirms") ?? "[]") as string[];
    sessionStorage.setItem("n19-confirms", JSON.stringify([...confirms, id]));
    setReviewed(undefined);
    setDeleted(id);
  }

  const rows = (alternate ? data.rows : [vpc, ...data.rows.slice(1)]).filter(row =>
    row.id !== deleted && (!filters.status || row.status === filters.status) &&
    [row.name, row.cidr].some(value => value.includes(filters.query))).map(row => ({
    ...row, onOpen: idle,
    actions: viewer ? undefined : {
      ...(row.sharedIntoScope ? {} : { rename: idle, share: idle }),
      subnets: idle, reviewDelete: row.id === vpc.id ? setReviewed : undefined,
    },
  }));

  return <AppShell menuPlacement="rail" project={<span>{data.projectName}</span>}
    menu={showRail && <NavRail label="VPC navigation" items={[{
      id: "vpcs", label: "VPCs", group: "Networking", href: "/project/vpcs/", current: "page",
      icon: <span className="services-menu-icon" data-service="vpc" />,
    }]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={idle} onActivate={idle} onToggleFavorite={idle} />}>
    <VpcsView projectName={data.projectName} state={{
      kind: "ready", rows, filters, total: rows.length, sort: "descending", visibleColumns: allColumns,
      onFiltersChange: setFilters, onRefresh: idle, onCreate: viewer ? undefined : idle,
      onSortChange: idle, onColumnChange: idle, onPageSizeChange: idle,
      cursor: { number: 1, first: 1, last: rows.length, size: data.size, sizes: [data.size] },
      emptyDelete: reviewed === vpc.id ? {
        vpc,
        onClose: () => setReviewed(undefined),
        onConfirm: params.has("revoked") ? undefined : confirmDelete,
      } : undefined,
    }} />
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
