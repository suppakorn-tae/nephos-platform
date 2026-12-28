// Owns the explicit createJoinToken action and the lifetime of its one-time reply.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../../data/client";
import type { createClient } from "../../../data/client";
import type { JoinToken, JoinTokenCreate } from "../../../data/contract";

export type Enrollment =
  | { kind: "edit"; pending?: boolean; error?: string }
  | { kind: "ready"; host: string; unattended: boolean;
      token: Pick<JoinToken, "command" | "cluster_name" | "vip_address" | "ca_sha256" | "expires_at">;
      copyStatus?: string }
  | { kind: "expired" };

export function useNodeEnrollment(api: Pick<ReturnType<typeof createClient>, "createJoinToken">, allowed: boolean) {
  const [state, setState] = useState<Enrollment>();
  const [denied, setDenied] = useState(false);
  const request = useRef<AbortController | null>(null);
  const close = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setState(undefined);
  }, []);

  useEffect(() => {
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      request.current?.abort();
    };
  }, [close]);
  useEffect(() => { if (!allowed) close(); }, [allowed, close]);

  const expiresAt = state?.kind === "ready" ? Date.parse(state.token.expires_at) : undefined;
  useEffect(() => {
    if (expiresAt === undefined) return;
    let timeout: number;
    const checkExpiry = () => {
      window.clearTimeout(timeout);
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) setState(current => current?.kind === "ready"
        && Date.parse(current.token.expires_at) === expiresAt ? { kind: "expired" } : current);
      else timeout = window.setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
    };
    checkExpiry();
    document.addEventListener("visibilitychange", checkExpiry);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", checkExpiry);
    };
  }, [expiresAt]);

  const generate = async (draft: JoinTokenCreate & { node_name: string }) => {
    if (!allowed || denied || state?.kind !== "edit" || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState({ kind: "edit", pending: true });
    try {
      const { command, cluster_name, vip_address, ca_sha256, expires_at } = await api.createJoinToken({
        ...draft, idempotency_key: crypto.randomUUID(),
      }, controller.signal);
      if (controller.signal.aborted) return;
      setState(Date.parse(expires_at) <= Date.now() ? { kind: "expired" } : {
        kind: "ready", host: draft.node_name, unattended: !!draft.disk_device,
        token: { command, cluster_name, vip_address, ca_sha256, expires_at },
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      const refused = error instanceof ApiError && (error.status === 401 || error.status === 403);
      if (refused) setDenied(true);
      const message = refused ? "You need an active administrator session to generate a join command."
        : "Could not get the join command. An unused token may remain valid until it expires. Generate again to request a fresh token.";
      const requestId = error instanceof ApiError ? error.requestId : undefined;
      setState({ kind: "edit", error: requestId ? `${message} Request ID ${requestId}.` : message });
    } finally {
      if (request.current === controller) request.current = null;
    }
  };

  const copy = async () => {
    if (!allowed || state?.kind !== "ready") return;
    const { token } = state;
    if (Date.parse(token.expires_at) <= Date.now()) {
      setState({ kind: "expired" });
      return;
    }
    let copyStatus = "Command copied.";
    try {
      await navigator.clipboard.writeText(token.command);
    } catch {
      copyStatus = "Could not copy the command. You can select and copy it from the command box.";
    }
    setState(current => current?.kind === "ready" && current.token === token ? { ...current, copyStatus } : current);
  };

  return { state: allowed ? state : undefined, denied, generate, close, copy,
    open: () => { if (allowed && !denied && !state) setState({ kind: "edit" }); } };
}
