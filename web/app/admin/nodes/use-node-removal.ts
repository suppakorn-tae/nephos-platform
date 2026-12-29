import { useEffect, useState } from "react";
import { ApiError, validId } from "../../../data/client";
import type { createClient } from "../../../data/client";
import type { Node, Operation } from "../../../data/contract";
import type { RemovalProgressState } from "./removal-progress";

const storageKey = (account: string) => `nephos.node-removal.${account}`;

function remember(account: string, id?: string) {
  try {
    if (id) sessionStorage.setItem(storageKey(account), id);
    else sessionStorage.removeItem(storageKey(account));
  } catch { /* Progress is still available in memory if storage is blocked. */ }
}

type Tracking = { account: string; id: string; node?: Pick<Node, "id" | "name"> };

export function useNodeRemoval(api: ReturnType<typeof createClient>, account: string | undefined,
  onRemoved: (nodeId: string) => void) {
  const [tracking, setTracking] = useState<Tracking>();
  const [operation, setOperation] = useState<Operation>();
  const [visible, setVisible] = useState(false);
  const [readError, setReadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const active = tracking?.account === account ? tracking : undefined;
  const id = active?.id;
  const observed = operation?.id === id ? operation : undefined;

  useEffect(() => {
    if (!account) return;
    setTracking(undefined);
    setOperation(undefined);
    setReadError("");
    setVisible(false);
    try {
      const saved = sessionStorage.getItem(storageKey(account));
      if (validId(saved)) {
        setTracking({ account, id: saved });
        setVisible(true);
      }
    } catch { /* Storage is optional. */ }
  }, [account]);

  const expectedNode = active?.node?.id;
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function read(operationId: string) {
      try {
        const fresh = await api.getOperation({ operation: operationId }, signal);
        if (signal.aborted) return;
        if (fresh.id !== operationId || fresh.kind !== "node.remove" || fresh.target.type !== "node"
          || fresh.project_id != null || (expectedNode && fresh.target.id !== expectedNode)) throw new Error();
        setOperation(fresh);
        setReadError("");
        if (fresh.state === "queued" || fresh.state === "running") timer = setTimeout(() => void read(operationId), 1000);
        if (fresh.state === "succeeded") onRemoved(fresh.target.id);
      } catch (error) {
        if (signal.aborted) return;
        setOperation(undefined);
        const denied = error instanceof ApiError && [401, 403, 404].includes(error.status);
        setReadError(denied ? "This removal operation is unavailable." : "Could not read removal progress.");
      }
    }
    void read(id);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [api, id, expectedNode, attempt, onRemoved]);

  const state: RemovalProgressState | undefined = !active || !visible ? undefined
    : observed ? { kind: "observed", operation: observed }
    : { kind: "pending", node: active.node, operationId: active.id };

  return {
    state, readError, canReopen: !!id && !visible,
    blockingNode: observed?.state === "failed" || observed?.state === "cancelled"
      ? undefined : active?.node?.id ?? observed?.target.id,
    retry: () => { setReadError(""); setAttempt(value => value + 1); },
    accepted: (account: string, node: Node, operation: Operation) => {
      remember(account, operation.id);
      setTracking({ account, id: operation.id, node: { id: node.id, name: node.name } });
      setOperation(operation);
      setReadError("");
      setVisible(true);
    },
    reopen: () => {
      if (!account || !id) return;
      remember(account, id);
      setOperation(undefined);
      setVisible(true);
      setReadError("");
      setAttempt(value => value + 1);
    },
    close: () => {
      if (account) remember(account);
      setVisible(false);
    },
  };
}
