// Renders A14: the admin Projects screen with scoped rows, filters, cursor paging and the
// creating-projects and default-quotas panels. The owner supplies reads, drafts feedback and
// every mutation callback; this screen only renders and emits.
import { RadioGroup, RadioGroupItem } from "../../../components/ui/radio-group.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { useEffect, useRef, useState } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { createSubmitGuard } from "../../../components/forms/submit-guard.ts";
import { RouteShell } from "../../../components/route-shell.tsx";
import { Button } from "../../../components/ui/button.tsx";
import type { AdminProject, AdminProjectList, QuotaDefaults, Settings } from "../../../data/contract.ts";
import "./projects.css";

export type ProjectsSort = "name-asc" | "name-desc";
export type ProjectsNavigation = {
  filter: string;
  number: number;
  pageSize: number;
  sort: ProjectsSort;
};
export type ProjectsReadFailure = { title: string; instruction: string; requestId?: string };
/** Set by the owner while a save is in flight so the header button shows its pending state. */
export type ProjectsPending = { action: "settings" | "quotas" } | null;
export type ProjectsCreationPolicy = "anyone" | "admins";
export type ProjectsSettingsDraft = { creation: ProjectsCreationPolicy; defaultLimit: string };
/** Quota draft keys match the contract field names; values use display units (vCPU, GiB, count). */
export type ProjectsQuotaField = "millivcpu" | "ram_mib" | "disk_gib" | "public_ip";
export type ProjectsQuotaDraft = Record<ProjectsQuotaField, string>;
export type ProjectsAdminDraft = { settings: ProjectsSettingsDraft; quotas: ProjectsQuotaDraft };
export type ProjectsDraftField = "creation" | "defaultLimit" | ProjectsQuotaField;
/** Owner-mapped violations for the panel that failed; keeps drafts and focus on rejection. */
export type ProjectsMutationFailure = {
  action: "settings" | "quotas";
  messages?: readonly string[];
  fields?: Partial<Record<ProjectsDraftField, readonly string[]>>;
} | null;

export type ProjectsAdminViewProps = {
  /** The owner's current listAllProjects page; undefined while the first read runs or failed. */
  page?: AdminProjectList;
  navigation: ProjectsNavigation;
  /** The owner's current settings and quota-default reads; undefined until both land. */
  settings?: Settings;
  quotaDefaults?: QuotaDefaults;
  /** Admin-role gate: hides the collection and every mutation control when false. */
  isAdmin: boolean;
  loading: boolean;
  failure?: ProjectsReadFailure | null;
  pending?: ProjectsPending;
  mutationFailure?: ProjectsMutationFailure;
  /** True after a 412 refresh: the admin reviews the refreshed values before saving again. */
  reviewNotice?: boolean;
  onSave: (draft: ProjectsAdminDraft) => void;
  onFilter: (value: string) => void;
  onSortChange: (sort: ProjectsSort) => void;
  onPageSize: (size: number) => void;
  onRefresh: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
  onDismissReview: () => void;
};

const pageSizes: readonly number[] = [10, 25, 50, 100];
const quotaFields: readonly ProjectsQuotaField[] = ["millivcpu", "ram_mib", "disk_gib", "public_ip"];
const quotaLabels: Record<ProjectsQuotaField, string> = {
  millivcpu: "vCPU", ram_mib: "RAM", disk_gib: "Disk", public_ip: "Pseudo public IPs",
};
const quotaUnits: Partial<Record<ProjectsQuotaField, string>> = { ram_mib: "GiB", disk_gib: "GiB" };
const draftFields: readonly ProjectsDraftField[] = ["defaultLimit", ...quotaFields];
const numberPattern = /^\d+(\.\d{1,3})?$/;

// Contract units become display units: millicores as vCPU, mebibytes as GiB.
function displayValue(value: number | null | undefined, divisor: number): string {
  if (value == null) return "";
  return String(Number((value / divisor).toFixed(3)));
}

