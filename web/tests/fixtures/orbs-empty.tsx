// Mounts the Orbs list from a project entry and supplies a synthetic read result.
import { Bell, CircleHelp, Layers, LayoutGrid, Network, Server } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbsListFrame, type ListOrbsInput, type ListOrbsOutput } from "../../app/project/orbs/orbs-list";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import "./orbs-loading.css";

type Data = {
  request: ListOrbsInput;
  projectName: string;
  response: ListOrbsOutput;
  canCreate: boolean;
};

declare global {
  var t8Data: Data;
  var t8Actions: Array<[string, ListOrbsInput | string]>;
  var t8ResolveList: () => void;
}

function Fixture({ request, projectName, response, canCreate }: Data) {
  const [state, setState] = useState<"project" | "loading" | "ready">("project");
  const inList = state !== "project";
  const entry = useRef<HTMLElement | null>(null);
  const projectEntry = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const phone = matchMedia("(width < 48rem)").matches;

  useLayoutEffect(() => {
    if (inList) heading.current?.focus();
    else (entry.current?.isConnected ? entry.current : projectEntry.current)?.focus();
  }, [inList]);

  function load(input: ListOrbsInput) {
    globalThis.t8Actions.push(["listOrbs", input]);
    setState("loading");
  }

  function enter(trigger: HTMLElement) {
    entry.current = trigger;
    load(request);
  }

  globalThis.t8ResolveList = () => setState("ready");

  return <AppShell menuPlacement="rail" menu={!phone && <NavRail label="Compute" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", icon: <Server size={16} />, group: "Compute",
      current: inList ? "page" : undefined },
    { id: "images", label: "Images", href: "#images", icon: <Layers size={16} />, group: "Compute" },
    { id: "devices", label: "Devices", href: "#devices", icon: <Network size={16} />, group: "Compute" },
  ]} flyout={{ service: { label: "Compute", icon: <span className="services-menu-icon" data-service="orbs" /> } }}
    onActivate={(item, event) => {
      event.preventDefault();
      if (item.id === "orbs") enter(event.currentTarget);
    }} />}
    services={!phone && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!phone && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!phone && <span className="t7-shell-cluster">1 node down</span>}
    notifications={!phone && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!phone && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    {inList ? <OrbsListFrame request={request} projectName={projectName} headingRef={heading} rowSlots={6}
      onBackToProject={project => {
        globalThis.t8Actions.push(["project", project]);
        setState("project");
      }}
      onFilter={load}
      onReadGuide={() => globalThis.t8Actions.push(["guide", request.project])}
      onCreateOrb={canCreate ? project => globalThis.t8Actions.push(["open-create", project]) : undefined}
      state={state === "loading" ? { kind: "loading" } : {
        kind: "ready", page: response,
        renderCells: () => { throw new Error("The T8 fixture expects an empty collection"); },
      }} /> : <main className="orbs-list">
      <Button ref={projectEntry} onClick={event => enter(event.currentTarget)}>Open Orbs</Button>
    </main>}
  </AppShell>;
}

globalThis.t8Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.t8Data} />);
