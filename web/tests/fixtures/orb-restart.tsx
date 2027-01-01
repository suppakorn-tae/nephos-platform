import { Bell, CircleHelp, HardDrive, Layers, LayoutGrid, Server } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbRestart, type OrbRestartIntent, type OrbRestartRequest } from "../../app/project/orbs/orb-restart";
import { OrbsListFrame, type ListOrbsInput, type ListOrbsOutput, type OrbRowAction } from "../../app/project/orbs/orbs-list";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import "./orbs-loading.css";

type FixtureData = {
  project: string;
  projectName: string;
  page: ListOrbsOutput;
  allowedByOrb: Record<string, readonly OrbRowAction["operation"][]>;
  canRestart: boolean;
  preconditions: Pick<OrbRestartRequest, "ifMatch" | "idempotencyKey">;
};

declare global {
  var c34Data: FixtureData;
  var c34Events: unknown[];
  var c34PermitRestart: (allowed: boolean) => void;
  var c34Restart: (request: OrbRestartRequest) => Promise<{ operationId: string } | { failure: string }>;
}

function Fixture({ project, projectName, page, allowedByOrb, preconditions, canRestart: initialPermission }: FixtureData) {
  const [intent, setIntent] = useState<OrbRestartIntent>();
  const [request, setRequest] = useState<ListOrbsInput>({ project, order_by: "created_at desc" });
  const [canRestart, setCanRestart] = useState(initialPermission);
  const [failure, setFailure] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const narrow = matchMedia("(width < 48rem)").matches;
  const rowMenu = !matchMedia("(width >= 64rem) and (pointer: fine)").matches;
  const target = page.items.find(orb => orb.id === intent?.orb);

  globalThis.c34PermitRestart = setCanRestart;

  function openRestart(action: OrbRowAction) {
    if (action.operation !== "restartOrb") return;
    const orb = page.items.find(item => item.id === action.orb);
    if (!canRestart || orb?.state !== "running") return;
    const label = rowMenu ? `Actions for ${orb.name}` : `Restart ${orb.name}`;
    opener.current = document.querySelector<HTMLElement>(`button[aria-label=${CSS.escape(label)}]`);
    const restart: OrbRestartIntent = { ...action, operation: "restartOrb" };
    globalThis.c34Events.push(["review", restart]);
    setFailure(undefined);
    if (rowMenu) {
      // Let the dropdown unmount and run its focus restoration timer first.
      requestAnimationFrame(() => setTimeout(() => setIntent(restart), 0));
    } else {
      setIntent(restart);
    }
  }

  return <AppShell menuPlacement="rail" menu={!narrow && <NavRail label="Compute"
    onActivate={(_, event) => event.preventDefault()}
    items={[
      { id: "orbs", label: "Orbs", href: "#orbs", icon: <Server size={16} />, current: "page", group: "Compute" },
      { id: "images", label: "Images", href: "#images", icon: <Layers size={16} />, group: "Compute" },
      { id: "devices", label: "Devices", href: "#devices", icon: <HardDrive size={16} />, group: "Compute" },
    ]} flyout={{ service: { label: "Compute", icon: <span className="services-menu-icon" data-service="orbs" /> } }} />}
    services={!narrow && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!narrow && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!narrow && <span className="t7-shell-cluster">1 node down</span>}
    notifications={!narrow && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!narrow && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <OrbsListFrame request={request} projectName={projectName} headingRef={heading}
      onBackToProject={() => {}} onFilter={setRequest} onCreateOrb={canRestart ? () => {} : undefined}
      rowActions={{
        allowedByOrb: Object.fromEntries(page.items.map(orb => [orb.id, (allowedByOrb[orb.id] ?? []).filter(
          operation => operation !== "restartOrb" || (canRestart && orb.state === "running"),
        )])),
        onAction: openRestart,
      }}
      c1={{
        page, pageNumber: 1, offset: 0, pageSizes: [25],
        nodes: [...new Map(page.items.map(orb => [orb.home_node.id, orb.home_node])).values()],
        selectedIds: [], hiddenColumns: [], onColumnsChange: () => {}, onOpenOrb: () => {},
        selection: canRestart ? { onChange: () => {}, onOpenActions: () => {} } : undefined,
      }} />
    {intent && target && <OrbRestart intent={intent} name={target.name}
      availability={canRestart ? { kind: "ready", ...preconditions } : {
        kind: "blocked", reason: "You no longer have permission to restart this Orb.",
      }}
      failure={failure}
      onRestart={async submission => {
        globalThis.c34Events.push(["restart", submission]);
        const result = await globalThis.c34Restart(submission);
        if ("failure" in result) throw new Error(result.failure);
        globalThis.c34Events.push(["progress", result.operationId]);
        setIntent(undefined);
      }}
      onRestartError={error => setFailure(error instanceof Error ? error.message : "Could not restart the Orb.")}
      onDismiss={() => {
        globalThis.c34Events.push(["dismiss", intent]);
        setIntent(undefined);
      }}
      restoreFocus={() => (opener.current?.isConnected ? opener.current : heading.current)?.focus()} />}
  </AppShell>;
}

globalThis.c34Events = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c34Data} />);
