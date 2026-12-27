// Owns A9 reads, independent form drafts and conditional saves.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToasts } from "../../../components/feedback/toast.tsx";
import { createSubmitGuard } from "../../../components/forms/submit-guard.ts";
import { mapProblem } from "../../../components/forms/validation.ts";
import { ApiError, createClient } from "../../../data/client.ts";
import type { ClusterOverview, Settings } from "../../../data/contract.ts";

const api = createClient();
const deadline = 20_000;

// Defaults apply only when a successful read omits a writable field.
export const clusterDefaults = {
  voter_target: 3,
  promotion_wait_s: 300,
  lease_ms: 4000,
  election_timeout_ms: 6000,
  drift_margin_ms: 500,
  underlay_mtu: 1500,
};
export const metricsDefaults = {
  full_days: 7,
  hourly_days: 365,
} satisfies Required<NonNullable<Settings["metrics"]>>;

type ClusterField = keyof typeof clusterDefaults;
type MetricsField = keyof typeof metricsDefaults;
export type SettingsField = ClusterField | MetricsField;
type Values<Field extends SettingsField> = Record<Field, number>;
type Draft<Field extends SettingsField> = Partial<Record<Field, string>>;
type Patch<Field extends SettingsField> = Partial<Values<Field>>;

const timingFields = ["lease_ms", "election_timeout_ms", "drift_margin_ms"] as const;
type TimingValues = Values<typeof timingFields[number]>;

export function leaseTiming(values: TimingValues) {
  // A sum or a strict bound can exceed the safe integer range of its inputs.
  const sumMs = BigInt(values.lease_ms) + BigInt(values.drift_margin_ms);
  const timeoutMs = BigInt(values.election_timeout_ms);
  const deltaMs = sumMs - timeoutMs;
  const leaseLimitMs = timeoutMs - BigInt(values.drift_margin_ms);
  return {
    ...values, sumMs, timeoutMs, deltaMs, safe: sumMs < timeoutMs, leaseLimitMs,
    maxSafeLeaseMs: leaseLimitMs - BigInt(1), minSafeTimeoutMs: sumMs + BigInt(1),
  };
}

export type LeaseTiming = ReturnType<typeof leaseTiming>;

export type ServiceAddresses = {
  vip_address?: string;
  nephos_vip?: { address: string; prefix_len: number; vlan_id: number } | null;
};
type ClusterConfig = Patch<ClusterField> & ServiceAddresses & { etag?: string };
type ClusterConfigBinding = {
  getClusterConfig: (signal: AbortSignal) => Promise<ClusterConfig>;
  updateClusterConfig: (input: Patch<ClusterField> & { etag: string }, signal: AbortSignal) => Promise<ClusterConfig>;
};

export const clusterFields = Object.keys(clusterDefaults) as ClusterField[];
const metricsFields = Object.keys(metricsDefaults) as MetricsField[];
export const fieldRules: Record<SettingsField, { scale: number; min?: number; step: number | "any" }> = {
  voter_target: { scale: 1, min: 1, step: 1 },
  promotion_wait_s: { scale: 60, min: 1 / 60, step: "any" },
  lease_ms: { scale: 1000, step: .001 },
  election_timeout_ms: { scale: 1000, step: .001 },
  drift_margin_ms: { scale: 1000, step: .001 },
  underlay_mtu: { scale: 1, step: 1 },
  full_days: { scale: 1, step: 1 },
  hourly_days: { scale: 1, step: 1 },
};

function display(field: SettingsField, value: number) {
  return String(value / fieldRules[field].scale);
}

function readField(field: SettingsField, text: string) {
  const { scale, min } = fieldRules[field];
  const amount = Number(text);
  const value = Math.round(amount * scale);
  if (!text.trim() || !Number.isFinite(amount)) return { error: "Enter a number." };
  if (min !== undefined && amount < min) {
    return { error: field === "promotion_wait_s" ? "Enter at least 1 second." : "Enter 1 or more." };
  }
  if (!Number.isSafeInteger(value) || value / scale !== amount) {
    const unit = scale === 60 ? " seconds" : scale === 1000 ? " milliseconds" : "";
    return { error: "Enter a value in whole" + (unit || " numbers") + "." };
  }
  if (field === "underlay_mtu" && value !== 1500 && value !== 9000) return { error: "Select 1500 or 9000 bytes." };
  return { value };
}

export function changesTo<Field extends SettingsField>(fields: readonly Field[], saved: Values<Field>, edits: Draft<Field>) {
  const patch: Patch<Field> = {};
  const errors = new Map<Field, string>();
  for (const field of fields) {
    const text = edits[field];
    if (text === undefined) continue;
    const { value, error } = readField(field, text);
    if (error !== undefined) errors.set(field, error);
    else if (value !== undefined && value !== saved[field]) patch[field] = value;
  }
  return { patch, errors };
}

