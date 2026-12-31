// Mounts N9 from the Networking rail with two synthetic project scopes.
import { ArrowLeftRight, ExternalLink, LayoutGrid, Link, Search, Shield } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MovePublicIp } from "../../app/project/public-ips/move-public-ip";
import { PublicIpRows, type PublicIpAction, type PublicIpRow, type PublicIpRowsProps } from "../../app/project/public-ips/public-ip-rows";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";

declare global {
  interface Window {
    observePublicIpAction?: (action: PublicIpAction) => void;
  }
}

const routes = [
  { id: "vpcs", label: "VPCs", icon: <LayoutGrid size={16} /> },
  { id: "groups", label: "Security groups", icon: <Shield size={16} /> },
  { id: "public-ips", label: "Pseudo public IPs", icon: <ExternalLink size={16} /> },
  { id: "virtual-ips", label: "Virtual IPs", icon: <ArrowLeftRight size={16} /> },
  { id: "dns", label: "DNS records", icon: <Link size={16} /> },
];

function Fixture() {
  const alternate = new URLSearchParams(location.search).has("alternate");
  const project = alternate ? { id: "project-edge", name: "edge-cache" } : { id: "project-ml", name: "ml" };
  const pool = alternate ? { id: "pool-dmz", name: "dmz-lan" } : { id: "pool-home", name: "home-lan" };
  const [open, setOpen] = useState(false);
  const [move, setMove] = useState<PublicIpRow>();
  const [destination, setDestination] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"ascending" | "descending">("descending");
  const [pageSize, setPageSize] = useState(alternate ? 10 : 25);
  const [columns, setColumns] = useState<PublicIpRowsProps["view"]["visibleColumns"]>([
    "pool", "orb", "privateIp", "vpc", "node", "since",
  ]);

  const examples = alternate
    ? [
      ["allocation-edge", "192.0.2.40", "edge-proxy", "10.1.0.2", "relay", "2027-01-08"],
      ["allocation-idle", "192.0.2.41", "", "", "", "2027-01-07"],
    ]
    : [
      ["allocation-dev", "10.10.40.121", "dev-1", "10.0.1.21", "forge-1", "2026-12-02"],
      ["allocation-train", "10.10.40.130", "train-3", "10.0.1.30", "forge-1", "2026-11-28"],
      ["allocation-web", "10.10.40.113", "web-1", "10.0.1.13", "hestia", "2026-11-18"],
    ];

  const rows = examples.map(([id, address, name, privateIp, nodeName, date]): PublicIpRow => ({
    id, address, pool, project_id: project.id,
    attached_to: name ? { id: `orb-${name}`, name } : null,
    private_ip: privateIp || null,
    allocated_at: `${date}T12:00:00Z`,
    vpcName: name ? (alternate ? "edge" : "default") : undefined,
    nodeName: nodeName || undefined,
    orbHref: name ? `/project/orbs/?project=${project.id}&id=orb-${name}` : undefined,
    can: {
      getPublicIp: true, assignPublicIp: !alternate, unassignPublicIp: alternate,
      releasePublicIp: !alternate,
    },
  }));
  const filtered = rows.filter(row => row.address.includes(query));
  filtered.sort((a, b) => (sort === "ascending" ? 1 : -1) * a.address.localeCompare(b.address, "en", { numeric: true }));

  function onAction(action: PublicIpAction) {
    void window.observePublicIpAction?.(action);
    if (action.operation === "assignPublicIp") {
      setDestination("");
      setMove(rows.find(row => row.id === action.publicIpId));
    }
    if (action.operation === "listPublicIps") {
      const { change } = action;
      if ("query" in change) setQuery(change.query);
      if ("sort" in change) setSort(change.sort);
      if ("pageSize" in change) setPageSize(change.pageSize);
    }
  }

  const menu = <NavRail label="Networking" onActivate={(item, event) => {
    event.preventDefault();
    setOpen(item.id === "public-ips");
  }} items={routes.map(item => ({
    ...item, group: "Networking", href: `#${item.id}`,
    current: (open ? item.id === "public-ips" : item.id === "vpcs") ? "page" : undefined,
  }))} />;

  return <AppShell menu={menu} menuPlacement="rail" services={<span>Services</span>}
    project={<strong>{project.name}</strong>}
    search={<span style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
      <Search size={14} aria-hidden="true" /> Search resources, services and docs
    </span>}>
    {open ? <PublicIpRows
      project={project} vpcHref="#vpcs" pools={[{ ...pool, is_default: true }]}
      page={{ items: filtered, total_size: filtered.length }}
      quota={{ used: rows.length, limit: alternate ? 8 : 5 }} canAllocate={!alternate}
      view={{ query, sort, visibleColumns: columns, pageNumber: 1, first: 1, pageSize, pageSizes: [10, 25, 50] }}
      onColumnChange={(column, visible) => setColumns(current =>
        visible ? [...current, column] : current.filter(value => value !== column))}
      onAction={onAction}
    /> : <main className="route-shell"><h1>VPC</h1></main>}
    {move?.attached_to && <MovePublicIp projectId={project.id}
      publicIp={{ id: move.id, address: move.address, etag: '"fixture"', currentOrb: move.attached_to }}
      candidates={[{ id: "orb-scratch", name: "scratch-2", nodeName: "hestia" }]}
      canMove destinationId={destination} onDestinationChange={setDestination}
      onCancel={() => setMove(undefined)} onSubmit={() => { throw new Error("Unexpected submission in the N9 fixture"); }}
    />}
  </AppShell>;
}

const root = document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
