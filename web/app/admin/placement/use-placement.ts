// Owns placement drafts, unit conversion, cluster reads and ETag-protected writes.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToasts } from "../../../components/feedback/toast.tsx";
import { createSubmitGuard } from "../../../components/forms/submit-guard.ts";
import { mapProblem } from "../../../components/forms/validation.ts";
import { ApiError, createClient } from "../../../data/client.ts";
import type { ClusterOverview, Settings } from "../../../data/contract.ts";

const api = createClient();
const deadline = 20_000;

// OpenAPI defaults fill only omitted fields in a successful settings response.
export const placementDefaults = {
  cpu_overcommit: 1.5,
  disk_overcommit: 2,
  host_reserve_base_mib: 1024,
  host_reserve_per_vm_mib: 50,
  host_reserve_millivcpu: 500,
  live_growth_factor: 2,
  control_plane_cpu_weight: 300,
  system_cpu_weight: 200,
  workload_cpu_weight: 100,
} satisfies Required<NonNullable<Settings["placement"]>>;

type Placement = typeof placementDefaults;
export type PlacementField = keyof Placement;
type Draft = Record<PlacementField, string>;
type Edits = Partial<Draft>;

export const placementFields = Object.keys(placementDefaults) as PlacementField[];
const pointers = placementFields.map(field => "/placement/" + field);

type Bounds = { min: number; max?: number; step: number | "any"; scale: number };
const ratio: Bounds = { min: 1, step: "any", scale: 1 };
const weight: Bounds = { min: 1, max: 10_000, step: 1, scale: 1 };

export const placementBounds: Record<PlacementField, Bounds> = {
  cpu_overcommit: ratio,
  disk_overcommit: ratio,
  host_reserve_base_mib: { min: 0, step: 1 / 1024, scale: 1024 },
  host_reserve_per_vm_mib: { min: 0, step: 1, scale: 1 },
  host_reserve_millivcpu: { min: 0, step: .001, scale: 1000 },
  live_growth_factor: ratio,
  control_plane_cpu_weight: weight,
  system_cpu_weight: weight,
  workload_cpu_weight: weight,
};

function displayDraft(value: Placement) {
  return Object.fromEntries(placementFields.map(field =>
    [field, String(value[field] / placementBounds[field].scale)])) as Draft;
}

export function parsePlacementField(field: PlacementField, text: string) {
  const { min, max, step, scale } = placementBounds[field];
  const value = Number(text);
  const scaled = field === "host_reserve_millivcpu" ? Math.round(value * scale) : value * scale;
  let error: string | undefined;

  if (text.trim() === "" || !Number.isFinite(value)) error = "Enter a number.";
  else if (max !== undefined && (!Number.isInteger(value) || value < min || value > max)) {
    error = "Use a whole number from 1 to 10,000.";
  } else if (value < min) error = "Enter " + min + " or more.";
  else if (field === "host_reserve_millivcpu" && !/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(text)) {
    error = "Enter vCPU with up to 3 decimal places.";
  } else if (step !== "any" && !Number.isSafeInteger(scaled)) {
    error = field === "host_reserve_base_mib"
      ? "Enter a GiB amount in whole MiB increments."
      : "Enter a whole number within range.";
  }

  return { value: scaled, error };
}

export function changedPlacement(saved: Placement, edits: Edits) {
  const patch: Partial<Placement> = {};
  for (const field of placementFields) {
    const text = edits[field];
    if (text === undefined) continue;
    const { value, error } = parsePlacementField(field, text);
    if (error) return undefined;
    if (value !== saved[field]) patch[field] = value;
  }
  return patch;
}

type Snapshot = { value: Placement; etag: string };
type ReadState =
  | { kind: "loading" | "denied" }
  | { kind: "failed"; title: string; instruction: string; requestId?: string }
  | { kind: "ready"; snapshot: Snapshot };
type Conflict = "refreshing" | "refreshFailed" | "review";
type Rejection = {
  messages: string[];
  fields: ReadonlyMap<string, readonly string[]>;
  firstField?: PlacementField;
  requestId?: string;
};

function snapshotOf(settings: Settings): Snapshot {
  if (settings.etag === undefined || !/^"[^"\s]*"$/.test(settings.etag)) throw new ApiError(0);
  return { value: { ...placementDefaults, ...settings.placement }, etag: settings.etag };
}