type ReadFailure = { instruction: string; requestId?: string };

function readFailure(error: unknown): ReadFailure {
  const status = error instanceof ApiError ? error.status : undefined;
  return {
    instruction: status === 401 ? "Sign in again, then retry."
      : status === 403 ? "Ask an administrator for access, then retry."
      : "Retry to load the current values and their revision.",
    requestId: error instanceof ApiError ? error.requestId : undefined,
  };
}

export function saveRejection(error: unknown, pointers: readonly string[]) {
  const status = error instanceof ApiError ? error.status : undefined;
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  if (status === 422) {
    const { formErrors, fieldErrors } = mapProblem(error, pointers, "Nephos rejected these settings. Review your edits and try again.");
    return { messages: formErrors, fields: fieldErrors, requestId };
  }
  const message = status === 401 ? "Your session ended. Sign in again before saving."
    : status === 403 ? "You no longer have permission to save these settings."
    : status === 409 ? "The cluster’s current state conflicts with these changes. Review your edits and try again."
    : "Couldn’t save these settings. Try again.";
  return { messages: [message], fields: new Map<string, string[]>(), requestId };
}

type Resource<Field extends SettingsField, Data extends { etag?: string }> = {
  label: string;
  fields: readonly Field[];
  defaults: Values<Field>;
  prefix: string;
  values: (data: Data) => Patch<Field> | undefined;
  timingValues?: (values: Values<Field>) => TimingValues;
  read: (signal: AbortSignal) => Promise<Data>;
  write: (etag: string, patch: Patch<Field>, signal: AbortSignal) => Promise<Data>;
};

const monitoring: Resource<MetricsField, Settings> = {
  label: "Monitoring history", fields: metricsFields, defaults: metricsDefaults, prefix: "/metrics/",
  values: settings => settings.metrics,
  read: signal => api.getSettings(signal),
  write: (etag, metrics, signal) => api.updateSettings({ etag, metrics }, signal),
};

// The generated dashboard client must provide both operations before this form can load.
function clusterResource(binding?: ClusterConfigBinding): Resource<ClusterField, ClusterConfig> | undefined {
  if (!binding) return undefined;
  return {
    label: "Cluster configuration", fields: clusterFields, defaults: clusterDefaults, prefix: "/",
    values: config => config,
    timingValues: ({ lease_ms, election_timeout_ms, drift_margin_ms }) => ({ lease_ms, election_timeout_ms, drift_margin_ms }),
    read: signal => binding.getClusterConfig(signal),
    write: (etag, patch, signal) => binding.updateClusterConfig({ etag, ...patch }, signal),
  };
}

function snapshotOf<Field extends SettingsField, Data extends { etag?: string }>(
  resource: Resource<Field, Data>, data: Data,
) {
  const { etag } = data;
  if (etag === undefined || !/^"[^"\s]*"$/.test(etag)) throw new ApiError(0);
  const values = resource.values(data);
  const saved = { ...resource.defaults };
  for (const field of resource.fields) {
    const value = values?.[field];
    if (value === undefined) continue;
    if (!Number.isSafeInteger(value)) throw new ApiError(0);
    saved[field] = value;
  }
  return { data, etag, saved };
}

type Conflict = "refreshing" | "refreshFailed" | "review";
type Rejection = ReturnType<typeof saveRejection> & { submittedTiming?: LeaseTiming };

