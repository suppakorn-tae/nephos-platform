// Owns the A15 catalog, cursor navigation and conditional writes.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { Size, SizeList } from "../../../data/contract";
import type { SizeAction } from "./size-actions";

const api = createClient();
type Navigation = { number: number; size: number };
const initial = { number: 1, size: 25 };
export type Field = "series" | "name" | "millivcpu" | "ram_mib";
export type Draft = Record<Field, string>;
type Surface = "create-series" | "create-size" | SizeAction;
const emptyDraft = { series: "", name: "", millivcpu: "", ram_mib: "", vcpu: "" };

export function parseVcpu(value: string): string {
  const parts = /^(\d*)(?:\.(\d{1,3}))?$/.exec(value);
  if (!parts || !value) return "";
  const [, whole, fraction = ""] = parts;
  return String(Number(whole) * 1000 + Number(fraction.padEnd(3, "0")));
}
export const draftOf = (size: Size): Draft => ({ series: size.series, name: size.name, millivcpu: String(size.millivcpu), ram_mib: String(size.ram_mib) });
const displayVcpu = (size: Size) => String(size.millivcpu / 1000);
export function makePatch(size: Size, draft: Draft) {
  return { ...(Number(draft.millivcpu) !== size.millivcpu ? { millivcpu: Number(draft.millivcpu) } : {}),
    ...(Number(draft.ram_mib) !== size.ram_mib ? { ram_mib: Number(draft.ram_mib) } : {}) };
}
export function validate(draft: Draft, create: boolean) {
  const errors: Partial<Record<Field, string[]>> = {};
  if (create) for (const field of ["series", "name"] as const) if (!/^[a-z][a-z0-9]*$/.test(draft[field])) errors[field] = ["Start with a lowercase letter and use lowercase letters and digits only."];
  for (const field of ["millivcpu", "ram_mib"] as const) if (!/^\d+$/.test(draft[field]) || Number(draft[field]) < 1 || (!Number.isSafeInteger(Number(draft[field])) || (field === "millivcpu" && Number(draft[field]) > 4294967295))) errors[field] = [field === "millivcpu" ? "Enter a whole number between 1 and 4294967295." : "Enter a positive whole number."];
  return errors;
}

export function makeCreateAttempt(values: Draft, keys: Map<string, string>) {
  const payload = { series: values.series, name: values.name, millivcpu: Number(values.millivcpu), ram_mib: Number(values.ram_mib) };
  const body = JSON.stringify(payload);
  const key = keys.get(body) ?? crypto.randomUUID();
  keys.set(body, key);
  return { body, key, payload };
}

