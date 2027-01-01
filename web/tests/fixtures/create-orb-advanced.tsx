// Drives the C7 advanced screen with synthetic catalog data and records its intents.
import { Bell, CircleHelp, Layers, LayoutGrid, Server } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CreateOrbAdvanced, type CreateOrbAdvancedProps, type OrbNodeCandidate,
} from "../../app/project/orbs/create-orb-advanced";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Device, QuotaLine, Recipe } from "../../data/contract";
import "./orbs-loading.css";

type FixtureData = Omit<CreateOrbAdvancedProps,
  "candidates" | "quotaAfter" | "onBackToProject" | "onBackToOrbs" | "onDraftChange" | "onCreate" | "onCancel"> & {
  candidates: OrbNodeCandidate[];
  quotaAfter: QuotaLine[];
};

declare global {
  var c7Data: FixtureData;
  var c7Actions: unknown[][];
}

function Fixture({ candidates, draft: initial, quotaAfter, ...data }: FixtureData) {
  const [draft, setDraft] = useState(initial);
  const compact = matchMedia("(width < 48rem)").matches;
  const record = (event: string, input: unknown) => globalThis.c7Actions.push([event, input]);

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute"
    onActivate={(_, event) => event.preventDefault()}
    items={[
      { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
      { id: "images", label: "Images", href: "#images", group: "Compute", icon: <Layers size={16} /> },
    ]} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">ml · Model training</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Bell size={16} />} help={!compact && <CircleHelp size={16} />}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <CreateOrbAdvanced project={data.project} candidates={candidates} devices={data.devices}
      recipes={data.recipes} draft={draft} baseBody={data.baseBody} summary={data.summary}
      quotaAfter={quotaAfter} canCreate={data.canCreate} pending={data.pending} failure={data.failure}
      onBackToProject={id => record("backToProject", id)}
      onBackToOrbs={id => record("backToOrbs", id)}
      onDraftChange={setDraft}
      onCreate={request => record("createOrb", request)}
      onCancel={target => record("cancel", target)} />
  </AppShell>;
}

globalThis.c7Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c7Data} />);