function rejectionOf(error: unknown): Rejection {
  let fallback = "Couldn’t save placement settings. Try again.";
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 401) fallback = "Your session ended. Sign in again before saving.";
  if (status === 403) fallback = "Only administrators can change placement settings.";
  if (status === 422) fallback = "Nephos rejected the placement settings.";
  const { fieldErrors, formErrors } = mapProblem(error, pointers, fallback);
  return {
    fields: fieldErrors,
    messages: formErrors,
    firstField: placementFields.find(field => fieldErrors.has("/placement/" + field)),
    requestId: error instanceof ApiError ? error.requestId : undefined,
  };
}

export function usePlacement() {
  const { show } = useToasts();
  const [read, setRead] = useState<ReadState>({ kind: "loading" });
  const [overview, setOverview] = useState<ClusterOverview>();
  const [edits, setEdits] = useState<Edits>({});
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState<Conflict>();
  const [rejection, setRejection] = useState<Rejection>();
  const request = useRef<AbortController | null>(null);
  const [submit] = useState(() => createSubmitGuard(setPending));

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(deadline)]);
    setRead({ kind: "loading" });
    setOverview(undefined);
    try {
      // This read also seeds the CSRF header before the form can submit.
      const session = await api.getSession(signal);
      signal.throwIfAborted();
      if (!session.is_admin) {
        setRead({ kind: "denied" });
        return;
      }
      void api.getClusterOverview(signal).then(cluster => {
        if (!signal.aborted) setOverview(cluster);
      }).catch(() => {
        // Settings remain usable when cluster readings are unavailable.
      });
      const settings = await api.getSettings(signal);
      signal.throwIfAborted();
      setRead({ kind: "ready", snapshot: snapshotOf(settings) });
    } catch (error) {
      if (controller.signal.aborted) return;
      const status = error instanceof ApiError ? error.status : undefined;
      setRead({
        kind: "failed",
        title: "Couldn’t load placement settings.",
        instruction: status === 401 ? "Sign in again, then retry."
          : status === 403 ? "Ask an administrator for access, then retry."
          : "Retry to load the settings and their current revision.",
        requestId: error instanceof ApiError ? error.requestId : undefined,
      });
    }
  }, []);

  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, [load]);

  async function refreshConflict(signal: AbortSignal) {
    setConflict("refreshing");
    try {
      const settings = await api.getSettings(AbortSignal.any([signal, AbortSignal.timeout(deadline)]));
      signal.throwIfAborted();
      // Retain edits while refreshing the baseline for untouched fields and the next If-Match.
      setRead({ kind: "ready", snapshot: snapshotOf(settings) });
      setConflict("review");
    } catch {
      if (!signal.aborted) setConflict("refreshFailed");
    }
  }

  const snapshot = read.kind === "ready" ? read.snapshot : undefined;
  const patch = snapshot && changedPlacement(snapshot.value, edits);
  const dirty = !!snapshot && (patch === undefined || Object.keys(patch).length > 0);

  function edit(field: PlacementField, value: string) {
    if (!snapshot) return;
    setEdits(previous => {
      if (value !== String(snapshot.value[field] / placementBounds[field].scale)) {
        return { ...previous, [field]: value };
      }
      const next = { ...previous };
      delete next[field];
      return next;
    });
    setRejection(previous => {
      const key = "/placement/" + field;
      if (!previous?.fields.has(key)) return previous;
      const fields = new Map(previous.fields);
      fields.delete(key);
      return { ...previous, fields };
    });
  }

  function cancel() {
    setEdits({});
    setRejection(undefined);
    if (conflict === "review") setConflict(undefined);
  }

  function save() {
    const signal = request.current?.signal;
    if (!snapshot || !patch || !dirty || !signal || conflict === "refreshing" || conflict === "refreshFailed") return;
    void submit(async () => {
      setRejection(undefined);
      try {
        const settings = await api.updateSettings({ etag: snapshot.etag, placement: patch },
          AbortSignal.any([signal, AbortSignal.timeout(deadline)]));
        signal.throwIfAborted();
        setRead({ kind: "ready", snapshot: snapshotOf(settings) });
        setEdits({});
        setConflict(undefined);
        show({ tone: "success", message: "Placement settings saved." });
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 412) {
          // A numerically unchanged input is absent from the submitted patch and follows the fresh read.
          setEdits(previous => Object.fromEntries(Object.entries(previous)
            .filter(([field]) => Object.hasOwn(patch, field))));
          await refreshConflict(signal);
          return;
        }
        setRejection(rejectionOf(error));
      }
    });
  }

  return {
    read, overview, saved: snapshot?.value,
    draft: snapshot && { ...displayDraft(snapshot.value), ...edits },
    dirty, pending, conflict, rejection,
    edit, cancel, save, retry: load,
    retryConflict: () => {
      const signal = request.current?.signal;
      if (signal && conflict === "refreshFailed") void submit(() => refreshConflict(signal));
    },
  };
}
