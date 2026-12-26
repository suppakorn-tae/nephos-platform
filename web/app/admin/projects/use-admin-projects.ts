// Owns the A14 reads (settings, scoped projects, quota defaults), cursor lifetime, both writes
// and the 412 refresh-then-review flow. The view stays typed props and callbacks only.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToasts } from "../../../components/feedback/toast";
import { createSubmitGuard } from "../../../components/forms/submit-guard";
import { mapProblem } from "../../../components/forms/validation";
import { ApiError, createClient } from "../../../data/client";
import type {
  ListAllProjectsOutput, QuotaDefaults, SetQuotaDefaultsInput, Settings, UpdateSettingsInput,
} from "../../../data/contract";
import type {
  ProjectsAdminDraft, ProjectsDraftField, ProjectsMutationFailure, ProjectsNavigation,
  ProjectsPending, ProjectsQuotaField, ProjectsReadFailure,
} from "./projects-view";

const api = createClient();
const readDeadline = 20_000;
const firstNavigation: ProjectsNavigation = { filter: "", number: 1, pageSize: 25, sort: "name-asc" };

type State = { kind: "loading" } | { kind: "error"; error: unknown }
  | { kind: "ready"; isAdmin: boolean; page: ListAllProjectsOutput; settings: Settings;
      quotaDefaults: QuotaDefaults; pending: ProjectsPending;
      mutationFailure: ProjectsMutationFailure; reviewNotice: boolean };

// Mirrors the directory copy: timeouts and refusals each get their own retry guidance.
export function readFailure(error: unknown): ProjectsReadFailure {
  const status = error instanceof ApiError ? error.status : undefined;
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  if ((error instanceof Error && error.name === "TimeoutError") || status === 408 || status === 504) return {
    title: "The project directory took too long to respond.",
    instruction: "Retry. If the request times out again, contact your administrator.", requestId,
  };
  if (status === 429) return { title: "Too many requests.", instruction: "Wait a moment before retrying.", requestId };
  if (status === 401) return { title: "Your session ended.", instruction: "Sign in again, then retry.", requestId };
  if (status === 403) return {
    title: "You don’t have access to the projects directory.",
    instruction: "Ask an administrator to grant you access, then retry.", requestId,
  };
  if (status === 0) return {
    title: "Nephos returned an invalid project directory response.",
    instruction: "Retry. If the problem persists, contact your administrator.", requestId,
  };
  if (status) return {
    title: status >= 500 ? "The project directory is unavailable." : "Nephos rejected the directory request.",
    instruction: `Nephos returned HTTP ${status}. Retry shortly. If this continues, contact your administrator.`,
    requestId,
  };
  return {
    title: "Couldn’t reach the project directory.",
    instruction: "Check your connection to Nephos and retry.", requestId,
  };
}

// Problem violations name fields as JSON pointers into the request body.
const settingsPointers = ["/projects/allow_project_creation", "/projects/default_max_projects"];
const quotaPointers: string[] = ["/millivcpu", "/ram_mib", "/disk_gib", "/public_ip"];
const violationFields: Record<string, ProjectsDraftField> = {
  "/projects/allow_project_creation": "creation",
  "/projects/default_max_projects": "defaultLimit",
  "/millivcpu": "millivcpu",
  "/ram_mib": "ram_mib",
  "/disk_gib": "disk_gib",
  "/public_ip": "public_ip",
};

function saveFallback(error: unknown, action: "settings" | "quotas") {
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 401) return "Your session ended. Sign in again, then retry.";
  if (status === 403) return "Only administrators can change project settings.";
  if (status === 429) return "Too many attempts. Wait a moment and try again.";
  if (status === 503) return "Project settings are temporarily unavailable. Try again shortly.";
  if (status !== undefined && status !== 400 && status !== 422) {
    return `Couldn’t save the ${action === "settings" ? "project settings" : "default quotas"}. `
      + `Nephos returned HTTP ${status}. Try again shortly.`;
  }
  return action === "settings" ? "Nephos rejected the project settings." : "Nephos rejected the default quotas.";
}

// Field violations attach to their draft key; everything else stays in the form alert.
function mutationFailureOf(error: unknown, action: "settings" | "quotas",
  pointers: readonly string[]): Exclude<ProjectsMutationFailure, null> {
  const { fieldErrors, formErrors } = mapProblem(error, pointers, saveFallback(error, action));
  const fields: Partial<Record<ProjectsDraftField, readonly string[]>> = {};
  for (const pointer of pointers) {
    const violation = fieldErrors.get(pointer);
    if (violation) fields[violationFields[pointer]] = violation;
  }
  return { action, messages: formErrors, fields: Object.keys(fields).length ? fields : undefined };
}