function capsLabel(project: AdminProject): string {
  if (project.uses_defaults) return "Defaults";
  const caps = project.caps;
  const parts: string[] = [];
  if (caps?.millivcpu != null) parts.push("vCPU " + displayValue(caps.millivcpu, 1000));
  if (caps?.ram_mib != null) parts.push("RAM " + displayValue(caps.ram_mib, 1024) + " GiB");
  if (caps?.disk_gib != null) parts.push("Disk " + caps.disk_gib + " GiB");
  if (caps?.public_ip != null) parts.push(caps.public_ip + " public IPs");
  return parts.length ? parts.join(", ") : "No caps";
}

type DraftErrors = Partial<Record<ProjectsDraftField, readonly string[]>>;

// Drafts stay editable text; only a whole, non-negative number may leave the screen.
function validateField(field: ProjectsDraftField, draft: ProjectsAdminDraft): readonly string[] {
  if (field === "creation") return [];
  if (field === "defaultLimit") {
    return draft.settings.defaultLimit !== "" && !numberPattern.test(draft.settings.defaultLimit)
      ? ["Enter a number or leave empty."] : [];
  }
  const value = draft.quotas[field];
  if (value === "") return [];
  if (field === "public_ip") return /^\d+$/.test(value) ? [] : ["Enter a whole number or leave empty."];
  return numberPattern.test(value) ? [] : ["Enter a number or leave empty."];
}

function validateDraft(draft: ProjectsAdminDraft): DraftErrors {
  const errors: DraftErrors = {};
  for (const field of draftFields) {
    const messages = validateField(field, draft);
    if (messages.length) errors[field] = messages;
  }
  return errors;
}

function draftOf(settings?: Settings, quotaDefaults?: QuotaDefaults): ProjectsAdminDraft | null {
  if (!settings || !quotaDefaults) return null;
  return {
    settings: {
      creation: settings.projects?.allow_project_creation === false ? "admins" : "anyone",
      defaultLimit: settings.projects?.default_max_projects == null
        ? "" : String(settings.projects.default_max_projects),
    },
    quotas: {
      millivcpu: displayValue(quotaDefaults.millivcpu, 1000),
      ram_mib: displayValue(quotaDefaults.ram_mib, 1024),
      disk_gib: quotaDefaults.disk_gib == null ? "" : String(quotaDefaults.disk_gib),
      public_ip: quotaDefaults.public_ip == null ? "" : String(quotaDefaults.public_ip),
    },
  };
}

