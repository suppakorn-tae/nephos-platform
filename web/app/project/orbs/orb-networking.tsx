// Renders the C22 tab for the Orb details owner and emits scoped navigation intents.
"use client";

import { Plus, ShieldCheck } from "lucide-react";
import { useId } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { DnsRecordRow, DnsRecordsQuery } from "../dns/dns-records-view";
import { OrbEditSecurityGroups, type EditSecurityGroupsState, type InterfaceScope } from "./orb-edit-security-groups";
import "./orb-networking.css";

type Resource = { id: string; name: string };

// Projection of getOrb's interface with the display name resolved by the owner.
type OrbInterface = Resource & {
  vpc: Resource;
  subnet: Resource;
  private_ip: string;
  public_ip?: { address: string } | null;
  mac: string;
  security_groups?: readonly Resource[];
};

type ReadState<T> =
  | { kind: "ready"; rows: readonly T[]; total?: number }
  | { kind: "loading" }
  | { kind: "error"; instruction: string; requestId?: string; onRetry: () => void };

type VpcScope = Pick<DnsRecordsQuery, "projectId" | "vpcId">;

export type OrbNetworkingProps = {
  projectId: string;
  orb: Resource;
  networkInterface?: OrbInterface | null;
  /** Scoped listSecurityGroups and listDnsRecords results supplied by the owner. */
  securityGroups: ReadState<Resource>;
  dnsRecords: ReadState<Pick<DnsRecordRow, "id" | "name" | "type" | "value" | "source">>;
  /** When authorized, opens C36. The editor owner handles updateOrbInterface and If-Match. */
  onEditSecurityGroups?: (scope: InterfaceScope) => void;
  editSecurityGroups?: EditSecurityGroupsState;
  /** When authorized, opens N12. The editor owner handles createDnsRecord and idempotency. */
  onAddRecord?: (scope: VpcScope) => void;
  onOpenSubnet?: (scope: VpcScope & { subnetId: string }) => void;
  onOpenSecurityGroups?: (scope: VpcScope) => void;
};

