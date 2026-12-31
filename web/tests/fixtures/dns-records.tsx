// Mounts N11 from the DNS rail entry and simulates the feature owner's scoped reads.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Globe, LayoutGrid } from "lucide-react";
import {
  DnsRecordsView, type DnsRecordAction, type DnsRecordRow, type DnsRecordsQuery,
} from "../../app/project/dns/dns-records-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";

const referenceRows: DnsRecordRow[] = [
  { id: "auto-a", name: "lb-1.train-net", type: "A", value: "10.20.1.11", ttl: 60, source: "automatic", canUpdate: true, canDelete: true },
  { id: "auto-ptr", name: "11.1.20.10.in-addr.arpa", type: "PTR", value: "lb-1.train-net", ttl: 60, source: "automatic" },
  { id: "manual-cname", name: "api.train-net", type: "CNAME", value: "lb-1.train-net", ttl: 300, source: "user", author: "Tae", canUpdate: true, canDelete: true },
  { id: "manual-srv", name: "_grpc._tcp.train-net", type: "SRV", value: "10 5 50051 lb-1.train-net", ttl: 300, source: "user", author: "Mai", canUpdate: true, canDelete: true },
  { id: "manual-txt", name: "train-net", type: "TXT", value: '"owner=ml"', ttl: 300, source: "user", author: "Tae", canUpdate: true, canDelete: true },
];

const alternateRows: DnsRecordRow[] = [
  { id: "manual-edge", name: "proxy.edge-net", type: "AAAA", value: "2001:db8::5", ttl: 900, source: "user", author: "Jo", canDelete: true },
  { id: "manual-label", name: "owner.edge-net", type: "TXT", value: "edge team", ttl: 120, source: "user", canUpdate: true },
];

const queryDefaults = { q: "", type: "", source: "" } as const;
export const reference = {
  projectName: "ml",
  vpcs: [{ id: "vpc-train", name: "train-net" }, { id: "vpc-research", name: "research-net" }],
  query: { ...queryDefaults, projectId: "project-ml", vpcId: "vpc-train", pageSize: 25 },
  rows: referenceRows,
};
export const alternate = {
  projectName: "edge",
  vpcs: [{ id: "vpc-edge", name: "edge-net" }],
  query: { ...queryDefaults, projectId: "project-edge", vpcId: "vpc-edge", pageSize: 1 },
  rows: alternateRows,
};

declare global {
  interface Window {
    observeDnsAction?: (action: DnsRecordAction) => void;
    observeDnsList?: (query: DnsRecordsQuery) => void;
  }
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const data = params.has("alternate") ? alternate : reference;
  const viewer = params.has("viewer");
  const compact = matchMedia("(width < 48rem)").matches;
  const [active, setActive] = useState(false);
  const [query, setQuery] = useState<DnsRecordsQuery>(data.query);
  const [failed, setFailed] = useState(params.has("failure"));
  const [nextAction, setNextAction] = useState(false);
  const rows = (query.vpcId === data.query.vpcId ? data.rows : []).filter(row =>
    (!query.type || query.type === row.type) && (!query.source || query.source === row.source) &&
    [row.name, row.value].some(value => value.toLowerCase().includes(query.q.toLowerCase())));
  if (query.orderBy) {
    const order = query.orderBy === "name asc" ? 1 : -1;
    rows.sort((a, b) => order * a.name.localeCompare(b.name));
  }
  const offset = Number(query.pageToken ?? 0);
  const page = {
    number: 1 + offset / query.pageSize, offset,
    previousToken: offset > query.pageSize ? String(offset - query.pageSize) : undefined,
    nextToken: offset + query.pageSize < rows.length ? String(offset + query.pageSize) : undefined,
  };

  function list(next: DnsRecordsQuery) {
    window.observeDnsList?.(next);
    setQuery(next);
    setFailed(false);
  }

  return <AppShell menuPlacement="rail" menu={<NavRail label="Project navigation" items={[
    { id: "dns", label: "DNS", href: "#dns", group: "Networking",
      current: active ? "page" : undefined, icon: <span className="services-menu-icon" data-service="dns" /> },
    { id: "vpc", label: "VPC", href: "#vpc", group: "Networking", icon: <Globe size={16} /> },
  ]} onActivate={(item, event) => {
    event.preventDefault();
    if (item.id === "dns") {
      window.observeDnsList?.(query);
      setActive(true);
    } else {
      setActive(false);
    }
  }} />}
    services={<span style={{ display: "inline-flex", alignItems: "center", gap: ".375rem" }}>
      <LayoutGrid size={14} aria-hidden="true" /> Services</span>}
    project={<strong>{data.projectName}</strong>}
    search={!compact && <Input className="form-field-control" type="search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" style={{ width: "min(30rem, 100%)", minHeight: "var(--control-height)",
        color: "var(--header-text)", background: "var(--header-control)", borderColor: "var(--header-border)" }} />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>} account={<span>TK</span>}>
    {active && <DnsRecordsView projectName={data.projectName} vpcs={data.vpcs} query={query}
      state={failed ? { kind: "error", instruction: "Try the current VPC again.", requestId: "dns-read-test" } :
        { kind: "ready", total: rows.length, page, rows: rows.slice(offset, offset + query.pageSize).map(row =>
          viewer ? { ...row, canUpdate: false, canDelete: false } : row) }}
      pageSizes={[1, 25, 50]} canAdd={!viewer} onList={list}
      showRecordActionHints={params.has("actions")}
      onAction={action => {
        window.observeDnsAction?.(action);
        if (action.kind === "add") setNextAction(true);
      }}
      headingRef={heading => { if (heading && document.activeElement?.getAttribute("href") === "#dns") heading.focus(); }} />}
    {nextAction && <p role="status">Add record requested</p>}
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
