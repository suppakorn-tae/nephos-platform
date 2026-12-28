// Owns A3 reads, cursor navigation and conditional node updates.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { Node, NodeList, NodeUpdate } from "../../../data/contract";
import type { NodeCommand } from "./node-actions";
import { useNodeEnrollment } from "./use-node-enrollment";

const api = createClient();
type Navigation = { number: number; size: number; sort: string };
const initial = { number: 1, size: 25, sort: "name asc" };
export type Draft = { preferred_control: boolean; leader_rank: string; cpu_overcommit: string };
export type Field = keyof Draft;
export function permittedCommands(node?: Node): NodeCommand[] {
  // getNode, updateNode and listStoragePools all require administrator access.
  // The selected node comes from getNode. Settings also needs its current version.
  if (!node) return [];
  const commands: NodeCommand[] = [];
  if (node.etag) commands.push("settings");
  commands.push("storage");
  const certificate = node.certificate;
  if (certificate?.serial || certificate?.not_after || certificate?.renews_at) commands.push("certificate");
  return commands;
}
export function draftOf(node: Node): Draft {
  return { preferred_control: node.preferred_control ?? false, leader_rank: node.leader_rank?.toString() ?? "",
    cpu_overcommit: node.cpu_overcommit == null ? "" : String(node.cpu_overcommit) };
}
export function makePatch(node: Node, draft: Draft, group: "control" | "cpu"): NodeUpdate {
  const patch: NodeUpdate = {};
  if (group === "control") {
    if (draft.preferred_control !== (node.preferred_control ?? false)) patch.preferred_control = draft.preferred_control;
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Node>();
  const [draft, setDraft] = useState<Draft>();
  const [pending, setPending] = useState(false);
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
      const result = await api.listNodes({ page_size: nav.size, page_token: tokens.current[nav.number - 2], order_by: nav.sort }, controller.signal);
      if (controller.signal.aborted) return;
      current.current = nav; setNavigation(nav); setPage(result);
    } catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        detailRequest.current?.abort();
        setSelected(undefined); setDraft(undefined); setNotice(""); setPending(false);
        setError("Only administrators can view nodes.");
      } else setError(e instanceof Error ? e.message : "Could not load nodes.");
    }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    void load(initial);
    return () => { request.current?.abort(); detailRequest.current?.abort(); };
  }, [load]);
  const open = async (node: Node) => {
    if (busy.current) return;
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setSelected(undefined); setDraft(undefined); setNotice(""); setFields({}); setPending(true);
    try {
      const fresh = await api.getNode({ node: node.id }, controller.signal);
      if (controller.signal.aborted) return;
      if (fresh.id !== node.id) throw new Error("The node is unavailable.");
      setSelected(fresh); setDraft(draftOf(fresh));
    } catch {
      if (!controller.signal.aborted) setNotice("Could not load node details. Retry opening the node.");
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  };
  const edit = (field: Field, value: string | boolean) => {
    setDraft(old => old ? { ...old, [field]: value } : old);
    setFields(old => ({ ...old, [field]: undefined }));
  };
  const save = async (group: "control" | "cpu") => {
    if (!selected || !draft || !selected.etag || busy.current) return;
    const errors: Partial<Record<Field, string[]>> = {};
    if (group === "control" && draft.leader_rank !== "" && (!/^\d+$/.test(draft.leader_rank) || !Number.isSafeInteger(Number(draft.leader_rank)))) errors.leader_rank = ["Enter a non-negative integer."];
    if (group === "cpu" && draft.cpu_overcommit !== "" && (!Number.isFinite(Number(draft.cpu_overcommit)) || Number(draft.cpu_overcommit) < 1)) errors.cpu_overcommit = ["Enter a number of at least 1, or leave blank to inherit."];
    if (Object.keys(errors).length) { setFields(errors); document.getElementById(`node-${Object.keys(errors)[0]}`)?.focus(); return; }
    const patch = makePatch(selected, draft, group);
    if (!Object.keys(patch).length) return;
    const detailSignal = detailRequest.current?.signal;
    busy.current = true; setPending(true); setNotice(""); setFields({});
    try {
      const saved = await api.updateNode({ node: selected.id, etag: selected.etag, ...patch });
      if (detailSignal?.aborted) return;
      if (saved.id !== selected.id) throw new Error("Unexpected node response.");
      // A fresh tag is required for every subsequent save.
      const fresh = saved.etag ? saved : await api.getNode({ node: selected.id }, detailSignal);
      if (detailSignal?.aborted) return;
      setSelected(fresh); setPage(old => old && ({ ...old, items: old.items.map(n => n.id === fresh.id ? fresh : n) }));
      setNotice("Changes saved.");
    } catch (e) {
      if (detailSignal?.aborted) return;
      if (e instanceof ApiError && e.status === 412) {
        try {
          const fresh = await api.getNode({ node: selected.id }, detailSignal);
          if (detailSignal?.aborted) return;
          if (fresh.id !== selected.id || !fresh.etag) throw new Error();
          setSelected(fresh); setPage(old => old && ({ ...old, items: old.items.map(n => n.id === fresh.id ? fresh : n) }));
          setNotice("This node changed. Review the latest values and your draft before saving again.");
        } catch {
          if (detailSignal?.aborted) return;
          setSelected(old => old && ({ ...old, etag: undefined }));
          setNotice("Could not refresh the node. Close and reopen it before saving.");
        }
      } else if (e instanceof ApiError && e.status === 422) {
        const mapped: Partial<Record<Field, string[]>> = {}; const other: string[] = [];
        for (const v of e.violations) {
          const key = v.field?.split("/").pop() as Field;
          if (["preferred_control", "leader_rank", "cpu_overcommit"].includes(key)) mapped[key] = [...(mapped[key] ?? []), v.message];
          else other.push(v.message);
        }
        setFields(mapped); setNotice(other.join(" ") || (Object.keys(mapped).length ? "Review the highlighted fields." : "The server rejected these values."));
        const first = (["preferred_control", "leader_rank", "cpu_overcommit"] as Field[]).find(key => mapped[key]);
        if (first) requestAnimationFrame(() => document.getElementById(`node-${first}`)?.focus());
      } else setNotice(e instanceof ApiError && e.status === 403 ? "You do not have permission to edit this node." : e instanceof ApiError && e.status === 409 ? "The node could not be updated because of a conflict. Review your draft." : "Could not save changes. Your draft is preserved.");
    } finally { busy.current = false; setPending(false); }
  };
  const change = (patch: Partial<Navigation>) => { tokens.current = []; void load({ ...current.current, ...patch, number: 1 }); };
  return { page, navigation, loading, error, selected, draft, pending, notice, fields, open, edit, save, enrollment,
    permitted: permittedCommands(selected),
    close: () => { setSelected(undefined); setDraft(undefined); setNotice(""); },
    refresh: () => void load(current.current), change,
    previous: () => { if (current.current.number > 1) { tokens.current.pop(); void load({ ...current.current, number: current.current.number - 1 }); } },
    next: () => { if (page?.next_page_token) { tokens.current.push(page.next_page_token); void load({ ...current.current, number: current.current.number + 1 }); } },
  };
}
