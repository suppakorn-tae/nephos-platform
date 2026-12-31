// Mounts N24 from a test-only group detail and simulates the operation owner's responses.
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import {
  RemoveRule, RemoveRuleAction, type RemoveSecurityRuleIntent, type SecurityRuleSummary,
} from "../../app/project/security-groups/remove-rule";
import { AppShell } from "../../components/app-shell";
import { createSubmitGuard } from "../../components/forms/submit-guard";
import { NavRail } from "../../components/nav-rail";
import { RouteShell } from "../../components/route-shell";
import { Button } from "../../components/ui/button";
import "../../app/project/security-groups/security-group-actions.css";

type FixtureRule = SecurityRuleSummary & { description: string };

export const reference = {
  projectId: "project-ml", project: "ml", groupId: "sg-web", group: "web",
  vpc: "default", usedBy: "web-1, dev-1", etag: '"revision-1"',
  rules: [
    { id: "rule-80", direction: "ingress", protocol: "tcp", port_from: 80, remote_cidr: "0.0.0.0/0", description: "From preset web" },
    { id: "rule-443", direction: "ingress", protocol: "tcp", port_from: 443, remote_cidr: "0.0.0.0/0", description: "From preset web" },
    { id: "rule-8080", direction: "ingress", protocol: "tcp", port_from: 8080, port_to: 8080, remote_cidr: "10.0.1.0/24",
      description: "Dev server, added by Tae" },
  ] satisfies FixtureRule[],
};

export const alternate = {
  projectId: "project-lab", project: "lab", groupId: "sg-archive", group: "archive",
  vpc: "backup-net", usedBy: "archive-3", etag: '"revision-12"',
  rules: [
    { id: "rule-sync", direction: "egress", protocol: "udp", port_from: 4000, port_to: 4010,
      remote_group: { id: "sg-sync", name: "backup-targets" }, description: "Archive sync" },
  ] satisfies FixtureRule[],
};

type Result = {
  failure?: { message: string; requestId: string; retryable: boolean };
  etag?: string;
  canRemove?: boolean;
};

declare global {
  interface Window {
    observeRemoveSecurityRule?: (intent: RemoveSecurityRuleIntent, action: "remove" | "retry") => Promise<Result>;
  }
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const isAlternate = params.has("alternate");
  const scope = isAlternate ? alternate : reference;
  const view = isAlternate ? "Outbound rules" : "Inbound rules";
  const peerLabel = isAlternate ? "Destination" : "Source";
  const [rules, setRules] = useState<FixtureRule[]>(scope.rules);
  const [selected, setSelected] = useState<{ id: string; trigger: HTMLButtonElement }>();
  const [canRemove, setCanRemove] = useState(!params.has("viewer"));
  const [etag, setEtag] = useState(scope.etag);
  const [failure, setFailure] = useState<Result["failure"]>();
  const [pending, setPending] = useState(false);
  const [submit] = useState(() => createSubmitGuard(setPending));
  const heading = useRef<HTMLHeadingElement>(null);
  const rule = rules.find(candidate => candidate.id === selected?.id);

  useLayoutEffect(() => {
    if (!selected && (rules.length < scope.rules.length || (failure && !canRemove))) heading.current?.focus();
  }, [canRemove, failure, rules.length, scope.rules.length, selected]);

  function request(intent: RemoveSecurityRuleIntent, action: "remove" | "retry") {
    void submit(async () => {
      const result = await window.observeRemoveSecurityRule?.(intent, action) ?? {};
      if (result.etag !== undefined) setEtag(result.etag);
      if (result.canRemove !== undefined) setCanRemove(result.canRemove);
      setFailure(result.failure);
      if (!result.failure) {
        setRules(previous => previous.filter(row => row.id !== intent.ruleId));
        setSelected(undefined);
      }
    });
  }

  return <AppShell menuPlacement="rail" project={<span>{scope.project}</span>}
    menu={<NavRail label="VPC navigation" onActivate={(_, event) => event.preventDefault()} items={[
      { id: "groups", label: "Security groups", href: "#groups", group: "VPC", current: "page",
        icon: <span className="services-menu-icon" data-service="vpc" aria-hidden="true" /> },
    ]} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}>
    <RouteShell scope="public" className="n21">
      <nav aria-label="Breadcrumb">
        <span>{scope.project}</span><span aria-hidden="true">›</span><span>VPC</span>
        <span aria-hidden="true">›</span><span>Security groups</span>
        <span aria-hidden="true">›</span><span aria-current="page">{scope.group}</span>
      </nav>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>{scope.group}</h1><Button>More</Button>
      </div>
      <p className="n21-intro">In {scope.vpc} · used by {scope.usedBy}</p>
      <nav aria-label="Group views" style={{ minBlockSize: "var(--row-height)", gap: "var(--gutter)",
        marginBlockEnd: "var(--panel-padding)", borderBlockEnd: "1px solid var(--line)" }}>
        {["Inbound rules", "Outbound rules", "Orbs"].map(label => label === view
          ? <strong key={label} style={{ color: "var(--accent-text)", borderBlockEnd: "2px solid currentColor" }}>{label}</strong>
          : <span key={label}>{label}</span>)}
      </nav>
      <section className="n21-panel">
        <header>
          <h2 ref={heading} tabIndex={-1}>{view} <span>({rules.length})</span></h2>
          {canRemove && <div style={{ display: "flex", gap: ".5rem" }}>
            <Button>Add from preset</Button><Button variant="primary">Add rule</Button>
          </div>}
        </header>
        <table>
          <colgroup>
            <col style={{ width: "7.5rem" }} /><col style={{ width: "8.75rem" }} />
            <col style={{ width: "13.75rem" }} /><col /><col style={{ width: "9rem" }} />
          </colgroup>
          <thead><tr>{["Protocol", "Ports", peerLabel, "Description", "Actions"].map(label =>
            <th key={label} scope="col">{label === "Actions" ? <span className="visually-hidden">{label}</span> : label}</th>)}</tr></thead>
          <tbody>{rules.map(row =>
            <tr key={row.id}>
              <td data-label="Protocol">{row.protocol.toUpperCase()}</td>
              <td data-label="Ports">{row.port_from}{row.port_to && row.port_to !== row.port_from ? `–${row.port_to}` : ""}</td>
              <td data-label={peerLabel}>{row.remote_group?.name ?? <code>{row.remote_cidr}</code>}</td>
              <td data-label="Description">{row.description}</td>
              <td><RemoveRuleAction rule={row} canRemove={canRemove}
                onReview={(id, trigger) => {
                  setFailure(undefined);
                  setSelected({ id, trigger });
                }} /></td>
            </tr>)}</tbody>
        </table>
      </section>
    </RouteShell>
    {selected && rule && <RemoveRule projectId={scope.projectId} groupId={scope.groupId} etag={etag}
      rule={rule} canRemove={canRemove} pending={pending} returnFocusTo={selected.trigger}
      failure={failure && { ...failure, onRetry: failure.retryable ? intent => request(intent, "retry") : undefined }}
      onRemove={intent => request(intent, "remove")} onCancel={() => setSelected(undefined)} />}
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
