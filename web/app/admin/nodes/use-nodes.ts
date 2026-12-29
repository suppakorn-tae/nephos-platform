// Owns A3 reads, cursor navigation and conditional node updates.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { Node, NodeList, NodeUpdate } from "../../../data/contract";
import type { NodeCommand } from "./node-actions";
import type { CertificateState } from "./node-certificate";
import { useNodeEnrollment } from "./use-node-enrollment";
import { useNodeRemoval } from "./use-node-removal";

const api = createClient();
type Navigation = { number: number; size: number; sort: string };
const initial = { number: 1, size: 25, sort: "name asc" };
export type Draft = { preferred_control: boolean | undefined; leader_rank: string; cpu_overcommit: string };
export type Field = keyof Draft;
export type SettingsGroup = "control" | "cpu";
export type SettingsNotice = { kind: "saved" | "review" | "error" | "denied"; message: string };
function hasCertificate(node: Node) {
  const certificate = node.certificate;
  return !!(certificate?.serial || certificate?.not_after || certificate?.renews_at);
}
export function permittedCommands(node?: Node): NodeCommand[] {
  // getNode, updateNode and listStoragePools all require administrator access.
  // The selected node comes from getNode. Settings also needs its current version.
  if (!node) return [];
  const commands: NodeCommand[] = [];
  if (node.etag) commands.push("settings");
  commands.push("storage");
  if (hasCertificate(node)) commands.push("certificate");
  return commands;
}
export function draftOf(node: Node): Draft {
  return { preferred_control: node.preferred_control, leader_rank: node.leader_rank?.toString() ?? "",
    cpu_overcommit: node.cpu_overcommit == null ? "" : String(node.cpu_overcommit) };
}
export function makePatch(node: Node, draft: Draft, group: SettingsGroup): NodeUpdate {
  const patch: NodeUpdate = {};
  if (group === "control") {
    if (draft.preferred_control !== undefined && draft.preferred_control !== node.preferred_control) patch.preferred_control = draft.preferred_control;
    if (draft.leader_rank !== "" && Number(draft.leader_rank) !== node.leader_rank) patch.leader_rank = Number(draft.leader_rank);
  } else if ((draft.cpu_overcommit === "" ? null : Number(draft.cpu_overcommit)) !== (node.cpu_overcommit ?? null)) {
    patch.cpu_overcommit = draft.cpu_overcommit === "" ? null : Number(draft.cpu_overcommit);
  }
  return patch;
}
export function useNodes() {
  const [page, setPage] = useState<NodeList>();
  const [navigation, setNavigation] = useState<Navigation>(initial);
  const current = useRef(initial);
  const tokens = useRef<string[]>([]);
  const request = useRef<AbortController | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const certificateRequest = useRef<AbortController | null>(null);
  const [certificate, setCertificate] = useState<CertificateState>();
  const closeCertificate = useCallback(() => {
    certificateRequest.current?.abort();
    certificateRequest.current = null;
    setCertificate(undefined);
  }, []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [adminAccount, setAdminAccount] = useState<string>();
  const [selected, setSelected] = useState<Node>();
  // Keep raw edits over the latest saved values, including input that cannot be sent in a PATCH.
  const [edits, setEdits] = useState<Partial<Draft>>({});
  const savedDraft = selected && draftOf(selected);
  const draft = savedDraft && { ...savedDraft, ...edits };
  const [pending, setPending] = useState(false);
  const [saving, setSaving] = useState<SettingsGroup>();
  const [settingsNotice, setSettingsNotice] = useState<SettingsNotice>();
  const editable = !!selected?.etag && settingsNotice?.kind !== "denied";
  const busy = useRef(false);
  const [notice, setNotice] = useState("");
  const [fields, setFields] = useState<Partial<Record<Field, string[]>>>({});
  // The list is available only after the administrator session and node read succeed.
  const enrollment = useNodeEnrollment(api, page !== undefined);
  const load = useCallback(async (nav: Navigation) => {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setLoading(true); setError(""); setPage(undefined);
    try {
      const session = await api.getSession(controller.signal);
      if (controller.signal.aborted) return;
      if (!session.is_admin) throw new ApiError(403);
      setAdminAccount(session.account.id);
      const result = await api.listNodes({ page_size: nav.size, page_token: tokens.current[nav.number - 2], order_by: nav.sort }, controller.signal);
      if (controller.signal.aborted) return;
      current.current = nav; setNavigation(nav); setPage(result);
    } catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setAdminAccount(undefined);
        detailRequest.current?.abort();
        closeCertificate();
        setSelected(undefined); setEdits({}); setNotice(""); setPending(false);
        setError("Only administrators can view nodes.");
      } else setError(e instanceof Error ? e.message : "Could not load nodes.");
    }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [closeCertificate]);
  const onRemoved = useCallback((nodeId: string) => {
    setSelected(node => node?.id === nodeId ? undefined : node);
    void load(current.current);
  }, [load]);
  const removal = useNodeRemoval(api, adminAccount, onRemoved);
  useEffect(() => {
    void load(initial);
    return () => { request.current?.abort(); detailRequest.current?.abort(); certificateRequest.current?.abort(); };
  }, [load]);
  const open = async (node: Node) => {
    if (busy.current) return;
    closeCertificate();
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setSelected(undefined); setEdits({}); setNotice(""); setSettingsNotice(undefined); setFields({}); setPending(true);
    try {
      const fresh = await api.getNode({ node: node.id }, controller.signal);
      if (controller.signal.aborted) return;
      if (fresh.id !== node.id) throw new Error("The node is unavailable.");
      setSelected(fresh);
    } catch {
      if (!controller.signal.aborted) setNotice("Could not load node details. Retry opening the node.");
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  };
  const openCertificate = async () => {
    if (!selected || !hasCertificate(selected) || certificateRequest.current) return;
    const controller = new AbortController();
    certificateRequest.current = controller;
    setCertificate({ kind: "loading", name: selected.name });
    try {
      // The admin-only read rechecks access for the currently selected node.
      const fresh = await api.getNode({ node: selected.id }, controller.signal);
      if (controller.signal.aborted) return;
      if (fresh.id !== selected.id) throw new Error("Unexpected node response.");
      setCertificate(hasCertificate(fresh) ? { kind: "ready", node: fresh, checkedAt: Date.now() }
        : { kind: "unavailable", name: fresh.name });
    } catch (e) {
      if (controller.signal.aborted) return;
      const denied = e instanceof ApiError && (e.status === 401 || e.status === 403);
      if (denied) {
        setSelected(undefined);
        setEdits({});
      }
      setCertificate({ kind: denied ? "denied" : "error", requestId: e instanceof ApiError ? e.requestId : undefined });
    } finally {
      if (certificateRequest.current === controller) certificateRequest.current = null;
    }
  };
  const edit = <K extends Field>(field: K, value: Draft[K]) => {
    if (!savedDraft || busy.current) return;
    setEdits(old => {
      const next = { ...old };
      if (value === savedDraft[field]) delete next[field];
      else next[field] = value;
      return next;
    });
    setFields(old => ({ ...old, [field]: undefined }));
  };
  const save = async (group: SettingsGroup) => {
    if (!selected?.etag || !draft || !editable || busy.current) return;
    const errors: Partial<Record<Field, string[]>> = {};
    if (group === "control" && draft.leader_rank !== "" && (!/^\d+$/.test(draft.leader_rank) || !Number.isSafeInteger(Number(draft.leader_rank)))) errors.leader_rank = ["Enter a non-negative integer."];
    if (group === "cpu" && draft.cpu_overcommit !== "" && (!Number.isFinite(Number(draft.cpu_overcommit)) || Number(draft.cpu_overcommit) < 1)) errors.cpu_overcommit = ["Enter a number of at least 1, or leave blank to inherit."];
    if (Object.keys(errors).length) {
      setFields(errors);
      setSettingsNotice({ kind: "error", message: "Review the highlighted fields." });
      return;
    }
    const patch = makePatch(selected, draft, group);
    if (!Object.keys(patch).length) return;
    const detailSignal = detailRequest.current?.signal;
    busy.current = true; setSaving(group); setSettingsNotice(undefined); setFields({});
    try {
      const saved = await api.updateNode({ node: selected.id, etag: selected.etag, ...patch });
      if (detailSignal?.aborted) return;
      if (saved.id !== selected.id) throw new Error("Unexpected node response.");
      // A fresh tag is required for every subsequent save.
      const fresh = saved.etag ? saved : await api.getNode({ node: selected.id }, detailSignal);
      if (detailSignal?.aborted) return;
      setSelected(fresh); setPage(old => old && ({ ...old, items: old.items.map(n => n.id === fresh.id ? fresh : n) }));
      setEdits(old => {
        const remaining = { ...old };
        for (const field of Object.keys(patch) as Field[]) delete remaining[field];
        return remaining;
      });
      setSettingsNotice({ kind: "saved", message: "Changes saved." });
    } catch (e) {
      if (detailSignal?.aborted) return;
      if (e instanceof ApiError && e.status === 412) {
        try {
          const fresh = await api.getNode({ node: selected.id }, detailSignal);
          if (detailSignal?.aborted) return;
          if (fresh.id !== selected.id || !fresh.etag) throw new Error();
          setSelected(fresh); setPage(old => old && ({ ...old, items: old.items.map(n => n.id === fresh.id ? fresh : n) }));
          setSettingsNotice({ kind: "review", message: "This node changed. Review the latest values and your draft before saving again." });
        } catch {
          if (detailSignal?.aborted) return;
          setSelected(old => old && ({ ...old, etag: undefined }));
          setSettingsNotice({ kind: "error", message: "Could not refresh the node. Close and reopen it before saving." });
        }
      } else if (e instanceof ApiError && e.status === 422) {
        const mapped: Partial<Record<Field, string[]>> = {}; const other: string[] = [];
        for (const v of e.violations) {
          const key = v.field?.split("/").pop() as Field;
          if (["preferred_control", "leader_rank", "cpu_overcommit"].includes(key)) mapped[key] = [...(mapped[key] ?? []), v.message];
          else other.push(v.message);
        }
        setFields(mapped);
        setSettingsNotice({ kind: "error", message: other.join(" ") || (Object.keys(mapped).length
          ? "Review the highlighted fields." : "The server rejected these values.") });
      } else if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setSettingsNotice({ kind: "denied", message: "You do not have permission to edit this node." });
      } else {
        setSettingsNotice({ kind: "error", message: e instanceof ApiError && e.status === 409
          ? "The node could not be updated because of a conflict. Review your draft."
          : "Could not save changes. Your draft is preserved." });
      }
    } finally { busy.current = false; setSaving(undefined); }
  };
  const canRemove = !!(adminAccount && selected?.etag && removal.blockingNode !== selected.id);
  const remove = async (confirmation: string) => {
    if (!canRemove || !adminAccount || !selected?.etag || selected.name !== confirmation || busy.current) return;
    const signal = detailRequest.current?.signal;
    busy.current = true;
    try {
      const operation = await api.removeNode({ node: selected.id, etag: selected.etag }, signal);
      if (!signal?.aborted) removal.accepted(adminAccount, selected, operation);
    } catch (e) {
      if (signal?.aborted) return;
      if (e instanceof ApiError && e.status === 412) {
        try {
          const fresh = await api.getNode({ node: selected.id }, signal);
          if (signal?.aborted) return;
          if (fresh.id !== selected.id || !fresh.etag) throw new Error();
          setSelected(fresh);
          setPage(old => old && ({ ...old, items: old.items.map(n => n.id === fresh.id ? fresh : n) }));
          return "This node changed. Review its current name and confirm again.";
        } catch {
          if (signal?.aborted) return;
          setSelected(old => old && ({ ...old, etag: undefined }));
          return "Could not refresh the node. Close and reopen its details before trying again.";
        }
      }
      return e instanceof ApiError && (e.status === 401 || e.status === 403)
        ? "You do not have permission to remove this node."
        : e instanceof ApiError && e.status === 409 ? e.detail || "The cluster blocked removal."
        : "Could not confirm removal. Review the node’s current state before retrying.";
    } finally { busy.current = false; }
  };
  const change = (patch: Partial<Navigation>) => { tokens.current = []; void load({ ...current.current, ...patch, number: 1 }); };
  return { page, navigation, loading, error, selected, draft, pending: pending || !!saving, notice, fields, open, edit, save, enrollment,
    saving, settingsNotice, editable, certificate, openCertificate, closeCertificate, removal, canRemove, remove,
    changed: {
      control: !!(selected && draft && Object.keys(makePatch(selected, draft, "control")).length),
      cpu: !!(selected && draft && Object.keys(makePatch(selected, draft, "cpu")).length),
    },
    permitted: permittedCommands(selected).filter(command => command !== "settings" || editable),
    close: () => { closeCertificate(); setSelected(undefined); setEdits({}); setNotice(""); },
    refresh: () => void load(current.current), change,
    previous: () => { if (current.current.number > 1) { tokens.current.pop(); void load({ ...current.current, number: current.current.number - 1 }); } },
    next: () => { if (page?.next_page_token) { tokens.current.push(page.next_page_token); void load({ ...current.current, number: current.current.number + 1 }); } },
  };
}
