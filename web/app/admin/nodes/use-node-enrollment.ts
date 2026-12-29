// Owns the explicit createJoinToken action and the lifetime of its one-time reply.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../../data/client";
import type { createClient } from "../../../data/client";
import type { JoinToken, JoinTokenCreate } from "../../../data/contract";

type Validation = { name: string[]; disks: string[] };

const issuanceDeadlineMs = 30_000;
const uncertainIssuance = "Could not confirm token issuance. An unused token may remain valid until it expires. Generate again to request a fresh token.";
const inactiveAdministrator = "You need an active administrator session to generate a join command.";

const refusalMessages: Partial<Record<number, string>> = {
  401: inactiveAdministrator,
  403: inactiveAdministrator,
  404: "The join command endpoint is unavailable.",
  429: "Too many requests. Wait before generating a join command again.",
};

function isAuthorizationFailure(error: unknown) {
  return error instanceof ApiError
    && (error.status === 401 || (error.status === 403 && error.code !== "CSRF_MISMATCH"));
}

export type Enrollment =
  | { kind: "edit"; pending?: boolean; error?: string; validation?: Validation; requestId?: string }
  | { kind: "ready"; target: EnrollmentTarget;
      token: Pick<JoinToken, "command" | "cluster_name" | "vip_address" | "ca_sha256" | "expires_at">;
      copyStatus?: string }
  | { kind: "expired"; target: EnrollmentTarget };

type EnrollmentTarget = { host: string; devices: readonly string[] };

function rejectedDraft(error: ApiError, draft: JoinTokenCreate): Enrollment | undefined {
  if (error.status !== 400 && error.status !== 409 && error.status !== 422) return;
  const validation: Validation = { name: [], disks: [] };
  let formError = !error.violations.length;
  for (const { field, message } of error.violations) {
    const index = field?.match(/^\/additional_disk_devices\/(0|[1-9]\d*)$/)?.[1];
    if (field === "/node_name") {
      validation.name.push(message);
    } else if (draft.disk_device && field === "/disk_device") {
      validation.disks.push(`Device 1: ${message}`);
    } else if (draft.disk_device && field === "/additional_disk_devices") {
      validation.disks.push(message);
    } else if (index !== undefined && Number(index) < (draft.additional_disk_devices?.length ?? 0)) {
      validation.disks.push(`Device ${Number(index) + 2}: ${message}`);
    } else {
      formError = true;
    }
  }
  // A generic conflict can be the replay marker. A field error or specific refusal identifies a rejected draft.
  if (error.status === 409 && !validation.name.length && !validation.disks.length
    && error.code !== "ALREADY_EXISTS" && error.code !== "RESOURCE_IN_USE") return;
  return { kind: "edit", validation, requestId: error.requestId,
    error: formError ? "The server rejected the request. Review your draft before generating again." : undefined };
}

export function useNodeEnrollment(api: Pick<ReturnType<typeof createClient>, "createJoinToken" | "getSession">, allowed: boolean) {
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
        && Date.parse(current.token.expires_at) === expiresAt
        ? { kind: "expired", target: current.target } : current);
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
    let timeoutState: Enrollment = { kind: "edit", error: uncertainIssuance };
    const deadline = window.setTimeout(() => {
      if (controller.signal.aborted || request.current !== controller) return;
      controller.abort();
      request.current = null;
      setState(timeoutState);
    }, issuanceDeadlineMs);
    try {
      const { command, cluster_name, vip_address, ca_sha256, expires_at } = await api.createJoinToken({
        ...draft, idempotency_key: crypto.randomUUID(),
      }, controller.signal);
      if (controller.signal.aborted) return;
      const target = { host: draft.node_name,
        devices: draft.disk_device ? [draft.disk_device, ...(draft.additional_disk_devices ?? [])] : [] };
      setState(Date.parse(expires_at) <= Date.now() ? { kind: "expired", target } : {
        kind: "ready", target,
        token: { command, cluster_name, vip_address, ca_sha256, expires_at },
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      const failure = error instanceof ApiError ? error : undefined;
      if (failure?.status === 403 && failure.code === "CSRF_MISMATCH") {
        const refreshFailed = "Could not refresh your session. Generate the join command again to retry.";
        timeoutState = { kind: "edit", requestId: failure.requestId, error: refreshFailed };
        let message = refreshFailed;
        try {
          const session = await api.getSession(controller.signal);
          if (controller.signal.aborted) return;
          if (!session.is_admin) {
            setDenied(true);
            message = inactiveAdministrator;
          } else if (session.csrf_token) {
            message = "Your session was refreshed. Generate the join command again.";
          }
        } catch (refreshError) {
          if (controller.signal.aborted) return;
          if (isAuthorizationFailure(refreshError)) {
            setDenied(true);
            message = inactiveAdministrator;
          }
        }
        setState({ ...timeoutState, error: message });
        return;
      }
      const rejection = failure && rejectedDraft(failure, draft);
      if (rejection) {
        setState(rejection);
        return;
      }
      if (isAuthorizationFailure(failure)) setDenied(true);
      // A 409 can be a replay marker. Transport and server failures can also leave issuance unknown.
      const refusal = failure && refusalMessages[failure.status];
      setState({ kind: "edit", requestId: failure?.requestId, error: refusal ?? uncertainIssuance });
    } finally {
      window.clearTimeout(deadline);
      if (request.current === controller) request.current = null;
    }
  };

  const copy = async () => {
    if (!allowed || state?.kind !== "ready") return;
    const { token } = state;
    if (Date.parse(token.expires_at) <= Date.now()) {
      setState({ kind: "expired", target: state.target });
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

  const back = () => {
    if (allowed && !denied) setState(current => current?.kind === "expired" ? { kind: "edit" } : current);
  };

  return { state: allowed ? state : undefined, denied, generate, close, copy, back,
    open: () => { if (allowed && !denied && !state) setState({ kind: "edit" }); } };
}
