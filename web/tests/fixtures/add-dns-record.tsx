// Test owner for N12. It handles N11's add intent and supplies deterministic write outcomes.
import { LayoutGrid } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AddDnsRecord, type AddDnsRecordDraft, type CreateDnsRecordRequest,
} from "../../app/project/dns/add-dns-record";
import { DnsRecordsView, type DnsRecordsQuery } from "../../app/project/dns/dns-records-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import { alternate, reference } from "./dns-records";

export const referenceDraft: AddDnsRecordDraft = { name: "mail", type: "MX", value: "10.20.1.30", ttl: "300" };
export const alternateDraft: AddDnsRecordDraft = { name: "cache", type: "AAAA", value: "2001:db8::8", ttl: "900" };
export const writeFailure = { instruction: "The DNS service is temporarily unavailable.", requestId: "dns-create-test" };

declare global {
  interface Window {
    observeDnsCreate?: (attempt: { kind: "create" | "retry"; request: CreateDnsRecordRequest }) => void;
  }
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const other = params.has("alternate");
  const data = other ? alternate : reference;
  const canAdd = !params.has("viewer");
  const compact = matchMedia("(width < 48rem)").matches;
  const [query, setQuery] = useState<DnsRecordsQuery>({ ...data.query, pageSize: 25 });
  const [editor, setEditor] = useState<{
    scope: Pick<CreateDnsRecordRequest, "projectId" | "vpcId">;
    zoneName: string;
  }>();
  const [draft, setDraft] = useState(other ? alternateDraft : referenceDraft);
  const [rejected, setRejected] = useState<CreateDnsRecordRequest>();
  const [rows, setRows] = useState(data.rows);
  const currentRows = query.vpcId === data.query.vpcId ? rows.filter(row => !query.q || row.name.includes(query.q)) : [];

  function close() {
    setEditor(undefined);
    setRejected(undefined);
  }

  function create(request: CreateDnsRecordRequest, kind: "create" | "retry") {
    window.observeDnsCreate?.({ kind, request });
    if (params.has("failure") && kind === "create") {
      setRejected(request);
      return;
    }
    const vpc = data.vpcs.find(vpc => vpc.id === request.vpcId);
    const { name, type, value, ttl = 300 } = request.body;
    setRows(current => [...current, { id: "added", name: `${name}.${vpc?.name}`, type, value, ttl, source: "user" }]);
    close();
  }

  return <AppShell menuPlacement="rail" menu={<NavRail label="Project navigation" items={[
    { id: "dns", label: "DNS", href: "#dns", group: "Networking", current: "page",
      icon: <span className="services-menu-icon" data-service="dns" /> },
  ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<span style={{ display: "inline-flex", alignItems: "center", gap: ".375rem" }}>
      <LayoutGrid size={14} aria-hidden="true" /> Services</span>}
    project={<strong>{data.projectName}</strong>}
    search={!compact && <Input className="form-field-control" type="search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" style={{ width: "min(30rem, 100%)",
        minHeight: "var(--control-height)", color: "var(--header-text)", background: "var(--header-control)",
        borderColor: "var(--header-border)" }} />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>} account={<span>TK</span>}>
    <DnsRecordsView projectName={data.projectName} vpcs={data.vpcs} query={query}
      state={{ kind: "ready", total: currentRows.length, page: { number: 1, offset: 0 }, rows: currentRows }}
      pageSizes={[25]} canAdd={canAdd} onList={setQuery} onAction={action => {
        if (action.kind !== "add" || !canAdd) return;
        const vpc = data.vpcs.find(vpc => vpc.id === action.vpcId);
        if (!vpc) return;
        setDraft(other ? alternateDraft : referenceDraft);
        setEditor({ scope: { projectId: action.projectId, vpcId: action.vpcId }, zoneName: vpc.name });
      }} />
    {editor && <AddDnsRecord {...editor} draft={draft} canAdd={canAdd} onCancel={close}
      onDraftChange={next => { setDraft(next); setRejected(undefined); }}
      onCreate={request => create(request, "create")}
      failure={rejected && { ...writeFailure, onRetry: () => create(rejected, "retry") }} />}
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("n12-fixture");
if (root) createRoot(root).render(<Fixture />);
