// Supplies C1 with a scoped list, event snapshot and action permissions.
import { Bell, CircleHelp, HardDrive, Layers, LayoutGrid, Server } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { OrbDetails, type GetOrbDetails } from "../../app/project/orbs/orb-details";
import { OrbFailed, type OrbFailedProps } from "../../app/project/orbs/orb-failed";
import { OrbsListFrame } from "../../app/project/orbs/orbs-list";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import type { StreamEventsOutput } from "../../data/contract";
import "./orbs-loading.css";

type Frame = Extract<ComponentProps<typeof OrbsListFrame>, { c1: object }>;
type C1 = Frame["c1"];
type RowActions = NonNullable<Frame["rowActions"]>;
type Data = Pick<Frame, "request" | "projectName"> & Pick<C1, "page" | "nodes" | "previousToken"> & {
  allowedByOrb?: RowActions["allowedByOrb"];
  stoppedActionsByOrb?: NonNullable<RowActions["stoppedActions"]>["allowedByOrb"];
  failedActionsByOrb?: NonNullable<RowActions["failedActions"]>["allowedByOrb"];
  failureDetails?: Readonly<Record<string, OrbFailedProps["orb"]>>;
  unknownActionsByOrb?: NonNullable<RowActions["unknownActions"]>["allowedByOrb"];
  unknownDetails?: Readonly<Record<string, GetOrbDetails>>;
  member: boolean;
  pageNumber?: number;
  offset?: number;
  event?: StreamEventsOutput;
};

declare global {
  var c1Data: Data;
  var c1Intents: unknown[];
  var c1SetEvent: (event: StreamEventsOutput) => void;
}

function Fixture({ projectName, request: initial, page, nodes, member, allowedByOrb, stoppedActionsByOrb,
  failedActionsByOrb, failureDetails, unknownActionsByOrb, unknownDetails,
  pageNumber = 1, offset = 0, event: initialEvent, previousToken }: Data) {
  const [open, setOpen] = useState(false);
  const [request, setRequest] = useState(initial);
  const [event, setEvent] = useState(initialEvent);
  const [selectedIds, setSelection] = useState<C1["selectedIds"]>([]);
  const [hiddenColumns, setColumns] = useState<C1["hiddenColumns"]>([]);
  const [failure, setFailure] = useState<OrbFailedProps["orb"]>();
  const [details, setDetails] = useState<GetOrbDetails>();
  const rowViewEntry = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const entry = useRef<HTMLElement>(null);
  const projectEntry = useRef<HTMLButtonElement>(null);
  const narrow = matchMedia("(width < 48rem)").matches;

  useLayoutEffect(() => {
    (open ? heading.current : entry.current?.isConnected ? entry.current : projectEntry.current)?.focus();
  }, [open]);

  useLayoutEffect(() => {
    if (failure || details || !rowViewEntry.current) return;
    rowViewEntry.current.focus();
    rowViewEntry.current = null;
  }, [failure, details]);

  globalThis.c1SetEvent = setEvent;
  function report(action: string, value: unknown) {
    globalThis.c1Intents.push([action, value]);
  }

  function enter(trigger: HTMLElement) {
    entry.current = trigger;
    report("listOrbs", request);
    report("streamEvents", { project: request.project });
    setOpen(true);
  }

  return <AppShell menuPlacement="rail" menu={!narrow && <NavRail label="Compute" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", icon: <Server size={16} />, group: "Compute", current: open ? "page" : undefined },
    { id: "images", label: "Images", href: "#images", icon: <Layers size={16} />, group: "Compute" },
    { id: "devices", label: "Devices", href: "#devices", icon: <HardDrive size={16} />, group: "Compute" },
  ]} flyout={{ service: { label: "Compute", icon: <span className="services-menu-icon" data-service="orbs" /> } }}
    onActivate={(item, e) => {
      e.preventDefault();
      if (item.id === "orbs") enter(e.currentTarget);
    }} />}
    services={!narrow && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!narrow && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!narrow && <span className="t7-shell-cluster">1 node down</span>}
    notifications={!narrow && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!narrow && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    {open
      ? <><div hidden={!!failure || !!details}>
        <OrbsListFrame projectName={projectName} request={request} headingRef={heading}
          onBackToProject={project => {
            report("back", project);
            setOpen(false);
          }}
          onCreateOrb={member ? project => report("open-create", project) : undefined}
          onFilter={next => {
            report("listOrbs", next);
            setRequest(next);
            setEvent(undefined);
          }}
          rowActions={(allowedByOrb || stoppedActionsByOrb || failedActionsByOrb || unknownActionsByOrb) && {
            allowedByOrb: allowedByOrb ?? {},
            onAction: target => report("row-action", target),
            stoppedActions: stoppedActionsByOrb && {
              allowedByOrb: stoppedActionsByOrb,
              onOpenChange: (open, target) => report("stopped-menu", { open, ...target }),
              onAction: (operation, target) => report("stopped-action", { operation, ...target }),
            },
            failedActions: failedActionsByOrb && {
              allowedByOrb: failedActionsByOrb,
              onAction: intent => {
                report("failed-action", intent);
                const details = failureDetails?.[intent.orb];
                if (intent.operation === "getOrb" && details?.project_id === intent.project) {
                  const active = document.activeElement;
                  rowViewEntry.current = active instanceof HTMLElement ? active : null;
                  setFailure(details);
                }
              },
            },
            unknownActions: unknownActionsByOrb && {
              allowedByOrb: unknownActionsByOrb,
              onAction: intent => {
                report("unknown-action", intent);
                if (intent.operation !== "getOrb") return;
                const orb = unknownDetails?.[intent.orb];
                if (orb?.project_id !== intent.project) return;
                const active = document.activeElement;
                rowViewEntry.current = active instanceof HTMLElement ? active : null;
                setDetails(orb);
              },
            },
          }}
          c1={{
            page, nodes, pageNumber, offset, previousToken, event, selectedIds, hiddenColumns,
            pageSizes: [25, 50, 100],
            onColumnsChange: setColumns,
            onOpenOrb: target => report("open-orb", target),
            selection: member ? {
              onChange: ({ orbIds }) => setSelection(orbIds),
              onOpenActions: target => report("open-actions", target),
            } : undefined,
          }} />
        </div>
        {failure && <main className="orbs-list"><OrbFailed projectName={projectName} orb={failure}
          onBackToOrbs={() => setFailure(undefined)} /></main>}
        {details && <main><OrbDetails projectName={projectName}
          target={{ project: details.project_id, orb: details.id }} state={{ orb: details, unknown: {} }}
          onBackToOrbs={() => setDetails(undefined)} /></main>}
      </>
      : <main className="orbs-list"><Button ref={projectEntry}
          onClick={e => enter(e.currentTarget)}>Open Orbs</Button></main>}
  </AppShell>;
}

globalThis.c1Intents = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c1Data} />);