export function ProjectsAdminView({
  page, navigation, settings, quotaDefaults, isAdmin, loading, failure,
  pending = null, mutationFailure = null, reviewNotice = false,
  onSave, onFilter, onSortChange, onPageSize, onRefresh, onPreviousPage, onNextPage, onDismissReview,
}: ProjectsAdminViewProps) {
  const [draft, setDraft] = useState<ProjectsAdminDraft | null>(() => draftOf(settings, quotaDefaults));
  const [touched, setTouched] = useState<ReadonlySet<ProjectsDraftField>>(new Set());
  const [localErrors, setLocalErrors] = useState<DraftErrors>({});
  const fieldRefs = useRef<Partial<Record<ProjectsDraftField, HTMLInputElement | null>>>({});
  const [submit] = useState(() => createSubmitGuard(() => {}));

  // A fresh read (load, save or 412 refresh) replaces the draft with the server's values.
  useEffect(() => {
    setDraft(draftOf(settings, quotaDefaults));
    setTouched(new Set());
    setLocalErrors({});
  }, [settings, quotaDefaults]);

  function editDraft(patch: Partial<ProjectsAdminDraft>) {
    setDraft(previous => previous ? { ...previous, ...patch } : previous);
  }

  function clearFieldError(field: ProjectsDraftField) {
    setLocalErrors(previous => previous[field] ? { ...previous, [field]: [] } : previous);
  }

  function editSetting(patch: Partial<ProjectsSettingsDraft>) {
    editDraft({ settings: { ...(draft?.settings ?? { creation: "anyone", defaultLimit: "" }), ...patch } });
    if (patch.defaultLimit !== undefined) clearFieldError("defaultLimit");
  }

  function editQuota(field: ProjectsQuotaField, value: string) {
    if (!draft) return;
    editDraft({ quotas: { ...draft.quotas, [field]: value } });
    clearFieldError(field);
  }

  function blurField(field: ProjectsDraftField) {
    if (!draft) return;
    setTouched(previous => new Set([...previous, field]));
    setLocalErrors(previous => ({ ...previous, [field]: validateField(field, draft) }));
  }

  function submitSave() {
    if (!draft) return;
    const errors = validateDraft(draft);
    setTouched(new Set(draftFields));
    setLocalErrors(errors);
    const invalid = draftFields.find(field => errors[field]?.length);
    if (invalid) {
      fieldRefs.current[invalid]?.focus();
      return;
    }
    void submit(() => Promise.resolve(onSave(draft)));
  }

  function fieldMessages(field: ProjectsDraftField): readonly string[] {
    const server = mutationFailure?.fields?.[field] ?? [];
    const local = touched.has(field) ? (localErrors[field] ?? []) : [];
    return [...server, ...local];
  }

  const items = page?.items ?? [];
  const first = (navigation.number - 1) * navigation.pageSize + 1;
  const last = page ? Math.min(navigation.number * navigation.pageSize, page.total_size) : first - 1;
  const ready = isAdmin && !!draft && !loading && !failure;

  return <RouteShell scope="public" className="projects-admin-main">
    <header className="projects-admin-header">
      <h1>Projects</h1>
      {isAdmin && <Button variant="primary" pending={!!pending} pendingLabel="Saving…"
        aria-disabled={!ready} onClick={submitSave}>Save</Button>}
    </header>
    <p>Every project in homelab, who can create them, and the default caps.</p>
    {!isAdmin && <Alert tone="error">
      <p><strong>Only administrators can manage projects.</strong></p>
      <p>Ask an administrator to grant you access, then retry.</p>
    </Alert>}
    {/* A failed read is feedback, not a privileged collection: it stays visible behind the gate. */}
    {failure && <ErrorState {...failure} action={<Button onClick={onRefresh}>Retry</Button>} />}
    {isAdmin && reviewNotice && <Alert tone="warning" action={<Button onClick={onDismissReview}>Dismiss</Button>}>
      <strong>The project settings changed since you loaded this page.</strong>{" "}
      Review the refreshed values below, then save again to keep your edits.
    </Alert>}
    {isAdmin && pending && <Alert tone="info">
      <p>{pending.action === "settings" ? "Saving project settings…" : "Saving default quotas…"}</p>
    </Alert>}
    {isAdmin && mutationFailure && <Alert tone="error">
      {mutationFailure.messages?.length
        ? (mutationFailure.messages.length === 1
          ? <p>{mutationFailure.messages[0]}</p>
          : <ul>{mutationFailure.messages.map(message => <li key={message}>{message}</li>)}</ul>)
        : null}
    </Alert>}
    {isAdmin && <div className="projects-admin-columns">
      <div className="projects-admin-side">
        <section className="projects-panel" aria-labelledby="projects-creating">
          <h2 id="projects-creating">Creating projects</h2>
          <RadioGroup className="projects-radio" name="projects-creation"
            value={draft?.settings.creation ?? ""} onValueChange={value => {
              if (value === "anyone" || value === "admins") editSetting({ creation: value });
            }} aria-labelledby="projects-creating">
            <Label>
              <RadioGroupItem id="projects-creation-anyone" value="anyone" disabled={!ready} />
              Anyone can create projects
            </Label>
            <Label>
              <RadioGroupItem id="projects-creation-admins" value="admins" disabled={!ready} />
              Only admins
            </Label>
          </RadioGroup>
          <FormField id="projects-default-limit" label="Default limit per user"
            hint="Counts projects the user created. Empty: no limit."
            messages={fieldMessages("defaultLimit")}>
            {control => <Input {...control} ref={node => { fieldRefs.current.defaultLimit = node; }}
              inputMode="decimal" disabled={!ready} value={draft?.settings.defaultLimit ?? ""}
              onChange={event => editSetting({ defaultLimit: event.target.value })}
              onBlur={() => blurField("defaultLimit")} />}
          </FormField>
        </section>
        <section className="projects-panel" aria-labelledby="projects-quotas">
          <div className="projects-panel-heading">
            <h2 id="projects-quotas">Default quotas</h2>
            <span>Empty: no cap. 0: none.</span>
          </div>
          <div className="projects-quota-grid">
            {quotaFields.map(field => <FormField key={field} id={"projects-quota-" + field}
              label={quotaLabels[field]} messages={fieldMessages(field)}>
              {control => <span className="projects-unit">
                <Input {...control} ref={node => { fieldRefs.current[field] = node; }}
                  inputMode={field === "public_ip" ? "numeric" : "decimal"} disabled={!ready}
                  value={draft?.quotas[field] ?? ""}
                  onChange={event => editQuota(field, event.target.value)}
                  onBlur={() => blurField(field)} />
                {quotaUnits[field] && <span aria-hidden="true">{quotaUnits[field]}</span>}
              </span>}
            </FormField>)}
          </div>
        </section>
      </div>
      <section aria-label="Projects">
        <div className="panel-heading">
          <h2>Projects{page && <span> ({page.total_size})</span>}</h2>
        </div>
        <div className="tools">
          <div className="filter">
            <FormField id="projects-filter" label="Filter projects">
              {control => <Input {...control} type="search" placeholder="Filter projects"
                maxLength={128} value={navigation.filter}
                disabled={!page || loading}
                onChange={event => onFilter(event.target.value)} />}
            </FormField>
          </div>
        </div>
        <div className="visually-hidden" role="status">
          {loading ? "Loading projects…" : failure ? "The project directory failed to load."
            : items.length + " of " + (page?.total_size ?? 0) + " projects shown."}
        </div>
        {!failure && loading && <Skeleton label="Loading projects…" />}
        {!failure && !loading && page && (items.length ? <>
          <div className="columns">
            <span>
              <Button className="projects-sort"
                onClick={() => onSortChange(navigation.sort === "name-asc" ? "name-desc" : "name-asc")}
                aria-label={navigation.sort === "name-asc" ? "Sort by name, ascending" : "Sort by name, descending"}>
                Project<span aria-hidden="true">{navigation.sort === "name-asc" ? "↑" : "↓"}</span>
              </Button>
            </span>
            <span>Created by</span><span>Members</span><span>Caps</span>
          </div>
          <ul role="list" aria-label="Projects">
            {items.map(project => <li key={project.id}>
              <div data-label="Project"><span className="projects-name">{project.name}</span></div>
              <div data-label="Created by">{project.created_by?.name ?? "—"}</div>
              {/* The contract carries no member count for A14; unknown stays unknown. */}
              <div data-label="Members">—</div>
              <div data-label="Caps">{capsLabel(project)}</div>
            </li>)}
          </ul>
        </> : <EmptyState
          message={navigation.filter ? "No projects match this filter." : "No projects yet."}
          action={navigation.filter ? <Button onClick={() => onFilter("")}>Clear filters</Button> : undefined} />)}
        <footer>
          <FormField id="projects-page-size" label="Rows per page">
            {control => <Select {...control} value={navigation.pageSize} disabled={!page || loading}
              onValueChange={next => onPageSize(Number(next))}>
              {pageSizes.map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
            </Select>}
          </FormField>
          <span role="status">
            {page ? first + "–" + last + " of " + page.total_size + " · Page " + navigation.number : ""}
          </span>
          <Button aria-disabled={!page || loading || navigation.number === 1} onClick={onPreviousPage}>Previous</Button>
          <Button aria-disabled={loading || !page?.next_page_token} onClick={onNextPage}>Next</Button>
        </footer>
      </section>
    </div>}
  </RouteShell>;
}