function useSettingsForm<Field extends SettingsField, Data extends { etag?: string }>(
  enabled: boolean, resource?: Resource<Field, Data>,
) {
  const { show } = useToasts();
  const request = useRef<AbortController | null>(null);
  const [snapshot, setSnapshot] = useState<ReturnType<typeof snapshotOf<Field, Data>>>();
  const [failure, setFailure] = useState<ReadFailure>();
  const [edits, setEdits] = useState<Draft<Field>>({});
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState<Conflict>();
  const [rejection, setRejection] = useState<Rejection>();
  const [focus, setFocus] = useState<{ field: Field }>();
  const [submit] = useState(() => createSubmitGuard(setPending));

  const load = useCallback(async () => {
    if (!enabled || !resource) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setFailure(undefined);
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(deadline)]);
      const data = await resource.read(signal);
      signal.throwIfAborted();
      setSnapshot(snapshotOf(resource, data));
    } catch (error) {
      if (!controller.signal.aborted) setFailure(readFailure(error));
    }
  }, [enabled, resource]);

  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, [load]);

  async function refresh(signal: AbortSignal) {
    if (!resource) return;
    setConflict("refreshing");
    try {
      const data = await resource.read(AbortSignal.any([signal, AbortSignal.timeout(deadline)]));
      signal.throwIfAborted();
      setSnapshot(snapshotOf(resource, data));
      setConflict("review");
    } catch {
      if (!signal.aborted) setConflict("refreshFailed");
    }
  }

  const changes = resource && snapshot && changesTo(resource.fields, snapshot.saved, edits);
  const timing = changes && resource.timingValues && !Array.from(changes.errors.keys()).some(
    field => timingFields.some(timingField => timingField === field),
  ) ? leaseTiming(resource.timingValues({ ...snapshot.saved, ...changes.patch })) : undefined;
  const dirty = !!changes && (changes.errors.size > 0 || Object.keys(changes.patch).length > 0);
  const fields = resource?.fields ?? [];
  const prefix = resource?.prefix ?? "/";

  function reject(result: Rejection) {
    setRejection(result);
    const field = fields.find(field => result.fields.has(prefix + field));
    setFocus(field && { field });
  }

  function edit(field: Field, value: string) {
    setEdits(previous => ({ ...previous, [field]: value }));
    setRejection(previous => {
      if (!previous?.fields.has(prefix + field)) return previous;
      const next = new Map(previous.fields);
      next.delete(prefix + field);
      return { ...previous, fields: next };
    });
  }

  function save() {
    const signal = request.current?.signal;
    if (!resource || !snapshot || !changes || !dirty || !signal || pending || timing?.safe === false
      || conflict === "refreshing" || conflict === "refreshFailed") return;
    if (changes.errors.size) {
      const fields = new Map(Array.from(changes.errors, ([field, message]) => [prefix + field, [message]]));
      reject({ messages: [], fields, requestId: undefined });
      return;
    }
    void submit(async () => {
      setRejection(undefined);
      setFocus(undefined);
      try {
        const data = await resource.write(snapshot.etag, changes.patch,
          AbortSignal.any([signal, AbortSignal.timeout(deadline)]));
        signal.throwIfAborted();
        setSnapshot(snapshotOf(resource, data));
        setEdits({});
        setConflict(undefined);
        show({ tone: "success", message: resource.label + " saved." });
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 412) {
          // Untouched inputs follow the new baseline. Only submitted edits survive the refresh.
          setEdits(previous => Object.fromEntries(Object.entries(previous)
            .filter(([field]) => Object.hasOwn(changes.patch, field))) as Draft<Field>);
          await refresh(signal);
        } else {
          const result = saveRejection(error, fields.map(field => prefix + field));
          const timingRefused = timing && error instanceof ApiError && (
            (error.status === 422 && timingFields.some(field => result.fields.has(prefix + field)))
            || (error.status === 409 && timingFields.some(field => Object.hasOwn(changes.patch, field)))
          );
          reject({ ...result, submittedTiming: timingRefused ? timing : undefined });
        }
      }
    });
  }

  return {
    data: snapshot?.data, available: !!resource, failure, dirty, pending, conflict, rejection, focus, timing,
    value: (field: Field) => edits[field] ?? (snapshot ? display(field, snapshot.saved[field]) : ""),
    messages: (field: Field) => rejection?.fields.get(prefix + field),
    edit, save, retry: load,
    retryConflict: () => {
      const signal = request.current?.signal;
      if (signal && conflict === "refreshFailed") void submit(() => refresh(signal));
    },
  };
}

type Access = { kind: "loading" | "denied" | "admin" } | { kind: "failed"; failure: ReadFailure };

export function useClusterSettings(binding?: ClusterConfigBinding) {
  const [access, setAccess] = useState<Access>({ kind: "loading" });
  const [name, setName] = useState<string>();
  const [nodes, setNodes] = useState<ClusterOverview["nodes"]>();
  const request = useRef<AbortController | null>(null);
  const [configuration] = useState(() => clusterResource(binding));
  const cluster = useSettingsForm(access.kind === "admin", configuration);
  const metrics = useSettingsForm(access.kind === "admin", monitoring);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setAccess({ kind: "loading" });
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(deadline)]);
    try {
      // Verify the admin role and seed CSRF before either form can submit.
      const session = await api.getSession(signal);
      signal.throwIfAborted();
      if (!session.is_admin) {
        setAccess({ kind: "denied" });
        return;
      }
      setAccess({ kind: "admin" });
      void api.getAuthConfig(signal).then(config => {
        if (!signal.aborted) setName(config.cluster_name);
      }).catch(() => { /* Cluster identity is an independent read. */ });
      void api.getClusterOverview(signal).then(overview => {
        if (!signal.aborted) setNodes(overview.nodes);
      }).catch(() => { /* Node settings remain unavailable when the overview fails. */ });
    } catch (error) {
      if (!controller.signal.aborted) setAccess({ kind: "failed", failure: readFailure(error) });
    }
  }, []);

  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, [load]);

  return { access, name, nodes, cluster, metrics, retry: load };
}
