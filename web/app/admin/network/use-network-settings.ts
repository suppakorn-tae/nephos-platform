import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { AdminIpPool, IpPoolCreate, IpPoolUpdate, ReservedRange, ReservedRangeCreate } from "../../../data/contract";
import type { ServingNode } from "./add-ip-pool";

const api = createClient();
type Range = ReservedRange & { etag?: string };
type RangeAction = "review-range" | "remove-range";
type PoolAction = "edit-pool" | "default-pool" | "delete-pool";
export type Target = { kind: "add-range" } | { kind: "add-pool" } | { kind: RangeAction | PoolAction; id: string };
export type Detail =
  | { kind: "add-range" }
  | { kind: "add-pool"; nodes: ServingNode[] }
  | { kind: RangeAction; range: Range }
  | { kind: PoolAction; pool: AdminIpPool };
export type Draft = ReservedRangeCreate | IpPoolUpdate | IpPoolCreate;
type Lists = { ranges: ReservedRange[]; pools: AdminIpPool[] };
type Editor = { target: Target; detail?: Detail; problem?: string; review?: boolean };

function explain(error: unknown) {
  if (error instanceof ApiError) {
    return [error.code, error.detail, ...error.violations.map(item => item.message),
      error.requestId && `Request ID ${error.requestId}`].filter(Boolean).join(" · ") || error.message;
  }
  return error instanceof Error ? error.message : "Network settings are unavailable.";
}

function reservedRangeProblem({ cidr, label }: ReservedRangeCreate) {
  if (!cidr) return "Enter a range.";
  if (!label) return "Enter a label.";

  const [address, prefix, extra] = cidr.split("/");
  const octets = address.split(".");
  const validAddress = octets.length === 4 && octets.every(octet => /^(0|[1-9]\d{0,2})$/.test(octet) && Number(octet) <= 255);
  if (!validAddress || extra !== undefined || !/^(0|[1-9]\d?)$/.test(prefix ?? "") || Number(prefix) > 32) {
    return "Enter an IPv4 range in CIDR format, such as 10.20.0.0/16.";
  }
}

async function allPages<T>(read: (pageToken?: string) => Promise<{ items: T[]; next_page_token?: string | null }>) {
  const items: T[] = [];
  const seen = new Set<string>();
  let token: string | undefined;
  do {
    const page = await read(token);
    items.push(...page.items);
    token = page.next_page_token || undefined;
    if (token && seen.has(token)) throw new Error("The network list returned a repeated page token.");
    if (token) seen.add(token);
  } while (token);
  return items;
}

async function readDetail(target: Target, signal: AbortSignal): Promise<Detail> {
  const { kind } = target;
  if (kind === "add-range") return { kind };
  if (kind === "add-pool") {
    const inventory = await allPages(page_token => api.listNodes({ page_size: 100, page_token, order_by: "name asc" }, signal));
    const nodes = await Promise.all(inventory.map(async ({ id, name }): Promise<ServingNode> => {
      try {
        const interfaces = await allPages(page_token => api.listNodeInterfaces({ node: id, page_size: 100, page_token }, signal));
        return { id, name, interfaces };
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) throw error;
        return { id, name, unavailable: error instanceof ApiError && error.status === 503 ? "Offline" : "Inventory unavailable" };
      }
    }));
    return { kind, nodes };
  }
  if (kind === "review-range" || kind === "remove-range") {
    return { kind, range: await api.getReservedRange({ range: target.id }, signal) };
  }
  return { kind, pool: await api.getIpPool({ ip_pool: target.id }, signal) };
}

export function writeBlock(detail: Detail) {
  if (detail.kind === "add-range" || detail.kind === "add-pool" || detail.kind === "review-range") return;
  if ("pool" in detail && detail.kind === "delete-pool") {
    if ((detail.pool.in_use ?? 0) > 0) return "Release all allocated addresses before deleting this pool.";
    if (detail.pool.is_default) return "Choose another default before deleting this pool.";
  }
  if ("pool" in detail && detail.kind === "default-pool" && detail.pool.is_default) return "This pool is already the default.";
  if (!("pool" in detail ? detail.pool.etag : detail.range.etag)) {
    return "The current version is unavailable. Refresh this resource before saving.";
  }
}

