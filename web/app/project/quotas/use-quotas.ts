// Owns scoped quota reads, draft validation and owner-only saves.
import { useEffect, useRef, useState } from "react";
import { createSubmitGuard } from "../../../components/forms/submit-guard.ts";
import { mapProblem } from "../../../components/forms/validation.ts";
import { ApiError, createClient } from "../../../data/client.ts";
import type { Project, QuotaCaps, QuotaLine } from "../../../data/contract.ts";

const api = createClient();
const readDeadline = 20_000;

export const quotaResources: Record<QuotaLine["resource"], { label: string; divisor: number; unit?: string }> = {
  millivcpu: { label: "vCPU", divisor: 1000 },
  ram_mib: { label: "RAM", divisor: 1024, unit: "GiB" },
  disk_gib: { label: "Disk", divisor: 1, unit: "GiB" },
  public_ip: { label: "Pseudo public IPs", divisor: 1 },
  orbs: { label: "Orbs", divisor: 1 },
  sparks: { label: "Sparks", divisor: 1 },
  cubes: { label: "Cubes", divisor: 1 },
};

export function quotaCapOrigin(line: QuotaLine, name: string) {
  if (line.source === "project") return "Set for " + name;
  if (line.source === "cluster_default") return line.cap == null ? "Cluster default (none)" : "Cluster default";
  return "None";
}

export function quotaDisplayValue(resource: QuotaLine["resource"], value: number) {
  const { divisor } = quotaResources[resource];
  if (divisor === 1 || !Number.isSafeInteger(value) || value < 0) return String(value / divisor);

  // Keep the fractional part exact even when dividing a large cap would lose digits.
  const cap = BigInt(value);
  const scale = BigInt(divisor);
  const remainder = Number(cap % scale);
  return String(cap / scale) + (remainder ? String(remainder / divisor).slice(1) : "");
}

type ReadFailure = { title: string; instruction: string; requestId?: string };
export type ReadyQuotas = {
  kind: "ready";
  project: Pick<Project, "name" | "my_role">;
  lines: readonly QuotaLine[];
  etag?: string;
  readOnly: boolean;
};
export type QuotasState =
  | { kind: "loading" }
  | { kind: "failed"; failure: ReadFailure }
  | ReadyQuotas;

export function canEditQuotas(state: ReadyQuotas) {
  return state.project.my_role === "owner" && !state.readOnly;
}

async function loadQuotas(projectId: string, signal: AbortSignal): Promise<ReadyQuotas> {
  const input = { project: projectId };
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(readDeadline)]);
  const [quotas, { project, cluster }] = await Promise.all([
    api.getQuotas(input, deadline), api.getProjectSummary(input, deadline),
  ]);
  deadline.throwIfAborted();
  if (quotas.project_id.toLowerCase() !== projectId || project.id.toLowerCase() !== projectId) {
    throw new Error("Quota response does not match the selected project");
  }
  return { kind: "ready", project, lines: quotas.lines, etag: quotas.etag, readOnly: cluster?.status === "read_only" };
}

function readFailure(error: unknown): ReadFailure {
  const status = error instanceof ApiError ? error.status : undefined;
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  if (status === 403 || status === 404) return {
    title: "Project quotas aren’t available to you.",
    instruction: "Check that you have access to this project or return to Projects.",
    requestId,
  };
  if (status === 401) return {
    title: "Your session ended.", instruction: "Sign in again, then retry.", requestId,
  };
  if ((error instanceof Error && error.name === "TimeoutError") || status === 408 || status === 504) return {
    title: "Project quotas took too long to respond.", instruction: "Wait a moment and retry.", requestId,
  };
  if (status === 429) return {
    title: "Too many requests.", instruction: "Wait a moment before retrying.", requestId,
  };
  return {
    title: "Couldn’t load project quotas.",
    instruction: "Retry. If the problem persists, contact your administrator.",
    requestId,
  };
}

export function useQuotas(projectId?: string) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<QuotasState>({ kind: "loading" });

  useEffect(() => {
    if (!projectId) return;
    const controller = new AbortController();
    void loadQuotas(projectId, controller.signal)
      .then(loaded => { if (!controller.signal.aborted) setState(loaded); })
      .catch(error => {
        if (controller.signal.aborted) return;
        setState({ kind: "failed", failure: readFailure(error) });
        controller.abort();
      });
    return () => controller.abort();
  }, [projectId, attempt]);

  function retry() {
    setState({ kind: "loading" });
    setAttempt(previous => previous + 1);
  }

  return { state, retry, update: setState };
}

type CapField = keyof QuotaCaps;
type EditableLine = QuotaLine & { resource: CapField };
const capFields: readonly CapField[] = ["millivcpu", "ram_mib", "disk_gib", "public_ip"];

export function isQuotaCapField(resource: QuotaLine["resource"]): resource is CapField {
  return capFields.some(field => field === resource);
}

function projectCap(line: QuotaLine) {
  return line.source === "project" ? line.cap ?? null : null;
}

export function parseQuotaCap(field: CapField, input: string): number | null {
  const value = input.trim();
  if (!value) return null;
  const { divisor } = quotaResources[field];
  if (divisor === 1 ? !/^\d+$/.test(value) : !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) {
    throw new Error(divisor === 1 ? "Enter a non-negative whole number." : "Enter a non-negative number.");
  }
  const [whole, fraction = ""] = value.split(".");
  if (field === "millivcpu" && fraction.length > 3) throw new Error("Use up to 3 decimal places.");

  // RAM is exact only when the GiB value represents a whole number of MiB.
  const significantFraction = fraction.replace(/0+$/, "");
  const ramPrecisionError = "Enter a GiB value that converts to whole MiB.";
  if (significantFraction.length > 10) throw new Error(ramPrecisionError);
  const scale = BigInt(10) ** BigInt(significantFraction.length);
  const scaledFraction = BigInt(significantFraction) * BigInt(divisor);
  if (scaledFraction % scale !== BigInt(0)) throw new Error(ramPrecisionError);
  const cap = BigInt(whole) * BigInt(divisor) + scaledFraction / scale;
  if (cap > Number.MAX_SAFE_INTEGER) throw new Error("This cap is too large.");
  return Number(cap);
}