export function useSizes() {
  const [page, setPage] = useState<SizeList>(); const [admin, setAdmin] = useState(false);
  const [nav, setNav] = useState<Navigation>(initial); const current = useRef(initial); const tokens = useRef<string[]>([]);
  const request = useRef<AbortController | null>(null); const busy = useRef(false);
  const createKeys = useRef(new Map<string, string>());
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [surface, setSurface] = useState<Surface>(); const [selected, setSelected] = useState<Size>();
  const [draft, setDraft] = useState(emptyDraft);
  const [pending, setPending] = useState(false); const [notice, setNotice] = useState("");
  const [reviewingEdit, setReviewingEdit] = useState(false);
  const [previousRemoval, setPreviousRemoval] = useState<Size>();
  const [fields, setFields] = useState<Partial<Record<Field, string[]>>>({});
  const canEditSize = admin && !loading && !error && !!selected?.etag;
  const removeBlockedReason = selected && surface === "delete" ? removalBlock(selected) : undefined;

  function removalBlock(size: Size) {
    if (!admin) return "Only administrators can delete sizes.";
    if (loading) return "Checking the catalog and permissions…";
    if (error || !size.etag) return "Could not verify this size and its version. Close and refresh the catalog before trying again.";
    const currentSize = page?.items.find(item => item.id === size.id);
    if (currentSize?.etag !== size.etag || currentSize?.workload_count !== size.workload_count) {
      return "This size changed. Close and reopen it to review the latest values.";
    }
    if (size.workload_count == null) return "Size usage is unavailable. Close and refresh the catalog before trying again.";
    if (size.workload_count > 0) return `Cannot delete ${size.full_name}: ${size.workload_count} workloads use this size.`;
  }
  const load = useCallback(async (navigation: Navigation, pageTokens = tokens.current) => {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setLoading(true); setError("");
    try {
      const [session, result] = await Promise.all([api.getSession(controller.signal), api.listSizes({ page_size: navigation.size, page_token: pageTokens[navigation.number - 2], order_by: "name asc" }, controller.signal)]);
      if (controller.signal.aborted) return;
      tokens.current = pageTokens;
      setAdmin(session.is_admin); setPage(result); setNav(navigation); current.current = navigation;
      return result;
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not load sizes."); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => { void load(initial); return () => request.current?.abort(); }, [load]);
  const open = (kind: Surface, size?: Size) => {
    if (!admin || busy.current || ((kind === "edit" || kind === "delete") && !size?.etag)) return;
    setSurface(kind); setSelected(size); setDraft(size ? { ...draftOf(size), vcpu: displayVcpu(size) } : emptyDraft);
    setNotice(""); setFields({}); setReviewingEdit(false); setPreviousRemoval(undefined); createKeys.current.clear();
  };
  const close = () => {
    setSurface(undefined); setSelected(undefined); setNotice(""); createKeys.current.clear();
  };
  const edit = (field: Field | "vcpu", value: string) => {
    setDraft(d => ({ ...d, [field]: value }));
    setFields(f => ({ ...f, [field === "vcpu" ? "millivcpu" : field]: undefined }));
  };
  const submit = async () => {
    const creating = surface === "create-series" || surface === "create-size";
    if (!admin || busy.current || !surface || (!creating && (!selected || !selected.etag))) return;
    if (surface === "edit" && !canEditSize) return;
    if (surface === "delete" && removeBlockedReason) return;
    const decimalCpu = surface === "create-size" || surface === "edit";
    const values = decimalCpu ? { ...draft, millivcpu: parseVcpu(draft.vcpu) } : draft;
    if (surface !== "delete") {
      const errors = validate(values, creating);
      if (decimalCpu && errors.millivcpu) {
        errors.millivcpu = ["Enter 0.001 to 4294967.295 vCPUs with up to 3 decimal places."];
      }
      const firstError = Object.keys(errors)[0];
      if (firstError) {
        setFields(errors);
        if (!decimalCpu) document.getElementById(`size-${firstError}`)?.focus();
        return;
      }
      if (surface === "edit" && selected && !Object.keys(makePatch(selected, values)).length) { setNotice("No changes to save."); return; }
    }
    busy.current = true; setPending(true); setNotice(""); setFields({}); setReviewingEdit(false);
    let attempt: ReturnType<typeof makeCreateAttempt> | undefined;
    try {
      if (creating) {
        attempt = makeCreateAttempt(values, createKeys.current);
        await api.createSize({ ...attempt.payload, idempotency_key: attempt.key });
      } else if (surface === "edit" && selected) await api.updateSize({ size: selected.id, etag: selected.etag, ...makePatch(selected, values) });
      else if (selected) await api.deleteSize({ size: selected.id, etag: selected.etag });
      await load(current.current);
      close();
    } catch (e) {
      if (surface !== "create-series" && e instanceof ApiError && e.status === 403) {
        // A read started before the rejection cannot confirm permission after it.
        request.current?.abort();
        setLoading(false); setError(""); setAdmin(false);
      } else if (e instanceof ApiError && e.status === 412 && selected) {
        const result = await load(current.current); const fresh = result?.items.find(item => item.id === selected.id);
        setSelected(fresh ?? { ...selected, etag: undefined });
        if (surface === "edit") {
          setReviewingEdit(!!fresh?.etag);
          if (fresh?.etag) {
            const patch = makePatch(selected, values);
            // Carry forward only the proposed changes. Untouched fields follow the fresh version.
            setDraft({
              ...draftOf(fresh),
              vcpu: patch.millivcpu === undefined ? displayVcpu(fresh) : draft.vcpu,
              ram_mib: patch.ram_mib === undefined ? String(fresh.ram_mib) : draft.ram_mib,
            });
          }
        }
        if (surface === "delete") {
          setPreviousRemoval(fresh?.etag ? selected : undefined);
        } else {
          setNotice(fresh?.etag ? "This size changed. Review the latest values and your draft before trying again."
            : "Could not refresh this size and its version. Close the editor and refresh the catalog before trying again.");
        }
      } else if (surface === "delete" && selected) {
        setNotice(e instanceof ApiError && e.status === 409
          ? `Cannot delete ${selected.full_name}: the server reported a conflict and the size may be in use.`
          : "Could not delete this size. Close and refresh the catalog to check its current state.");
        setSelected({ ...selected, etag: undefined });
      } else if (attempt && e instanceof ApiError && e.status === 422 && e.code === "IDEMPOTENCY_KEY_REUSED") {
        createKeys.current.delete(attempt.body);
        setNotice("This request key was already used for different values. Review your draft and submit again.");
      } else if (e instanceof ApiError && e.status === 422) {
        const mapped: Partial<Record<Field, string[]>> = {}; const other: string[] = [];
        for (const violation of e.violations) { const field = violation.field?.split("/").pop() as Field;
          if (["series", "name", "millivcpu", "ram_mib"].includes(field)) mapped[field] = [...(mapped[field] ?? []), violation.message]; else other.push(violation.message); }
        setFields(mapped); setNotice(["The server rejected these values. Review the highlighted fields.", ...other].join(" "));
        const first = (["series", "name", "millivcpu", "ram_mib"] as Field[]).find(field => mapped[field]);
        if (first && !decimalCpu) requestAnimationFrame(() => document.getElementById(`size-${first}`)?.focus());
      } else if (e instanceof ApiError && e.status === 409) setNotice("This size conflicts with an existing resource. Review your draft.");
      else setNotice(e instanceof ApiError && e.status === 403 ? "Only administrators can change sizes." : "The request could not be completed. Your draft is preserved.");
    } finally { busy.current = false; setPending(false); }
  };
  return { page, admin, nav, loading, error, surface, selected, draft, pending, notice, fields, canEditSize, reviewingEdit,
    removeBlockedReason, previousRemoval, open, edit, submit,
    close, refresh: () => void load(current.current),
    resize: (size: number) => void load({ size, number: 1 }, []),
    previous: () => {
      if (current.current.number > 1) {
        void load({ ...current.current, number: current.current.number - 1 }, tokens.current.slice(0, -1));
      }
    },
    next: () => {
      if (page?.next_page_token) {
        void load({ ...current.current, number: current.current.number + 1 }, [...tokens.current, page.next_page_token]);
      }
    } };
}
