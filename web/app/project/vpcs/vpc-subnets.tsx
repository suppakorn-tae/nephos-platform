// Renders N3 from authorized VPC and subnet reads and emits navigation and review intents.
"use client";

import { ChevronDown, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { NoPermission } from "../../../components/feedback/no-permission";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../../components/ui/dropdown-menu";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Page, Ref as ResourceRef } from "../../../data/contract";
import { statuses, type Status } from "./vpc-status";
import "./vpc-subnets.css";

// View fields from getVpc and listSubnets. Orb count and NAT are optional owner-supplied observations.
type Vpc = ResourceRef & { cidr: string; owner_project: ResourceRef; state: Status };
type VpcAction = (vpcId: string) => void;
type SubnetAction = (vpcId: string, subnetId: string) => void;

type SubnetRow = ResourceRef & {
  cidr: string;
  gateway_ip: string;
  free_addresses?: number;
  total_addresses?: number;
  orbCount?: number;
  natEnabled?: boolean;
  onRename?: SubnetAction;
  onReviewDelete?: SubnetAction;
};

const tabs = {
  sharing: "Sharing",
  securityGroups: "Security groups",
  virtualIps: "Virtual IPs",
  activity: "Activity",
} as const;
type Tab = keyof typeof tabs;
type Sort = "ascending" | "descending";
type Failure = { instruction: string; requestId?: string };
type ReadError = Failure & { kind: "error"; onRetry?: () => void };
type Loading = { kind: "loading" };
type SubnetList = Loading | ReadError | {
  kind: "ready";
  items: readonly SubnetRow[];
  total_size: Page["total_size"];
  nameSort?: { direction: Sort; onChange: (direction: Sort) => void };
};

export type VpcSubnetsState = { onBack: () => void } & (Loading | ReadError | (Failure & { kind: "denied" }) | {
  kind: "ready";
  vpc: Vpc;
  subnets: SubnetList;
  onOpenTab?: Partial<Record<Tab, VpcAction>>;
  onShare?: VpcAction;
  // Open the updateVpc and createSubnet editors. The owner handles write preconditions.
  onRenameVpc?: VpcAction;
  onAddSubnet?: VpcAction;
});

function AddressUsage({ free_addresses: free, total_addresses: total }: SubnetRow) {
  if (free === undefined || total === undefined) return "Unavailable";

  return <span className="n3-addresses">
    {total > 0 && <progress aria-hidden="true" value={total - free} max={total} />}
    <span>{free} of {total} free</span>
  </span>;
}

function SubnetsTable({ list, vpcId, titleId }: {
  list: Extract<SubnetList, { kind: "ready" }>;
  vpcId: string;
  titleId: string;
}) {
  const sort = list.nameSort;
  return <table role="table" aria-labelledby={titleId}>
    <thead role="rowgroup"><tr role="row">
      <th role="columnheader" scope="col" aria-sort={sort?.direction}>
        {sort ? <Button className="n3-plain" aria-label="Sort subnets by name"
          onClick={() => sort.onChange(sort.direction === "ascending" ? "descending" : "ascending")}>
          Name <span aria-hidden="true">{sort.direction === "ascending" ? "↑" : "↓"}</span>
        </Button> : "Name"}
      </th>
      <th role="columnheader" scope="col">Range</th>
      <th role="columnheader" scope="col">Addresses</th>
      <th role="columnheader" scope="col">Orbs</th>
      <th role="columnheader" scope="col">Gateway</th>
      <th role="columnheader" scope="col">NAT</th>
      <th role="columnheader" scope="col"><span className="visually-hidden">Actions</span></th>
    </tr></thead>
    <tbody role="rowgroup">{list.items.map(subnet => {
      const { id, name, cidr, gateway_ip: gateway, orbCount, natEnabled, onRename, onReviewDelete } = subnet;
      return <tr key={id} role="row">
        <th role="rowheader" scope="row">{name}</th>
        <td role="cell" data-label="Range"><code>{cidr}</code></td>
        <td role="cell" data-label="Addresses"><AddressUsage {...subnet} /></td>
        <td role="cell" data-label="Orbs"><span>{orbCount ?? "Unavailable"}</span></td>
        <td role="cell" data-label="Gateway"><code>{gateway}</code></td>
        <td role="cell" data-label="NAT"><span>{natEnabled === undefined ? "Unavailable" :
          <StatusBadge variant={natEnabled ? "success" : "neutral"}>{natEnabled ? "On" : "Off"}</StatusBadge>}</span></td>
        <td role="cell" className="n3-row-actions">
          {onRename && <Button className="n3-plain" aria-label={`Rename ${name}`} onClick={() => onRename(vpcId, id)}>
            <Pencil aria-hidden="true" />Rename
          </Button>}
          {onReviewDelete && <Button className="n3-plain n3-delete" aria-label={`Delete ${name}`}
            onClick={() => onReviewDelete(vpcId, id)}><Trash2 aria-hidden="true" />Delete</Button>}
        </td>
      </tr>;
    })}</tbody>
  </table>;
}

function ReadFailure({ title, state }: { title: string; state: ReadError }) {
  return <ErrorState title={title} instruction={state.instruction} requestId={state.requestId}
    action={state.onRetry && <Button onClick={state.onRetry}>Retry</Button>} />;
}

function SubnetPanel({ state }: { state: Extract<VpcSubnetsState, { kind: "ready" }> }) {
  const titleId = useId();
  const { vpc, subnets, onAddSubnet } = state;

  return <section className="n3-panel" aria-labelledby={titleId} aria-busy={subnets.kind === "loading"}>
    <header>
      <h2 id={titleId}>Subnets {subnets.kind === "ready" && <span>({subnets.total_size})</span>}</h2>
      {onAddSubnet && subnets.kind === "ready" && <Button variant="primary" onClick={() => onAddSubnet(vpc.id)}>
        <Plus aria-hidden="true" />Add subnet
      </Button>}
    </header>
    {subnets.kind === "loading" && <Skeleton label="Loading subnets…" />}
    {subnets.kind === "error" && <ReadFailure title="Couldn’t load subnets" state={subnets} />}
    {subnets.kind === "ready" && (subnets.items.length
      ? <SubnetsTable list={subnets} vpcId={vpc.id} titleId={titleId} />
      : <EmptyState message="No subnets in this VPC." />)}
  </section>;
}

export function VpcSubnets({ state, projectName, onBackToProject }: {
  state: VpcSubnetsState;
  projectName: string;
  onBackToProject?: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const vpc = state.kind === "ready" ? state.vpc : undefined;
  const status = vpc && statuses[vpc.state];
  const vpcId = vpc?.id;
  useLayoutEffect(() => {
    heading.current?.focus();
  }, [vpcId]);

  return <RouteShell scope="public" className="n3">
    <nav className="n3-breadcrumb" aria-label="Breadcrumb">
      {onBackToProject ? <Button className="n3-plain" onClick={onBackToProject}>{projectName}</Button> : <span>{projectName}</span>}
      <span aria-hidden="true">›</span><span>VPC</span>
      <span aria-hidden="true">›</span><Button className="n3-plain" onClick={state.onBack}>VPCs</Button>
      {vpc && <><span aria-hidden="true">›</span><span aria-current="page">{vpc.name}</span></>}
    </nav>
    <div className="n3-resource">
      <div className="n3-title">
        <h1 ref={heading} tabIndex={-1}>{vpc?.name ?? "VPC details"}</h1>
        {status && <StatusBadge variant={status.tone}>{status.label}</StatusBadge>}
      </div>
      {state.kind === "ready" && <div className="n3-resource-actions">
        {state.onShare && <Button onClick={() => state.onShare?.(state.vpc.id)}><Link2 aria-hidden="true" />Share</Button>}
        {state.onRenameVpc && <DropdownMenu>
          <DropdownMenuTrigger asChild><Button>More <ChevronDown aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => state.onRenameVpc?.(state.vpc.id)}>
              <Pencil aria-hidden="true" />Rename VPC
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>}
    </div>
    {state.kind === "denied" && <NoPermission access={{ ...state, exit: { label: "Back to VPCs", onExit: state.onBack } }}>
      {null}
    </NoPermission>}
    {state.kind === "loading" && <Skeleton label="Loading VPC…" />}
    {state.kind === "error" && <ReadFailure title="Couldn’t load VPC" state={state} />}
    {state.kind === "ready" && <>
      <p className="n3-owner">Owner project {state.vpc.owner_project.name} · <code>{state.vpc.cidr}</code></p>
      <nav className="n3-tabs" aria-label="VPC sections">
        <span aria-current="page">Subnets</span>
        {(Object.keys(tabs) as Tab[]).map(tab => {
          const open = state.onOpenTab?.[tab];
          return open ? <Button key={tab} className="n3-plain" onClick={() => open(state.vpc.id)}>{tabs[tab]}</Button>
            : <span key={tab} aria-disabled="true">{tabs[tab]}</span>;
        })}
      </nav>
      <SubnetPanel state={state} />
    </>}
  </RouteShell>;
}