function validateCap(field: CapField, value: string) {
  try {
    return { cap: parseQuotaCap(field, value) };
  } catch (error) {
    return { message: (error as Error).message };
  }
}

type Draft = Partial<Record<CapField, string>>;
const changedNotice = "Quotas changed while you were editing. Review the current caps and your draft before saving again.";

export function useQuotaEditor(projectId: string, state: ReadyQuotas,
  update: (state: QuotasState) => void, onClose: () => void, onSaved: () => void) {
  const [draft, setDraft] = useState<Draft>({});
  const [errors, setErrors] = useState(new Map<string, string[]>());
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [focus, setFocus] = useState<{ field: string }>();
  const [busy, setBusy] = useState(false);
  const [submit] = useState(() => createSubmitGuard(setBusy));
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState<string>();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  const fields = state.lines.filter((line): line is EditableLine => isQuotaCapField(line.resource));

  function checkField(field: CapField, value: string) {
    const { message } = validateCap(field, value);
    setErrors(previous => {
      const next = new Map(previous);
      if (message) next.set("/" + field, [message]);
      else next.delete("/" + field);
      return next;
    });
  }

  function change(field: CapField, value: string) {
    setDraft(previous => ({ ...previous, [field]: value }));
    if (errors.has("/" + field)) checkField(field, value);
  }

  async function refresh(signal: AbortSignal, notice = changedNotice) {
    setNeedsRefresh(true);
    setRefreshNotice(undefined);
    setFormErrors([]);
    try {
      const latest = await loadQuotas(projectId, signal);
      if (signal.aborted) return;
      update(latest);
      if (!latest.etag) {
        setFormErrors(["The current quota version is unavailable. Refresh quotas before saving."]);
        return;
      }
      setNeedsRefresh(false);
      setRefreshNotice(notice);
    } catch (error) {
      if (signal.aborted) return;
      const failure = readFailure(error);
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
        update({ kind: "failed", failure });
      } else {
        setFormErrors(["Couldn’t refresh quotas. Refresh quotas to review the latest caps before saving."]);
      }
    }
  }

  function run(action: (signal: AbortSignal) => Promise<void>) {
    void submit(async () => {
      const controller = new AbortController();
      active.current = controller;
      try {
        await action(controller.signal);
      } finally {
        controller.abort();
        active.current = null;
      }
    });
  }

  function save() {
    const { etag } = state;
    if (!canEditQuotas(state) || !etag || needsRefresh) return;
    run(async signal => {
      setFormErrors([]);
      const invalid = new Map<string, string[]>();
      const caps: QuotaCaps = {};
      const changed: Draft = {};
      for (const line of fields) {
        const field = line.resource;
        const proposed = draft[field];
        if (proposed === undefined) continue;
        const result = validateCap(field, proposed);
        if (result.cap === undefined) invalid.set("/" + field, [result.message]);
        else if (result.cap !== projectCap(line)) {
          caps[field] = result.cap;
          changed[field] = proposed;
        }
      }
      setErrors(invalid);
      const firstInvalid = invalid.keys().next().value;
      if (firstInvalid) {
        setFocus({ field: firstInvalid });
        return;
      }
      if (Object.keys(caps).length === 0) {
        onClose();
        return;
      }
      setDraft(changed);
      setRefreshNotice(undefined);
      try {
        const result = await api.setQuotas({ project: projectId, etag, ...caps },
          AbortSignal.any([signal, AbortSignal.timeout(readDeadline)]));
        if (signal.aborted) return;
        if (result.project_id.toLowerCase() !== projectId) throw new ApiError(0);
        update({ ...state, lines: result.lines, etag: result.etag });
        onSaved();
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 412) {
          await refresh(signal);
        } else if (error instanceof ApiError && error.status === 422) {
          const pointers = fields.map(line => "/" + line.resource);
          const problem = mapProblem(error, pointers, "The quota changes were rejected. Review the caps and try again.");
          setErrors(problem.fieldErrors);
          setFormErrors(problem.formErrors);
          const first = pointers.find(pointer => problem.fieldErrors.has(pointer));
          if (first) setFocus({ field: first });
        } else if (!(error instanceof ApiError) || [0, 401, 403, 404, 408, 504].includes(error.status)) {
          await refresh(signal, "The save could not be confirmed. Review the current caps before saving again.");
        } else {
          setFormErrors(["Couldn’t save quotas. Try again.", ...(error.requestId ? ["Request ID: " + error.requestId] : [])]);
        }
      }
    });
  }

  function fieldValue(line: EditableLine) {
    const cap = projectCap(line);
    return draft[line.resource] ?? (cap === null ? "" : quotaDisplayValue(line.resource, cap));
  }

  function step(line: EditableLine, direction: -1 | 1) {
    const { resource } = line;
    const { divisor } = quotaResources[resource];
    const current = validateCap(resource, fieldValue(line)).cap ?? 0;
    const cap = Math.max(0, current + direction * divisor);
    if (Number.isSafeInteger(cap)) change(resource, quotaDisplayValue(resource, cap));
  }

  const refreshRequired = needsRefresh || !state.etag;
  return { fieldValue, change, checkField, step, save, busy, focus, errors, formErrors,
    refreshNotice, refreshRequired, refresh: () => run(signal => refresh(signal)) };
}
