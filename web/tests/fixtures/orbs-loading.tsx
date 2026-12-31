import { CircleHelp, Bell, LayoutGrid, Layers, Server, Network } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbsListFrame, type ListOrbsInput, type ListOrbsOutput } from "../../app/project/orbs/orbs-list";
import { AppShell } from "../../components/app-shell";
import { NavRail, type NavRailItem } from "../../components/nav-rail";
import { LoadError } from "../../components/feedback/load-error";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import type { Role } from "../../data/contract";
import "./orbs-loading.css";

type Data = {
  request: ListOrbsInput;
  projectName: string;
  role: Role;
  rowSlots: number;
  response: ListOrbsOutput;
};

declare global {
  var t7Data: Data;
  var t7Actions: Array<[string, ListOrbsInput | string]>;
  var t7SetOutcome: (outcome: "ready" | "error") => void;
}

const icon = <span className="services-menu-icon" data-service="orbs" aria-hidden="true" />;

function Fixture() {
  const data = globalThis.t7Data;
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [request, setRequest] = useState(data.request);
  const heading = useRef<HTMLHeadingElement>(null);
  const entry = useRef<HTMLButtonElement>(null);
  const cameFrom = useRef<HTMLElement | null>(null);
  const mounted = state === "loading" || state === "ready";
  const focusTarget = mounted ? "list" : state;
  const phone = matchMedia("(width < 48rem)").matches;
  const nav: NavRailItem[] = [
    { id: "orbs", label: "Orbs", href: "#orbs", icon: <Server size={16} />,
      group: "Compute", current: state === "idle" ? undefined : "page" },
    { id: "images", label: "Images", href: "#images", icon: <Layers size={16} />, group: "Compute" },
    { id: "devices", label: "Devices", href: "#devices", icon: <Network size={16} />, group: "Compute" },
  ];

  useLayoutEffect(() => {
    if (focusTarget === "idle") {
      const trigger = cameFrom.current?.isConnected ? cameFrom.current : entry.current;
      trigger?.focus();
    }
    else heading.current?.focus();
  }, [focusTarget]);

  function load(input: ListOrbsInput) {
    globalThis.t7Actions.push(["listOrbs", input]);
    setRequest(input);
    setState("loading");
  }

  function enter(trigger: HTMLElement) {
    cameFrom.current = trigger;
    load(data.request);
  }

  globalThis.t7SetOutcome = setState;

  return <AppShell menuPlacement="rail" menu={!phone && <NavRail label="Compute" items={nav}
    flyout={{ service: { label: "Compute", icon } }} onActivate={(item, event) => {
      event.preventDefault();
      if (item.id === "orbs") enter(event.currentTarget);
    }} />}
    services={!phone && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{data.projectName}</Button>}
    search={!phone && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!phone && <span className="t7-shell-cluster">1 node down</span>}
    notifications={!phone && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!phone && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    {state === "idle" && <main className="orbs-list"><Button ref={entry} onClick={event => enter(event.currentTarget)}>
      Open Orbs
    </Button></main>}
    {state === "error" && <main className="orbs-list">
      <h1 ref={heading} tabIndex={-1}>Orbs</h1>
      <LoadError title="Couldn’t load Orbs" instruction="The list is temporarily unavailable."
        requestId="t7-fixture-request" onRetryRead={() => load(request)} />
    </main>}
    {mounted && <OrbsListFrame request={request} projectName={data.projectName} rowSlots={data.rowSlots}
      headingRef={heading} onBackToProject={project => {
        globalThis.t7Actions.push(["project", project]);
        setState("idle");
      }} onCreateOrb={data.role === "viewer" ? undefined : project => globalThis.t7Actions.push(["open-create", project])}
      onFilter={load}
      state={state === "loading" ? { kind: "loading" } : {
        kind: "ready", page: data.response,
        renderCells: orb => ({
          name: orb.name, status: orb.state, image: orb.image?.name, size: orb.size?.name,
          privateIp: orb.interface && <code>{orb.interface.private_ip}</code>,
          publicIp: orb.interface?.public_ip && <code>{orb.interface.public_ip.address}</code>,
          node: orb.home_node.name, created: orb.created_at.slice(0, 10),
        }),
      }} />}
  </AppShell>;
}

globalThis.t7Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
