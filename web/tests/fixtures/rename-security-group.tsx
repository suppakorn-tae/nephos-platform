// Mounts N23 from a synthetic group detail and simulates owner responses.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { RenameSecurityGroup, type RenameSecurityGroupIntent } from "../../app/project/security-groups/rename-security-group";
import { AppShell } from "../../components/app-shell";
import { createSubmitGuard } from "../../components/forms/submit-guard";
import { NavRail } from "../../components/nav-rail";
import { RouteShell } from "../../components/route-shell";
import { Button } from "../../components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../components/ui/dropdown-menu";
import "../../app/project/security-groups/security-group-actions.css";

export const reference = {
  project: { id: "project-ml", name: "ml" },
  group: { id: "sg-web", name: "web" },
  vpc: { id: "vpc-default", name: "default" },
  etag: '"revision-1"',
  members: "web-1, dev-1",
  rules: [
    ["TCP", "80", "0.0.0.0/0", "From preset web"],
    ["TCP", "443", "0.0.0.0/0", "From preset web"],
    ["TCP", "8080", "10.0.1.0/24", "Dev server, added by Tae"],
  ],
};

export const alternate = {
  project: { id: "project-lab", name: "lab" },
  group: { id: "sg-archive", name: "archive-ingress" },
  vpc: { id: "vpc-backup", name: "backup-net" },
  etag: '"revision-12"',
  members: "archive-3",
  rules: [["TCP", "873", "10.4.1.0/24", "Archive sync"]],
};

type FixtureResult = {
  failure?: string[];
  latest?: { name: string; etag: string };
  canRename?: boolean;
};

declare global {
  interface Window {
    observeRenameSecurityGroup?: (intent: RenameSecurityGroupIntent) => Promise<FixtureResult>;
  }
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const scope = params.has("alternate") ? alternate : reference;
  const [group, setGroup] = useState(scope.group);
  const [etag, setEtag] = useState(scope.etag);
  const [canRename, setCanRename] = useState(!params.has("viewer"));
  const [draftName, setDraftName] = useState(scope.group.name);
  const [failure, setFailure] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [submit] = useState(() => createSubmitGuard(setPending));
  const [returnFocusTo, setReturnFocusTo] = useState<HTMLButtonElement>();
  const more = useRef<HTMLButtonElement>(null);

  return <AppShell menuPlacement="rail" project={<span>{scope.project.name}</span>}
    menu={<NavRail label="VPC navigation" onActivate={(_, event) => event.preventDefault()} items={[
      { id: "groups", label: "Security groups", href: "#groups", group: "VPC", current: "page",
        icon: <span className="services-menu-icon" data-service="vpc" aria-hidden="true" /> },
    ]} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}>
    <RouteShell scope="public" className="n21">
      <nav aria-label="Breadcrumb">
        <span>{scope.project.name}</span><span aria-hidden="true">›</span><span>VPC</span>
        <span aria-hidden="true">›</span><span>Security groups</span>
        <span aria-hidden="true">›</span><span aria-current="page">{group.name}</span>
      </nav>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>{group.name}</h1>
        {canRename && <DropdownMenu>
          <DropdownMenuTrigger asChild><Button ref={more}>More</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => {
              setDraftName(group.name);
              setFailure([]);
              setReturnFocusTo(more.current ?? undefined);
            }}>Rename</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>
      <p className="n21-intro">In {scope.vpc.name} · used by {scope.members}</p>
      <nav aria-label="Group views" style={{ minBlockSize: "var(--row-height)", gap: "var(--gutter)",
        marginBlockEnd: "var(--panel-padding)", borderBlockEnd: "1px solid var(--line)" }}>
        <strong style={{ color: "var(--accent-text)" }}>Inbound rules</strong>
        <span>Outbound rules</span><span>Orbs</span>
      </nav>
      <section className="n21-panel">
        <header><h2>Inbound rules <span>({scope.rules.length})</span></h2></header>
        <table>
          <colgroup>
            <col style={{ width: "7.5rem" }} /><col style={{ width: "8.75rem" }} />
            <col style={{ width: "13.75rem" }} /><col />
          </colgroup>
          <thead><tr>{["Protocol", "Ports", "Source", "Description"].map(label => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>{scope.rules.map(([protocol, port, source, description]) =>
            <tr key={port} style={{ height: "var(--row-height)" }}>
              <td>{protocol}</td><td>{port}</td><td><code>{source}</code></td><td>{description}</td>
            </tr>)}</tbody>
        </table>
      </section>
    </RouteShell>
    {returnFocusTo && <RenameSecurityGroup projectId={scope.project.id} group={group} vpc={scope.vpc} etag={etag}
      draftName={draftName} canRename={canRename} pending={pending} failure={failure}
      returnFocusTo={returnFocusTo} onCancel={() => setReturnFocusTo(undefined)}
      onNameChange={name => { setDraftName(name); setFailure([]); }}
      onSubmit={intent => void submit(async () => {
        const result = await window.observeRenameSecurityGroup?.(intent) ?? {};
        if (result.latest) {
          setGroup({ ...group, name: result.latest.name });
          setEtag(result.latest.etag);
        }
        if (result.canRename !== undefined) setCanRename(result.canRename);
        if (result.failure?.length) {
          setFailure(result.failure);
        } else {
          setGroup({ ...group, name: intent.patch.name });
          setReturnFocusTo(undefined);
        }
      })} />}
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
