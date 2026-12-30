import { Server } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { RemovalBlocked, type RemovalBlockedState } from "../../app/admin/nodes/removal-blocked";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";

declare global {
  var a44Fixture: { refusal: RemovalBlockedState; canRemove: boolean; canReturn: boolean };
  var a44Actions: [string, string][];
}

function NodeDetailsFixture() {
  const { refusal, canRemove, canReturn } = globalThis.a44Fixture;
  const [blocked, setBlocked] = useState(false);
  const entry = useRef<HTMLButtonElement>(null);
  const details = useRef<HTMLHeadingElement>(null);
  const focusAfterClose = useRef<"entry" | "details">("entry");

  useLayoutEffect(() => {
    if (!blocked) (focusAfterClose.current === "entry" && canRemove ? entry : details).current?.focus();
  }, [blocked, canRemove]);

  function onRemove(nodeId: string) {
    globalThis.a44Actions.push(["entry", nodeId]);
    setBlocked(true);
  }

  function exit(action: "close" | "back", nodeId: string) {
    globalThis.a44Actions.push([action, nodeId]);
    focusAfterClose.current = action === "back" ? "details" : "entry";
    setBlocked(false);
  }

  return <AppShell menuPlacement="rail" project={<span>Administration</span>}
    menu={<NavRail label="Cluster navigation" items={[{ id: "nodes", label: "Nodes", href: "/admin/nodes/",
      icon: <Server size={16} />, group: "Cluster", current: "location" }]}
    onActivate={(_item, event) => event.preventDefault()} />}>
    <main className="route-shell">
      <nav aria-label="Breadcrumb">Cluster › Nodes › {refusal.node.name}</nav>
      <h1 ref={details} tabIndex={-1}>{refusal.node.name}</h1>
      {canRemove && <Button ref={entry} onClick={() => onRemove(refusal.node.id)}>Remove node</Button>}
      <h2>Overview</h2>
    </main>
    {blocked && <RemovalBlocked state={refusal} onClose={() => exit("close", refusal.node.id)}
      onBackToNodeDetails={canReturn ? nodeId => exit("back", nodeId) : undefined} />}
  </AppShell>;
}

globalThis.a44Actions = [];
createRoot(document.getElementById("fixture")!).render(<NodeDetailsFixture />);
