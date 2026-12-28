import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { Device, DeviceList, DeviceUpdate, Project } from "../../../data/contract";

const api = createClient();
type Nav = { number: number; size: number; node: string };
type Draft = { assignable: boolean; project_id: string };
type Field = keyof Draft;
const initial: Nav = { number: 1, size: 25, node: "" };
export function draftFor(device: Device): Draft { return { assignable: device.state !== "found", project_id: device.project?.id ?? "" }; }
export function changes(device: Device, draft: Draft): DeviceUpdate {
  const old = draftFor(device); const patch: DeviceUpdate = {};
  if (old.assignable !== draft.assignable) patch.assignable = draft.assignable;
  if (old.project_id !== draft.project_id) patch.project_id = draft.project_id || null;
  return patch;
}
export function attachedRefusal(device: Device, draft: Draft) {
  return (device.state === "attached" || !!device.attached_to) && (!!device.project && draft.project_id !== device.project.id || !draft.assignable);
}
export function useDevices() {
  const [page, setPage] = useState<DeviceList>(); const [admin, setAdmin] = useState(false); const [refused, setRefused] = useState(false);
  const [nav, setNav] = useState(initial); const current = useRef(initial); const tokens = useRef<string[]>([]);
  const [nodes, setNodes] = useState<Device["node"][]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null); const busy = useRef(false); const generation = useRef(0);
  const [selected, setSelected] = useState<Device>(); const [draft, setDraft] = useState<Draft>({ assignable: false, project_id: "" });
  const [projects, setProjects] = useState<Project[]>([]); const [projectsReady, setProjectsReady] = useState(false); const [pending, setPending] = useState(false); const [notice, setNotice] = useState("");
  const [fields, setFields] = useState<Partial<Record<Field, string[]>>>({});
  const refuse = useCallback((message: string) => {
    generation.current++; setRefused(true); setAdmin(false); setPage(undefined); setSelected(undefined); setProjects([]); setProjectsReady(false); setFields({}); setNotice(""); setError(message);
  }, []);
  const load = useCallback(async (navigation: Nav) => {
    request.current?.abort(); const controller = new AbortController(); request.current = controller; setLoading(true); setError("");
    try {
      const session = await api.getSession(controller.signal);
      if (!session.is_admin) { if (!controller.signal.aborted) { refuse("Only administrators can view devices."); } return; }
      const result = await api.listDevices({ page_size: navigation.size, page_token: tokens.current[navigation.number - 2], order_by: "description asc", node: navigation.node || undefined }, controller.signal);
      if (controller.signal.aborted) return;
      setRefused(false); setAdmin(true); setPage(result); setNav(navigation); current.current = navigation;
      setNodes(previous => Array.from(new Map([...previous, ...result.items.map(item => item.node)].map(node => [node.id, node])).values()));
      return result;
    } catch (e) { if (!controller.signal.aborted) { if (e instanceof ApiError && e.status === 403) refuse(`Only administrators can view devices. ${e.detail || e.code || e.violations.map(v => v.message).join(" ") || "Access denied."}`); else { setPage(undefined); setError(e instanceof Error ? e.message : "Could not load devices."); } } }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [refuse]);
  useEffect(() => { void load(initial); return () => { request.current?.abort(); generation.current++; }; }, [load]);
  const open = async (device: Device) => {
    if (!admin || busy.current) return; const version = ++generation.current;
    setSelected(device); setDraft(draftFor(device)); setNotice(device.etag ? "" : "This device has no version. Refresh before saving."); setFields({}); setProjects([]); setProjectsReady(false); setPending(true);
    try { const all: Project[] = []; let token: string | undefined; const seen = new Set<string>();
      do { const result = await api.listProjects({ page_size: 100, page_token: token, order_by: "name asc" }); all.push(...result.items); token = result.next_page_token || undefined; if (token && seen.has(token)) throw new Error("Repeated project cursor"); if (token) seen.add(token); } while (token);
      if (generation.current === version) { setProjects(all); setProjectsReady(true); }
    } catch { if (generation.current === version) setNotice("Could not load projects. Close and try again."); }
    finally { if (generation.current === version) setPending(false); }
  };
  const edit = (field: Field, value: boolean | string) => { setDraft(d => ({ ...d, [field]: value })); setFields(f => ({ ...f, [field]: undefined })); };
  const submit = async () => {
    if (!selected || !selected.etag || !admin || !projectsReady || busy.current || pending) return;
    if (attachedRefusal(selected, draft)) { setNotice("RESOURCE_IN_USE: This device is attached to a workload and cannot be unassigned."); return; }
    const patch = changes(selected, draft); if (!Object.keys(patch).length) return;
    const version = generation.current; busy.current = true; setPending(true); setNotice(""); setFields({});
    try { await api.updateDevice({ device: selected.id, etag: selected.etag, ...patch }); if (generation.current !== version) return; setSelected(undefined); await load(current.current); }
    catch (e) {
      if (generation.current !== version) return;
      if (e instanceof ApiError && e.status === 412) {
        setSelected({ ...selected, etag: undefined }); const result = await load(current.current); const fresh = result?.items.find(item => item.id === selected.id);
        if (generation.current !== version) return;
        if (fresh) setSelected(fresh);
        setNotice(fresh?.etag ? "This device changed. Review the current assignment and your draft before saving again." : "The device changed, but its current version could not be loaded. Close and refresh before saving.");
      } else if (e instanceof ApiError && e.status === 422) {
        const mapped: Partial<Record<Field, string[]>> = {}; const other: string[] = [];
        for (const violation of e.violations) { const field = violation.field?.replace(/^\//, "") as Field; if (field === "assignable" || field === "project_id") (mapped[field] ??= []).push(violation.message); else other.push(violation.message); }
        setFields(mapped); setNotice(other.join(" ") || (Object.keys(mapped).length ? "Review the highlighted fields." : "The server rejected this assignment."));
        const first = (["assignable", "project_id"] as const).find(field => mapped[field]?.length); if (first) document.getElementById(`device-${first}`)?.focus();
      } else if (e instanceof ApiError && e.status === 403) {
        request.current?.abort(); setLoading(false);
        refuse(`Only administrators can change devices. ${e.detail || e.code || e.violations.map(v => v.message).join(" ") || "Access denied."}`);
      } else if (e instanceof ApiError && e.status === 409) setNotice(e.detail || e.code || e.violations.map(v => v.message).join(" ") || "The server refused this assignment (HTTP 409). Refresh and review the device.");
      else setNotice(e instanceof Error ? e.message : "Could not save. Your draft is preserved.");
    } finally { busy.current = false; setPending(false); }
  };
  return { page, admin, refused, nav, nodes, loading, error, selected, draft, projects, projectsReady, pending, notice, fields, open, edit, submit,
    close: () => { generation.current++; setSelected(undefined); setPending(false); }, refresh: () => void load(current.current),
    filterNode: (node: string) => { tokens.current = []; void load({ ...current.current, number: 1, node }); },
    resize: (size: number) => { tokens.current = []; void load({ ...current.current, size, number: 1 }); },
    previous: () => { if (current.current.number > 1) { tokens.current.pop(); void load({ ...current.current, number: current.current.number - 1 }); } },
    next: () => { if (page?.next_page_token) { tokens.current.push(page.next_page_token); void load({ ...current.current, number: current.current.number + 1 }); } } };
}
