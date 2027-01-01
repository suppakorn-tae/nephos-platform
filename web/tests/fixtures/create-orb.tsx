// Drives the C5 create screen with synthetic catalog data and records its intents.
import { Bell, CircleHelp, Layers, LayoutGrid, Server } from "lucide-react";
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { CreateOrb, type CreateOrbDraft, type CreateOrbProps, type OrbSizeFit } from "../../app/project/orbs/create-orb";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Image, QuotaLine, Ref, Size } from "../../data/contract";
import "./orbs-loading.css";

type FixtureData = {
  project: Ref;
  images: Image[];
  sizes: Size[];
  fitsOn: OrbSizeFit[];
  defaults: CreateOrbProps["defaults"];
  draft: CreateOrbDraft;
  quotaBase: QuotaLine[];
  canCreate: boolean;
  pending?: boolean;
  failure?: string[];
};

declare global {
  var c5Data: FixtureData;
  var c5Actions: unknown[][];
}

function Fixture({ project, images, sizes, fitsOn, defaults, draft: initial, quotaBase, canCreate, pending, failure }: FixtureData) {
  const [draft, setDraft] = useState(initial);
  const compact = matchMedia("(width < 48rem)").matches;
  const record = (event: string, input: unknown) => globalThis.c5Actions.push([event, input]);

  // The owner projects the validate_only result: usage before the Orb plus the selection.
  const quotaAfter = useMemo(() => {
    const size = sizes.find(entry => entry.id === draft.sizeId);
    const vcpu = draft.sizeId === "custom" ? Number(draft.customVcpu || 0) * 1000 : size?.millivcpu ?? 0;
    const ram = draft.sizeId === "custom" ? Number(draft.customRamGiB || 0) * 1024 : size?.ram_mib ?? 0;
    const publicIp = defaults.publicIp.startsWith("On") ? 1 : 0;
    return quotaBase.map(line => {
      if (line.resource === "millivcpu") return { ...line, used: line.used + vcpu };
      if (line.resource === "ram_mib") return { ...line, used: line.used + ram };
      if (line.resource === "public_ip") return { ...line, used: line.used + publicIp };
      return line;
    });
  }, [draft, sizes, quotaBase, defaults.publicIp]);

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
    <CreateOrb project={project} images={images} sizes={sizes} fitsOn={fitsOn}
      draft={draft} defaults={defaults} quotaAfter={quotaAfter} canCreate={canCreate}
      pending={pending} failure={failure}
      onBackToProject={id => record("backToProject", id)}
      onBackToOrbs={id => record("backToOrbs", id)}
      onDraftChange={setDraft}
      onCreate={request => record("createOrb", request)}
      onCancel={target => record("cancel", target)} />
  </AppShell>;
}

globalThis.c5Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c5Data} />);
