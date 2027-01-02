// Mounts C6 at the fixture's flow entry and records only local intents.
import { Bell, CircleHelp, Layers, LayoutGrid, Server } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CreateOrbErrors, type CreateOrbErrorsProps } from "../../app/project/orbs/create-orb-advanced";
import {
  CreateOrbNetworkAccess, resolveOrbSshDraft, type CreateOrbNetworkAccessProps, type OrbNetworkAccessDraft,
} from "../../app/project/orbs/create-orb-network-access";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import type { QuotaLine } from "../../data/contract";
import "./orbs-loading.css";

type FixtureData = Omit<CreateOrbNetworkAccessProps,
  "draft" | "quotaAfter" | "onBackToProject" | "onBackToOrbs" | "onDraftChange" | "onCreate" | "onCancel"> & {
  draft: Omit<OrbNetworkAccessDraft, "sshPassword" | "pastedKeys">;
  quotaBeforeNetwork: QuotaLine[];
  refusal?: Pick<CreateOrbErrorsProps, "sizes" | "fitsOn" | "candidates" | "draft" | "problems" | "summary" | "baseBody">;
};

declare global {
  var c6Data: FixtureData;
  var c6Actions: unknown[][];
}

function Fixture({ draft: initial, quotaBeforeNetwork, refusal, ...data }: FixtureData) {
  const [draft, setDraft] = useState<OrbNetworkAccessDraft>({ ...initial, sshPassword: "", pastedKeys: "" });
  const [screen, setScreen] = useState<"closed" | "network" | "refused">("closed");
  const [refusalDraft, setRefusalDraft] = useState(refusal?.draft);
  const compact = matchMedia("(width < 48rem)").matches;
  const record = (event: string, input: unknown) => globalThis.c6Actions.push([event, input]);
  const close = (event: string, input: unknown) => {
    record(event, input);
    setDraft({ ...initial, sshPassword: "", pastedKeys: "" });
    setRefusalDraft(refusal?.draft);
    setScreen("closed");
  };
  const quotaAfter = quotaBeforeNetwork.map(line => line.resource === "public_ip"
    ? { ...line, used: line.used + Number(draft.publicIpEnabled) } : line);

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute"
    onActivate={(_, event) => event.preventDefault()}
    items={[
      { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
      { id: "images", label: "Images", href: "#images", group: "Compute", icon: <Layers size={16} /> },
    ]} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{data.project.name} · Model training</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Bell size={16} />} help={!compact && <CircleHelp size={16} />}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    {screen === "refused" && refusal && refusalDraft && <>
      <Button onClick={() => setScreen("network")}>Back to network and access</Button>
      <CreateOrbErrors {...refusal} project={data.project} draft={refusalDraft} quotaAfter={quotaAfter}
        summary={{ ...refusal.summary, ...resolveOrbSshDraft(draft, data.savedKeys).sshSummary }}
        canCreate={data.canCreate} onDraftChange={setRefusalDraft}
        onBackToProject={project => close("backToProject", project)}
        onBackToOrbs={project => close("backToOrbs", project)}
        onCancel={target => close("cancel", target)} onCreate={request => record("createOrb", request)} />
    </>}
    {screen === "network" && <CreateOrbNetworkAccess {...data} draft={draft} quotaAfter={quotaAfter}
      onBackToProject={project => close("backToProject", project)}
      onBackToOrbs={project => close("backToOrbs", project)}
      onDraftChange={setDraft}
      onCreate={({ target, body: { ssh: { password, ...keyAccess }, ...body } }) => {
        record("createOrb", { target, body: {
          ...body,
          ssh: { ...keyAccess, ...(password === undefined ? {} : { password: password === draft.sshPassword }) },
        } });
        if (refusal) setScreen("refused");
        else setDraft({ ...draft, sshPassword: "", pastedKeys: "" });
      }}
      onCancel={target => close("cancel", target)} />}
    {screen === "closed" && <Button onClick={() => setScreen("network")}>Network and access</Button>}
  </AppShell>;
}

globalThis.c6Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c6Data} />);