export function OrbNetworking({
  projectId, orb, networkInterface, securityGroups, dnsRecords,
  onEditSecurityGroups, editSecurityGroups, onAddRecord, onOpenSubnet, onOpenSecurityGroups,
}: OrbNetworkingProps) {
  const titleId = useId();
  const nic = networkInterface;
  const vpcScope = nic && { projectId, vpcId: nic.vpc.id };
  const groupNames = new Map(securityGroups.kind === "ready"
    ? securityGroups.rows.map(group => [group.id, group.name]) : []);
  const groups = nic?.security_groups?.map(group => ({ ...group, name: groupNames.get(group.id) ?? group.name }));
  const path = nic && [
    { label: "Orb", name: orb.name },
    { label: "Virtual interface", name: nic.name },
    { label: "Subnet", name: nic.subnet.name },
    { label: "VPC", name: nic.vpc.name },
  ];

  const networking = <section className="orb-networking" aria-label="Networking">
    <section className="orb-network-panel" aria-labelledby={`${titleId}-interface`}>
      <header>
        <div>
          <h2 id={`${titleId}-interface`}>Virtual network interface (vNIC)</h2>
          {nic && <p>This vNIC connects your Orb to its subnet. Deleting the Orb also deletes the vNIC.</p>}
        </div>
        {nic && onEditSecurityGroups && <Button aria-disabled={securityGroups.kind !== "ready"}
          onClick={() => onEditSecurityGroups({ projectId, orbId: orb.id, interfaceId: nic.id })}>
          Edit security groups
        </Button>}
      </header>
      {nic && vpcScope ? <table role="table" aria-labelledby={`${titleId}-interface`}>
        <colgroup className="orb-network-interface-columns"><col /><col /><col /><col /><col /><col /><col /></colgroup>
        <thead><tr>
          <th scope="col">vNIC</th><th scope="col">VPC / subnet</th><th scope="col">Private IP</th>
          <th scope="col">Pseudo public IP</th><th scope="col">MAC</th><th scope="col">Security groups</th>
          <th scope="col"><span className="sr-only">Actions</span></th>
        </tr></thead>
        <tbody><tr>
          <th scope="row">{nic.name}</th>
          <td data-label="VPC / subnet">
            {onOpenSubnet ? <Button className="orb-network-link"
              onClick={() => onOpenSubnet({ ...vpcScope, subnetId: nic.subnet.id })}>
              {nic.vpc.name} / {nic.subnet.name}
            </Button> : <span>{nic.vpc.name} / {nic.subnet.name}</span>}
          </td>
          <td data-label="Private IP"><code>{nic.private_ip}</code></td>
          <td data-label="Pseudo public IP"><code>{nic.public_ip?.address ?? "—"}</code></td>
          <td data-label="MAC"><code>{nic.mac}</code></td>
          <td data-label="Security groups"><div className="orb-network-groups">
            {groups?.map(group => <StatusBadge key={group.id} variant="neutral">{group.name}</StatusBadge>)}
            {groups?.length === 0 && "None"}
            {!groups && "Unavailable"}
          </div></td>
          <td className="orb-network-row-action">{onOpenSecurityGroups &&
            <Button className="orb-network-link" onClick={() => onOpenSecurityGroups(vpcScope)}>
              <ShieldCheck size={14} aria-hidden="true" /> Security groups
            </Button>}
          </td>
        </tr></tbody>
      </table> : <EmptyState message="Virtual network interface unavailable." />}
      {nic && securityGroups.kind === "loading" && <Skeleton label="Loading security groups" layout="status" />}
      {nic && securityGroups.kind === "error" && <ErrorState title="Couldn’t load security groups"
        instruction={securityGroups.instruction} requestId={securityGroups.requestId}
        action={<Button onClick={securityGroups.onRetry}>Retry security groups</Button>} />}
    </section>

    <section className="orb-network-panel" aria-labelledby={`${titleId}-dns`}>
      <header>
        <h2 id={`${titleId}-dns`}>DNS names {dnsRecords.kind === "ready" &&
          <span>({dnsRecords.total ?? dnsRecords.rows.length})</span>}</h2>
        {vpcScope && onAddRecord && <Button onClick={() => onAddRecord(vpcScope)}>
          <Plus size={16} aria-hidden="true" /> Add record
        </Button>}
      </header>
      {dnsRecords.kind === "loading" && <Skeleton label="Loading DNS names" layout="status" />}
      {dnsRecords.kind === "error" && <ErrorState title="Couldn’t load DNS names"
        instruction={dnsRecords.instruction} requestId={dnsRecords.requestId}
        action={<Button onClick={dnsRecords.onRetry}>Retry DNS names</Button>} />}
      {dnsRecords.kind === "ready" && (dnsRecords.rows.length ? <table role="table" aria-label="DNS names">
        <colgroup className="orb-network-dns-columns"><col /><col /><col /><col /></colgroup>
        <thead><tr><th scope="col">Name</th><th scope="col">Type</th><th scope="col">Value</th><th scope="col">Source</th></tr></thead>
        <tbody>{dnsRecords.rows.map(record => <tr key={record.id}>
          <th scope="row"><code>{record.name}</code></th>
          <td data-label="Type">{record.type}</td>
          <td data-label="Value"><code>{record.value}</code></td>
          <td data-label="Source"><span><StatusBadge variant="neutral">
            {record.source === "automatic" ? "Automatic" : "Manual"}
          </StatusBadge></span></td>
        </tr>)}</tbody>
      </table> : <EmptyState message="No DNS names for this Orb." />)}
    </section>

    {nic && path && <section className="orb-network-panel orb-network-attachments" aria-labelledby={`${titleId}-attachments`}>
      <h2 id={`${titleId}-attachments`}>Network attachments</h2>
      <ol role="list">{path.map(({ label, name }) => <li key={label}>
        <span>{label}</span><strong>{name}</strong>
      </li>)}</ol>
      <p>{!!groups?.length && <>Security groups {groups.map(group => group.name).join(" and ")} apply to {nic.name}. </>}
        A connection here does not guarantee that traffic is allowed.</p>
    </section>}
  </section>;

  return <>
    {networking}
    {nic && editSecurityGroups && <OrbEditSecurityGroups key={JSON.stringify([projectId, orb.id, nic.id])}
      target={{ projectId, orbId: orb.id, interfaceId: nic.id }} nic={nic}
      availableGroups={securityGroups.kind === "ready" ? securityGroups.rows : undefined}
      edit={editSecurityGroups} />}
  </>;
}
