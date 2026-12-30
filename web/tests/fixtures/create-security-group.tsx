// Mounts N22 from N21 and simulates the owner's authorized create action.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { CreateSecurityGroup, type CreateSecurityGroupDraft } from "../../app/project/security-groups/create-security-group";
import { SecurityGroupActions } from "../../app/project/security-groups/security-group-actions";
import { AppShell } from "../../components/app-shell";
import { createSubmitGuard } from "../../components/forms/submit-guard";
import { NavRail } from "../../components/nav-rail";
import { alternate, reference } from "./security-group-actions";

export const referenceForm = {
  vpcs: [reference.groups[0].vpc, { id: "vpc-observability", name: "observability" }],
  draft: { name: "sg-20260731-1950", vpc_id: reference.groups[0].vpc.id, description: "Monitoring traffic" },
};
export const alternateForm = {
  vpcs: alternate.groups.map(group => group.vpc),
  draft: { name: "field-telemetry", vpc_id: alternate.groups[1].vpc.id, description: "Archive collectors" },
};

declare global {
  interface Window {
    observeCreateSecurityGroup?: (draft: CreateSecurityGroupDraft) => Promise<string[]>;
  }
}

function FixtureDrawer({ form, trigger, dismiss }: {
  form: typeof referenceForm;
  trigger: HTMLButtonElement;
  dismiss: () => void;
}) {
  const [draft, setDraft] = useState(form.draft);
  const [failure, setFailure] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [submit] = useState(() => createSubmitGuard(setPending));

  return <CreateSecurityGroup vpcs={form.vpcs} draft={draft} failure={failure} pending={pending}
    returnFocusTo={trigger} onCancel={dismiss} onDraftChange={next => {
      setDraft(next);
      setFailure([]);
    }} onSubmit={next => void submit(async () => {
      const messages = await window.observeCreateSecurityGroup?.(next) ?? [];
      if (messages.length) setFailure(messages);
      else dismiss();
    })} />;
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const scope = params.has("alternate") ? alternate : reference;
  const form = params.has("alternate") ? alternateForm : referenceForm;
  const [opening, setOpening] = useState<{ trigger: HTMLButtonElement }>();

  return <AppShell menuPlacement="rail" project={<span>{scope.project.name}</span>}
    menu={<NavRail label="VPC navigation" onActivate={(_, event) => event.preventDefault()} items={[
      { id: "groups", label: "Security groups", href: "#groups", group: "VPC", current: "page",
        icon: <span className="services-menu-icon" data-service="vpc" aria-hidden="true" /> },
    ]} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}>
    <SecurityGroupActions {...scope}
      onCreate={params.has("viewer") ? undefined : trigger => setOpening({ trigger })} />
    {opening && <FixtureDrawer form={form} trigger={opening.trigger}
      dismiss={() => setOpening(current => current === opening ? undefined : current)} />}
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
