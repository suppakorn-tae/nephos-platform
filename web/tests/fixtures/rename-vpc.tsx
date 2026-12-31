// Mounts N17 from the existing row callback or a synthetic VPC detail.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { RenameVpc, type RenameVpcFailure, type RenameVpcIntent } from "../../app/project/vpcs/rename-vpc";
import { VpcsView } from "../../app/project/vpcs/vpcs-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { RouteShell } from "../../components/route-shell";
import { Button } from "../../components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../components/ui/dropdown-menu";
import { StatusBadge } from "../../components/ui/status-badge";
import { alternateData, referenceData } from "./add-subnet";

export const reference = { ...referenceData, projectId: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", etag: '"vpc-v1"' };
export const alternate = { ...alternateData, projectId: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b17", etag: '"vpc-v12"' };

type Result = { status: 200 } | { status: 409 | 412 | 503; instruction: string; requestId: string };
type Scope = Pick<RenameVpcIntent, "projectId" | "vpcId">;

declare global {
  interface Window {
    observeRenameVpc?: (intent: RenameVpcIntent) => Promise<Result>;
    refreshRenameVpc?: (scope: Scope) => Promise<{ name: string; etag: string }>;
  }
}

const idle = () => {};

function Fixture() {
  const params = new URLSearchParams(location.search);
  const data = params.has("alternate") ? alternate : reference;
  const canRename = !params.has("viewer");
  const [vpc, setVpc] = useState(data.vpc);
  const [etag, setEtag] = useState(data.etag);
  const [draftName, setDraftName] = useState(vpc.name);
  const [returnFocusTo, setReturnFocusTo] = useState<HTMLElement>();
  const [failure, setFailure] = useState<RenameVpcFailure>();
  const [pending, setPending] = useState(false);
  const more = useRef<HTMLButtonElement>(null);

  function open(entry: HTMLElement | null, id: string) {
    if (!entry || !canRename || id !== vpc.id) return;
    setDraftName(vpc.name);
    setFailure(undefined);
    setReturnFocusTo(entry);
  }

  async function refresh(scope: Scope) {
    setPending(true);
    try {
      const latest = await window.refreshRenameVpc?.(scope);
      if (latest) {
        setVpc(current => ({ ...current, name: latest.name }));
        setEtag(latest.etag);
        setFailure(undefined);
      }
    } finally {
      setPending(false);
    }
  }

  async function submit(intent: RenameVpcIntent) {
    setPending(true);
    try {
      const result = await window.observeRenameVpc?.(intent) ?? { status: 200 };
      if (result.status === 200) {
        setVpc(current => ({ ...current, name: intent.patch.name }));
        setReturnFocusTo(undefined);
        return;
      }
      const { instruction, requestId, status } = result;
      setFailure(status === 409 ? { kind: "rejected", instruction, requestId } : {
        kind: "review", instruction, requestId, onRecover: refresh,
        actionLabel: status === 412 ? "Refresh and review" : "Retry",
      });
    } finally {
      setPending(false);
    }
  }

  return <AppShell menuPlacement="rail" project={<span>{vpc.owner}</span>}
    menu={<NavRail label="VPC navigation" onActivate={(_, event) => event.preventDefault()} items={[
      { id: "vpcs", label: "VPCs", href: "#vpcs", group: "VPC", current: "page",
        icon: <span className="services-menu-icon" data-service="vpc" aria-hidden="true" /> },
    ]} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={idle} onActivate={idle} onToggleFavorite={idle} />}>
    {params.has("collection") ? <VpcsView projectName={vpc.owner} state={{
      kind: "ready",
      rows: [{ ...vpc, owner: { id: data.projectId, name: vpc.owner }, status: "active",
        subnetCount: data.subnets.length, sharedWith: [],
        actions: canRename ? { rename: id => open(document.activeElement as HTMLElement, id) } : undefined }],
      filters: { query: "", status: "" }, sort: "ascending", total: 1,
      visibleColumns: ["range", "subnets", "owner", "status"],
      cursor: { number: 1, first: 1, last: 1, size: 25, sizes: [25] },
      onRefresh: idle, onFiltersChange: idle, onSortChange: idle, onColumnChange: idle, onPageSizeChange: idle,
    }} /> : <RouteShell scope="public" className="n1">
      <nav aria-label="Breadcrumb">{vpc.owner} › VPC › VPCs › {vpc.name}</nav>
      <header style={{ justifyContent: "space-between" }}>
        <h1>{vpc.name} <StatusBadge variant="success">Healthy</StatusBadge></h1>
        {canRename && <DropdownMenu>
          <DropdownMenuTrigger asChild><Button ref={more}>More</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => open(more.current, vpc.id)}>Rename</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>}
      </header>
      <p className="n1-intro">Owner project {vpc.owner} · <code>{vpc.cidr}</code></p>
      <nav aria-label="VPC sections" style={{ minBlockSize: "var(--row-height)", gap: "var(--gutter)",
        marginBlockEnd: "var(--panel-padding)", borderBlockEnd: "1px solid var(--line)" }}>
        <strong style={{ color: "var(--accent-text)" }}>Subnets</strong>
        <span>Sharing</span><span>Security groups</span><span>Virtual IPs</span><span>Activity</span>
      </nav>
      <section className="n1-panel" aria-labelledby="n17-subnets" style={{ overflowX: "auto" }}>
        <header><h2 id="n17-subnets">Subnets <span>({data.subnets.length})</span></h2></header>
        <table style={{ tableLayout: "fixed", minInlineSize: "52rem" }}>
          <colgroup>
            <col style={{ width: "10rem" }} /><col style={{ width: "10rem" }} /><col style={{ width: "16rem" }} />
            <col style={{ width: "2.875rem" }} /><col style={{ width: "8.5rem" }} /><col />
          </colgroup>
          <thead><tr>{["Name", "Range", "Addresses", "Orbs", "Gateway", "NAT"].map(label =>
            <th key={label} scope="col" style={{ whiteSpace: "nowrap" }}>{label}</th>)}</tr></thead>
          <tbody>{data.subnets.map(row => <tr key={row.name} style={{ height: "var(--row-height)" }}>
            <th scope="row">{row.name}</th><td><code>{row.cidr}</code></td><td>{row.addresses}</td>
            <td>{row.orbs}</td><td><code>{row.gateway}</code></td><td>{row.nat}</td>
          </tr>)}</tbody>
        </table>
      </section>
    </RouteShell>}
    {returnFocusTo && <RenameVpc projectId={data.projectId} vpc={vpc} etag={etag} draftName={draftName}
      canRename={canRename} pending={pending} failure={failure} returnFocusTo={returnFocusTo}
      onCancel={() => setReturnFocusTo(undefined)}
      onNameChange={name => { setDraftName(name); if (failure?.kind === "rejected") setFailure(undefined); }}
      onSubmit={submit} />}
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
