// Owns scoped O15 reads, the editable draft and conditional project writes.
import { useEffect, useRef, useState } from "react";
import { mapProblem } from "../../../components/forms/validation.ts";
import { ApiError, createClient } from "../../../data/client.ts";
import type { Project, ProjectSummary, ProjectUpdate } from "../../../data/contract.ts";

const api = createClient();
const deadline = 20_000;
const fields = ["name", "description"] as const;
type Field = typeof fields[number];
type Draft = Partial<Record<Field, string>>;

export const ownerNote = "Only owners can change these.";
const versionNotice = "Refresh project settings to get the current project version.";
const changedNotice = "Project settings changed while you were editing. Review your draft before saving again.";

const resources = { orbs: "Orb", volumes: "volume", vpcs: "VPC", backups: "backup" } as const;
const resourceNames = new Intl.ListFormat("en", { style: "long", type: "conjunction" });

export function projectDeleteState(name: string, counts: ProjectSummary["counts"], limit?: number | null) {
  const remaining: string[] = [];
  let complete = true;
  for (const resource of Object.keys(resources) as (keyof typeof resources)[]) {
    const total = counts[resource]?.total;
    if (total === undefined) complete = false;
    else if (total > 0) remaining.push(`${total} ${resources[resource]}${total === 1 ? "" : "s"}`);
  }
  if (remaining.length) return { allowed: false, message: `${name} still has ${resourceNames.format(remaining)}.` };
  if (!complete) return { allowed: false, message: "Project resource counts are unavailable." };
  return { allowed: true, message: `${name} is empty.${limit == null ? "" : ` Deleting it frees one of your ${limit} ${limit === 1 ? "project" : "projects"}.`}` };
}

export function projectPatch(project: Pick<Project, Field>, draft: Draft): ProjectUpdate {
  const patch: ProjectUpdate = {};
  if (draft.name !== undefined && draft.name !== project.name) patch.name = draft.name;
  if (draft.description !== undefined && draft.description !== (project.description ?? "")) {
    patch.description = draft.description || null;
  }
  return patch;
}

type Ready = { kind: "ready"; project: Project; counts: ProjectSummary["counts"]; limit?: number | null };
type State = Ready | { kind: "loading" } | { kind: "error"; error: unknown };
type Action = "save" | "refresh" | "delete";

function requestSignal(signal: AbortSignal) {
  return AbortSignal.any([signal, AbortSignal.timeout(deadline)]);
}

function scopedProject(project: Project, projectId: string) {
  if (project.id.toLowerCase() !== projectId) throw new ApiError(0);
  return project;
}

async function loadSettings(projectId: string, signal: AbortSignal): Promise<Ready> {
  const input = { project: projectId };
  const request = requestSignal(signal);
  const [project, summary, me] = await Promise.all([api.getProject(input, request), api.getProjectSummary(input, request),
    api.getMe(request).catch(() => undefined)]);
  request.throwIfAborted();
  scopedProject(summary.project, projectId);
  return { kind: "ready", project: scopedProject(project, projectId), counts: summary.counts, limit: me?.project_limit.max_projects };
}

function status(error: unknown) {
  return error instanceof ApiError ? error.status : undefined;
}

export function readFailure(error: unknown) {
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  switch (status(error)) {
    case 401: return { title: "Your session ended.", instruction: "Sign in again, then retry.", requestId };
    case 403:
    case 404: return { title: "Project settings aren’t available to you.",
      instruction: "Check that you have access to this project or return to Projects.", requestId };
    default: return { title: "Couldn’t load project settings.", instruction: "Wait a moment and retry.", requestId };
  }
}

function messages(error: unknown, message: string) {
  const id = error instanceof ApiError ? error.requestId : undefined;
  return id ? [message, `Request ID ${id}`] : [message];
}