export function useAdminProjects() {
  const { show } = useToasts();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [navigation, setNavigation] = useState<ProjectsNavigation>(firstNavigation);
  const current = useRef<ProjectsNavigation>(firstNavigation);
  // Opaque cursors live in memory: tokens[i] opens page i + 2.
  const tokens = useRef<string[]>([]);
  const request = useRef<AbortController | null>(null);
  // Concurrency tags for the two If-Match writes; both refresh on load, save and 412.
  const settingsEtag = useRef<string | undefined>(undefined);
  const quotaEtag = useRef<string | undefined>(undefined);
  const [submit] = useState(() => createSubmitGuard(() => {}));

  const load = useCallback(async (target: ProjectsNavigation, review = false) => {
    request.current?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    request.current = controller;
    setState({ kind: "loading" });
    try {
      const [session, page, settings, quotaDefaults] = await Promise.all([
        api.getSession(signal),
        api.listAllProjects({
          page_size: target.pageSize,
          page_token: tokens.current[target.number - 2],
          order_by: target.sort === "name-asc" ? "name asc" : "name desc",
          q: target.filter || undefined,
        }, signal),
        api.getSettings(signal),
        api.getQuotaDefaults(signal),
      ]);
      signal.throwIfAborted();
      settingsEtag.current = settings.etag;
      quotaEtag.current = quotaDefaults.etag;
      current.current = target;
      setNavigation(target);
      setState({
        kind: "ready", isAdmin: session.is_admin, page, settings, quotaDefaults,
        pending: null, mutationFailure: null, reviewNotice: review,
      });
    } catch (error) {
      if (signal.aborted) return;
      setState({ kind: "error", error });
    }
  }, []);

  useEffect(() => { void load(firstNavigation); return () => request.current?.abort(); }, [load]);

  const changeQuery = useCallback((patch: Partial<ProjectsNavigation>) => {
    tokens.current = [];
    void load({ ...current.current, ...patch, number: 1 });
  }, [load]);

  const previousPage = useCallback(() => {
    if (state.kind !== "ready" || navigation.number <= 1) return;
    tokens.current.pop();
    void load({ ...navigation, number: navigation.number - 1 });
  }, [state, navigation, load]);

  const nextPage = useCallback(() => {
    if (state.kind !== "ready" || !state.page.next_page_token) return;
    tokens.current.push(state.page.next_page_token);
    void load({ ...navigation, number: navigation.number + 1 });
  }, [state, navigation, load]);

  // One Save writes settings first, then quota defaults; each carries its own If-Match tag.
  const save = useCallback((draft: ProjectsAdminDraft) => {
    void submit(async () => {
      const settingsInput: UpdateSettingsInput = {
        ...(settingsEtag.current !== undefined ? { etag: settingsEtag.current } : {}),
        projects: {
          allow_project_creation: draft.settings.creation === "anyone",
          default_max_projects: draft.settings.defaultLimit === "" ? null : Number(draft.settings.defaultLimit),
        },
      };
      const quotaInput: SetQuotaDefaultsInput = {
        ...(quotaEtag.current !== undefined ? { etag: quotaEtag.current } : {}),
        millivcpu: draft.quotas.millivcpu === "" ? null : Math.round(Number(draft.quotas.millivcpu) * 1000),
        ram_mib: draft.quotas.ram_mib === "" ? null : Math.round(Number(draft.quotas.ram_mib) * 1024),
        disk_gib: draft.quotas.disk_gib === "" ? null : Number(draft.quotas.disk_gib),
        public_ip: draft.quotas.public_ip === "" ? null : Number(draft.quotas.public_ip),
      };
      setState(previous => previous.kind === "ready"
        ? { ...previous, pending: { action: "settings" }, mutationFailure: null } : previous);
      let settingsSaved = false;
      try {
        const saved = await api.updateSettings(settingsInput);
        settingsEtag.current = saved.etag;
        settingsSaved = true;
        setState(previous => previous.kind === "ready"
          ? { ...previous, settings: saved, pending: { action: "quotas" } } : previous);
        const savedQuotas = await api.setQuotaDefaults(quotaInput);
        quotaEtag.current = savedQuotas.etag;
        setState(previous => previous.kind === "ready"
          ? { ...previous, quotaDefaults: savedQuotas, pending: null, reviewNotice: false } : previous);
        show({ tone: "success", message: "Project settings saved." });
      } catch (error) {
        // A 412 means another admin wrote since this draft loaded: refresh both reads and
        // let the admin review the refreshed values before the next write.
        if (error instanceof ApiError && error.status === 412) {
          await load(current.current, true);
          return;
        }
        const action = settingsSaved ? "quotas" : "settings";
        const failure = mutationFailureOf(error, action, settingsSaved ? quotaPointers : settingsPointers);
        const messages = settingsSaved
          ? ["Project creation settings were saved. Default quotas were not.", ...failure.messages ?? []]
          : failure.messages;
        setState(previous => previous.kind === "ready"
          ? { ...previous, pending: null, mutationFailure: { ...failure, messages } } : previous);
      }
    });
  }, [load, show, submit]);

  const ready = state.kind === "ready" ? state : undefined;
  return {
    navigation,
    page: ready?.page,
    settings: ready?.settings,
    quotaDefaults: ready?.quotaDefaults,
    isAdmin: ready?.isAdmin ?? false,
    loading: state.kind === "loading",
    failure: state.kind === "error" ? readFailure(state.error) : undefined,
    pending: ready?.pending ?? null,
    mutationFailure: ready?.mutationFailure ?? null,
    reviewNotice: ready?.reviewNotice ?? false,
    save,
    refresh: () => void load(current.current),
    dismissReview: () => setState(previous => previous.kind === "ready"
      ? { ...previous, reviewNotice: false } : previous),
    setFilter: (value: string) => changeQuery({ filter: value }),
    setSort: (sort: ProjectsNavigation["sort"]) => changeQuery({ sort }),
    setPageSize: (pageSize: number) => changeQuery({ pageSize }),
    previousPage,
    nextPage,
  };
}