export function useNetworkSettings() {
  const [lists, setLists] = useState<Lists>();
  const [editor, setEditor] = useState<Editor>();
  const [rangeDraft, setRangeDraft] = useState<ReservedRangeCreate>({ cidr: "", label: "" });
  const [poolDraft, setPoolDraft] = useState<IpPoolCreate>({
    name: "", subnet_cidr: "", range_start: "", range_end: "", bindings: [], is_default: false,
  });
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const identity = useRef<string>(undefined);
  const inFlight = useRef<AbortController>(undefined);
  const createAttempt = useRef<{ payload: string; key: string }>(undefined);

  const run = useCallback(async (work: (signal: AbortSignal) => Promise<void>, failed: (message: string) => void) => {
    if (inFlight.current) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setBusy(true);
    try {
      await work(controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        identity.current = undefined;
        setLists(undefined);
        setEditor(undefined);
        setRangeDraft({ cidr: "", label: "" });
        setNotice("");
        setError(explain(error));
      } else {
        failed(explain(error));
      }
    } finally {
      if (inFlight.current === controller) {
        inFlight.current = undefined;
        setBusy(false);
      }
    }
  }, []);

  const authorize = useCallback(async (signal: AbortSignal) => {
    const session = await api.getSession(signal);
    signal.throwIfAborted();
    if (!session.is_admin) throw new ApiError(403, undefined, [], undefined, "Only administrators can manage network settings.");
    if (identity.current && identity.current !== session.account.id) {
      throw new ApiError(403, undefined, [], undefined, "The signed-in account changed. Refresh network settings.");
    }
    identity.current = session.account.id;
  }, []);

  const readLists = useCallback(async (signal: AbortSignal) => {
    const [ranges, pools] = await Promise.all([
      allPages(page_token => api.listReservedRanges({ page_size: 100, page_token, order_by: "cidr asc" }, signal)),
      allPages(page_token => api.listAdminIpPools({ page_size: 100, page_token, order_by: "name asc" }, signal)),
    ]);
    signal.throwIfAborted();
    setLists({ ranges, pools });
  }, []);

  const refresh = useCallback(() => void run(async signal => {
    setError("");
    setNotice("");
    await authorize(signal);
    await readLists(signal);
  }, message => {
    setLists(undefined);
    setError(message);
  }), [authorize, readLists, run]);

  useEffect(() => {
    refresh();
    return () => {
      inFlight.current?.abort();
      inFlight.current = undefined;
    };
  }, [refresh]);

  async function refreshDetail(target: Target, signal: AbortSignal, review: boolean, draft?: IpPoolCreate) {
    const detail = await readDetail(target, signal);
    signal.throwIfAborted();
    let problem;
    if (detail.kind === "add-pool" && draft) {
      const bindings = draft.bindings.filter(binding => detail.nodes.some(node =>
        node.id === binding.node_id && node.interfaces?.some(item => item.name === binding.interface)));
      if (bindings.length !== draft.bindings.length) {
        setPoolDraft({ ...draft, bindings });
        problem = "Some selected interfaces are unavailable. Choose serving interfaces from the refreshed inventory.";
      }
    }
    setEditor({ target, detail, review, problem });
    setLists(current => current && {
      ranges: "range" in detail ? current.ranges.map(row => row.id === detail.range.id ? detail.range : row) : current.ranges,
      pools: "pool" in detail ? current.pools.map(row => row.id === detail.pool.id ? detail.pool : row) : current.pools,
    });
  }

  function open(target: Target) {
    if (!lists || !identity.current || inFlight.current) return;
    createAttempt.current = undefined;
    if (target.kind === "add-range") setRangeDraft({ cidr: "", label: "" });
    if (target.kind === "add-pool") {
      setPoolDraft({ name: "", subnet_cidr: "", range_start: "", range_end: "", bindings: [], is_default: false });
    }
    setEditor({ target });
    void run(async signal => {
      await authorize(signal);
      await refreshDetail(target, signal, false);
    }, problem => setEditor({ target, problem }));
  }

  function retryDetail() {
    if (!editor) return;
    const { target, review } = editor;
    void run(async signal => {
      await authorize(signal);
      await refreshDetail(target, signal, !!review, poolDraft);
    }, problem => setEditor({ target, review, problem }));
  }

  function submit(draft: Draft) {
    const detail = editor?.detail;
    if (!editor || !detail || !identity.current || inFlight.current || writeBlock(detail) || detail.kind === "review-range") return;
    const { target } = editor;
    if (detail.kind === "add-range" && "cidr" in draft) {
      draft = { cidr: draft.cidr.trim(), label: draft.label.trim() };
      const problem = reservedRangeProblem(draft);
      if (problem) {
        setEditor({ ...editor, problem });
        return;
      }
    }
    void run(async signal => {
      setEditor({ target, detail, review: editor.review });
      await authorize(signal);
      try {
        if ((detail.kind === "add-range" && "cidr" in draft)
          || (detail.kind === "add-pool" && "subnet_cidr" in draft)) {
          const payload = JSON.stringify(draft);
          if (createAttempt.current?.payload !== payload) {
            createAttempt.current = { payload, key: crypto.randomUUID() };
          }
          const idempotency_key = createAttempt.current.key;
          if ("cidr" in draft) await api.createReservedRange({ ...draft, idempotency_key }, signal);
          else await api.createIpPool({ ...draft, idempotency_key }, signal);
        } else if ("range" in detail) {
          await api.deleteReservedRange({ range: detail.range.id, etag: detail.range.etag }, signal);
        } else if ("pool" in detail) {
          const input = { ip_pool: detail.pool.id, etag: detail.pool.etag };
          if (detail.kind === "delete-pool") await api.deleteIpPool(input, signal);
          else if (detail.kind === "default-pool") await api.updateIpPool({ ...input, is_default: true }, signal);
          else if (!("cidr" in draft) && !("subnet_cidr" in draft) && Object.keys(draft).length) await api.updateIpPool({ ...input, ...draft }, signal);
          else return;
        } else return;
      } catch (error) {
        if (error instanceof ApiError && error.status === 412 && detail.kind !== "add-range" && detail.kind !== "add-pool") {
          setEditor({ target, review: true });
          try {
            await refreshDetail(target, signal, true);
          } catch (failure) {
            if (failure instanceof ApiError && (failure.status === 401 || failure.status === 403)) throw failure;
            if (!signal.aborted) setEditor({ target, review: true, problem: explain(failure) });
          }
          return;
        }
        throw error;
      }
      signal.throwIfAborted();
      setEditor(undefined);
      setNotice("Network settings updated.");
      setLists(undefined);
      try {
        await readLists(signal);
      } catch (failure) {
        if (!signal.aborted) setError(explain(failure));
      }
    }, problem => setEditor({ target, detail, review: editor.review, problem }));
  }

  return { lists, editor, busy, error, notice, rangeDraft, setRangeDraft, poolDraft, setPoolDraft, open, submit, refresh, retryDetail,
    close: () => { if (!inFlight.current) setEditor(undefined); } };
}
