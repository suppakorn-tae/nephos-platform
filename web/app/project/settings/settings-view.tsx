// Renders O15’s General and Delete project sections using shared dashboard controls.
import { Input } from "../../../components/ui/input.tsx";
import { Textarea } from "../../../components/ui/textarea.tsx";
import { useEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { ValidationMessage } from "../../../components/forms/validation-message.tsx";
import { RouteShell } from "../../../components/route-shell.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { DeleteProject } from "./delete-project.tsx";
import { StillInUse } from "./still-in-use.tsx";
import { ownerNote, readFailure, type useProjectSettings } from "./use-project-settings.ts";
import "./settings.css";

type Settings = ReturnType<typeof useProjectSettings>;
const ownerNoteId = "settings-owner-note";
const versionNoticeId = "settings-version-notice";
const deleteReasonId = "settings-delete-reason";

function SettingsSections({ name, description, settings }: { name: string; description?: string | null; settings: Settings }) {
  const nameInput = useRef<HTMLInputElement>(null);
  const descriptionInput = useRef<HTMLTextAreaElement>(null);
  const { focus, pending } = settings;
  useEffect(() => {
    if (focus) (focus.field === "name" ? nameInput : descriptionInput).current?.focus();
  }, [focus]);
  const permission = settings.canEdit ? undefined : ownerNoteId;
  const unavailableVersion = settings.versionNotice ? versionNoticeId : undefined;
  const saveReason = permission ?? unavailableVersion ?? (settings.saveReason ? "settings-save-reason" : undefined);
  const deleteReason = [permission, unavailableVersion, deleteReasonId].filter(Boolean).join(" ");
  const readOnly = !settings.canEdit || !!pending;

  return <div className="settings-sections">
    <section className="settings-panel" aria-labelledby="settings-general-title">
      <h2 id="settings-general-title">General</h2>
      <form className="settings-form" onSubmit={event => { event.preventDefault(); settings.save(); }}>
        {settings.notice && <Alert tone={settings.notice.tone}>{settings.notice.message}</Alert>}
        <ValidationMessage messages={settings.formErrors} scope="form" />
        {settings.versionNotice && <Alert tone="warning" action={
          <Button pending={pending === "refresh"} pendingLabel="Refreshing…" aria-disabled={!!pending}
            onClick={settings.refresh}>Refresh settings</Button>
        }><span id={versionNoticeId}>{settings.versionNotice}</span></Alert>}
        <FormField id="settings-name" label="Project name" hint="Used in DNS names. Renaming doesn't rename Orbs."
          messages={settings.fieldErrors.get("/name")}>
          {control => <Input {...control} ref={nameInput} autoComplete="off" spellCheck={false}
            aria-describedby={[control["aria-describedby"], permission].filter(Boolean).join(" ")}
            value={settings.draft.name ?? name} readOnly={readOnly}
            onChange={event => settings.change("name", event.currentTarget.value)} />}
        </FormField>
        <FormField id="settings-description" label={<>Description <span className="settings-optional">optional</span></>}
          messages={settings.fieldErrors.get("/description")}>
          {control => <Textarea {...control} ref={descriptionInput} rows={1}
            aria-describedby={[control["aria-describedby"], permission].filter(Boolean).join(" ") || undefined}
            value={settings.draft.description ?? description ?? ""} readOnly={readOnly}
            onChange={event => settings.change("description", event.currentTarget.value)} />}
        </FormField>
        <div>
          {saveReason === "settings-save-reason" && <span id={saveReason} className="visually-hidden">{settings.saveReason}</span>}
          <Button type="submit" variant="primary" pending={pending === "save"} pendingLabel="Saving…"
            aria-disabled={!!settings.saveReason || !!pending} aria-describedby={saveReason}>Save</Button>
        </div>
      </form>
    </section>
    <section className="settings-panel settings-delete" aria-labelledby="settings-delete-title">
      <h2 id="settings-delete-title">Delete project</h2>
      <p>Delete every Orb, volume, VPC and backup in {name} first. This can't be undone.</p>
      <div className="settings-delete-actions">
        {settings.state.kind === "ready" && !settings.deleteState?.allowed && !settings.deleteOpen
          ? <StillInUse counts={settings.state.counts} trigger={<Button aria-disabled={!!pending}
            aria-describedby={deleteReason}>Delete project</Button>} />
          : <DeleteProject name={name} canDelete={!!settings.canDelete} trigger={<Button aria-disabled={!settings.canDelete || !!pending}
            aria-describedby={deleteReason}>Delete project</Button>}
            open={settings.deleteOpen} onOpenChange={settings.changeDeleteOpen}
            messages={settings.deleteErrors}
            onConfirm={settings.confirmDelete} onConfirmError={settings.deleteFailed} />}
        <p id={deleteReasonId}>{settings.deleteState?.message}</p>
      </div>
    </section>
  </div>;
}

export function SettingsView({ projectId, settings }: { projectId?: string; settings: Settings }) {
  const { state, retry } = settings;
  const project = state.kind === "ready" ? state.project : undefined;
  const scope = new URLSearchParams(projectId ? { project: projectId } : {});

  return <RouteShell className="settings-main">
    <header>
      <nav className="settings-crumbs" aria-label="Breadcrumb">
        <a href="/projects/">{project?.name ?? "Projects"}</a>
        {projectId && <>
          <span aria-hidden="true">›</span>
          <a href={"/project/overview/?" + scope}>Project</a>
        </>}
        <span aria-hidden="true">›</span>
        <span aria-current="page">Settings</span>
      </nav>
      <h1>Settings</h1>
      <p id={ownerNoteId}>{ownerNote}</p>
    </header>
    {!projectId ? <EmptyState message="Select a project to open its settings." action={<a href="/projects/">Projects</a>} />
      : state.kind === "loading" ? <Skeleton label="Loading project settings…" />
      : state.kind === "error" ? <ErrorState {...readFailure(state.error)} action={<Button onClick={retry}>Retry</Button>} />
      : <SettingsSections name={state.project.name} description={state.project.description} settings={settings} />}
  </RouteShell>;
}