export function useProjectSettings(projectId: string | undefined, onDeleted: () => void) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<Draft>({});
  const [fieldErrors, setFieldErrors] = useState(new Map<string, string[]>());
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [focus, setFocus] = useState<{ field: Field }>();
  const [notice, setNotice] = useState<{ tone: "info" | "warning"; message: string }>();
  const [stale, setStale] = useState(false);
  const [pending, setPending] = useState<Action>();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteErrors, setDeleteErrors] = useState<string[]>([]);
  const active = useRef<AbortController | null>(null);
  const session = useRef<ReturnType<typeof api.getSession> | null>(null);

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (!projectId) return;
    const controller = new AbortController();
    void loadSettings(projectId, controller.signal).then(loaded => {
      if (!controller.signal.aborted) setState(loaded);
    }).catch(error => {
      if (controller.signal.aborted) return;
      setState({ kind: "error", error });
      controller.abort();
    });
    return () => controller.abort();
  }, [projectId, attempt]);

  async function run(action: Action, execute: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(action);
    try {
      await execute(controller.signal);
    } finally {
      if (!controller.signal.aborted) setPending(undefined);
      controller.abort();
      active.current = null;
    }
  }

  async function seedCsrf(signal: AbortSignal) {
    // As on Members, one session read seeds the shared client’s CSRF header for this mount.
    session.current ??= api.getSession(requestSignal(signal));
    await session.current.catch(error => {
      session.current = null;
      throw error;
    });
    signal.throwIfAborted();
  }

  async function refresh(signal: AbortSignal, message: string) {
    if (!projectId) return;
    setStale(true);
    setNotice(undefined);
    setFormErrors([]);
    try {
      const latest = await loadSettings(projectId, signal);
      if (signal.aborted) return;
      setState(latest);
      setStale(false);
      setNotice({ tone: "warning", message });
    } catch (error) {
      if (signal.aborted) return;
      setFormErrors(messages(error, "Couldn’t refresh project settings. Your draft is still here."));
    }
  }

  const project = state.kind === "ready" ? state.project : undefined;
  const canEdit = project?.my_role === "owner";
  // A weak or missing tag cannot satisfy If-Match.
  const etag = !stale && project?.etag?.startsWith('"') && project.etag.endsWith('"') ? project.etag : undefined;
  const patch = project ? projectPatch(project, draft) : {};
  const deleteState = state.kind === "ready" ? projectDeleteState(state.project.name, state.counts, state.limit) : undefined;
  const canDelete = canEdit && !!etag && !!deleteState?.allowed;

  function change(field: Field, value: string) {
    setDraft(previous => ({ ...previous, [field]: value === (project?.[field] ?? "") ? undefined : value }));
    if (fieldErrors.has("/" + field)) {
      setFieldErrors(previous => {
        const next = new Map(previous);
        next.delete("/" + field);
        return next;
      });
    }
  }

  function save() {
    if (!projectId || state.kind !== "ready" || !canEdit || !etag || !Object.keys(patch).length || deleteOpen) return;
    void run("save", async signal => {
      setFieldErrors(new Map());
      setFormErrors([]);
      setNotice(undefined);
      try {
        await seedCsrf(signal);
        const saved = await api.updateProject({ project: projectId, etag, ...patch }, requestSignal(signal));
        if (signal.aborted) return;
        setState({ ...state, project: scopedProject(saved, projectId) });
        setDraft({});
        setNotice({ tone: "info", message: "Project settings saved." });
      } catch (error) {
        if (signal.aborted) return;
        if (status(error) === 412) await refresh(signal, changedNotice);
        else if (status(error) === 422) {
          const problem = mapProblem(error, fields.map(field => "/" + field), "The changes were rejected. Review the fields and try again.");
          setFieldErrors(problem.fieldErrors);
          setFormErrors(problem.formErrors);
          const field = fields.find(candidate => problem.fieldErrors.has("/" + candidate));
          if (field) setFocus({ field });
        } else {
          const message = status(error) === 403 ? "You don’t have permission to save these changes."
            : status(error) === 409 ? "These changes conflict with the current project settings. Review your draft and try again."
            : "Couldn’t save project settings. Try again.";
          setFormErrors(messages(error, message));
        }
      }
    });
  }

  function changeDeleteOpen(open: boolean) {
    if (active.current || (open && !canDelete)) return;
    setDeleteErrors([]);
    setDeleteOpen(open);
  }

  async function confirmDelete() {
    if (!projectId || !deleteOpen || !canDelete) return;
    await run("delete", async signal => {
      setDeleteErrors([]);
      try {
        await seedCsrf(signal);
        await api.deleteProject({ project: projectId, etag }, requestSignal(signal));
        if (!signal.aborted) onDeleted();
      } catch (error) {
        if (signal.aborted) return;
        if (status(error) === 412) {
          setStale(true);
          try {
            const latest = await loadSettings(projectId, signal);
            if (signal.aborted) return;
            setState(latest);
            setStale(false);
            setDeleteErrors(["The project changed before it could be deleted. Review the current project and resources before trying again."]);
          } catch {
            if (!signal.aborted) setDeleteErrors(["The project changed before it could be deleted. Cancel and refresh project settings."]);
          }
        } else throw error;
      }
    });
  }

  function deleteFailed(error: unknown) {
    const code = status(error);
    if (code === 409 || code === 412) setStale(true);
    const message = code === 403 ? "You don’t have permission to delete this project."
      : code === 404 ? "This project is no longer available."
      : code === 409 ? "The project can’t be deleted while it still has resources. Cancel and refresh project settings."
      : code === 412 ? "The project changed before it could be deleted. Cancel and refresh project settings."
      : "Couldn’t delete the project. Try again.";
    setDeleteErrors(messages(error, message));
  }

  return { state, canEdit, canDelete, deleteState, pending, fieldErrors, formErrors, focus, notice, draft,
    saveReason: !canEdit ? ownerNote : !etag ? versionNotice : !Object.keys(patch).length ? "No changes to save." : undefined,
    versionNotice: canEdit && !etag ? versionNotice : undefined,
    change, save, deleteOpen, deleteErrors, changeDeleteOpen, confirmDelete, deleteFailed,
    refresh: () => void run("refresh", signal => refresh(signal, "Project settings refreshed.")),
    retry: () => { setState({ kind: "loading" }); setAttempt(previous => previous + 1); } };
}
