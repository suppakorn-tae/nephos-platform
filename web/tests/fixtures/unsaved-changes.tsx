// Hosts the T15 dialog over a local Settings draft in the shared dashboard shell.
import { useState } from "react";
import { Box, Settings } from "lucide-react";
import { AppShell } from "../../components/app-shell.tsx";
import { NavRail } from "../../components/nav-rail.tsx";
import { FormField } from "../../components/forms/form-field.tsx";
import { UnsavedChanges } from "../../components/feedback/unsaved-changes.tsx";
import { Button } from "../../components/ui/button.tsx";
import { Input } from "../../components/ui/input.tsx";
import "../../app/project/settings/settings.css";

type Draft = { name: string; description: string };

export function SettingsFixture({ project, canEdit, destination, onLeave, onSave }: {
  project: Draft;
  canEdit: boolean;
  destination: string;
  onLeave: () => Promise<void>;
  onSave: (draft: Draft) => void;
}) {
  const [saved, setSaved] = useState(project);
  const [draft, setDraft] = useState(saved);
  const [left, setLeft] = useState(false);
  const nameChanged = draft.name !== saved.name;
  const descriptionChanged = draft.description !== saved.description;
  const dirty = nameChanged || descriptionChanged;
  const changed = nameChanged && descriptionChanged ? "the project name and description"
    : nameChanged ? "the project name" : "the project description";

  async function leave() {
    await onLeave();
    setDraft(saved);
    setLeft(true);
  }

  const trigger = <Button>{destination}</Button>;
  return <AppShell services={<span>Services</span>} project={<span>{saved.name} · {saved.description}</span>}
    menuPlacement="rail" menu={<NavRail label="Project navigation"
      items={[{ id: "settings", label: "Settings", href: "#settings", group: "Project", icon: <Settings size={16} />,
        current: "page" }]} onActivate={(_, event) => event.preventDefault()} />}>
    <main className="route-shell settings-main t15-fixture" id="settings">
      {left ? <>
        <h1>{destination}</h1>
        <Button onClick={() => setLeft(false)}>Return to settings</Button>
      </> : <>
        <header>
          <nav className="settings-crumbs" aria-label="Breadcrumb">
            {dirty ? <UnsavedChanges trigger={trigger} onLeave={leave}
              changeDescription={`You changed ${changed}. If you leave, ${nameChanged && descriptionChanged
                ? "the changes are" : "the change is"} lost.`} />
              : <Button onClick={leave}>{destination}</Button>}
            <span aria-hidden="true">›</span><span aria-current="page">Settings</span>
          </nav>
          <h1><Box size={18} aria-hidden="true" /> Settings</h1>
          <p id="t15-owner-note">Only owners can change these.</p>
        </header>
        <div className="settings-sections">
          <section className="settings-panel" aria-labelledby="t15-general">
            <h2 id="t15-general">General</h2>
            <form className="settings-form" onSubmit={event => {
              event.preventDefault();
              if (!canEdit || !dirty) return;
              onSave(draft);
              setSaved(draft);
            }}>
              <FormField id="t15-name" label="Project name" hint="Used in DNS names. Renaming doesn’t rename Orbs.">
                {control => <Input {...control} value={draft.name} readOnly={!canEdit}
                  onChange={event => setDraft({ ...draft, name: event.currentTarget.value })} />}
              </FormField>
              <FormField id="t15-description"
                label={<>Description <span className="settings-optional">optional</span></>}>
                {control => <Input {...control} value={draft.description} readOnly={!canEdit}
                  onChange={event => setDraft({ ...draft, description: event.currentTarget.value })} />}
              </FormField>
              <div><Button type="submit" variant="primary" aria-disabled={!canEdit || !dirty}
                aria-describedby={canEdit ? undefined : "t15-owner-note"}>Save</Button></div>
            </form>
          </section>
        </div>
      </>}
    </main>
  </AppShell>;
}
