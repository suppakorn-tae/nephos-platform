// Owns A12 reads, the conditional update and the independent password reset.
import { useCallback, useEffect, useState } from "react";
import { createSubmitGuard } from "../../../../components/forms/submit-guard.ts";
import { ApiError, createClient } from "../../../../data/client.ts";
import type { AdminUserUpdate, AuthConfig, GetUserOutput } from "../../../../data/contract.ts";

const api = createClient();
type UserDetail = GetUserOutput & { etag?: string };
type Context = { defaultLimit?: number | null; sso?: AuthConfig["sso"] };
type ReadState =
  | { kind: "loading" }
  | { kind: "error"; failure: EditUserFailure }
  | { kind: "ready"; user: UserDetail };

export type EditUserFailure = {
  message: string;
  requestId?: string;
  violations?: ApiError["violations"];
};

export type ResetUserResult = EditUserFailure | "saved" | undefined;

function describeFailure(error: unknown, action: "read" | "save" | "reset"): EditUserFailure {
  const status = error instanceof ApiError ? error.status : undefined;
  const message = status === 401 ? "Your session ended. Sign in again."
    : status === 403 ? "You don’t have permission to perform this action."
    : status === 404 ? "This user is no longer available."
    : action === "read" ? "Couldn’t load the user."
    : action === "save" ? "Couldn’t save the user."
    : "Couldn’t reset the password.";
  return error instanceof ApiError ? { message, requestId: error.requestId, violations: error.violations } : { message };
}

export function useEditUser(userId: string, onSaved: () => void) {
  const [read, setRead] = useState<ReadState>({ kind: "loading" });
  const [context, setContext] = useState<Context>({});
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [submit] = useState(() => createSubmitGuard(setPending));
  const [saveFailure, setSaveFailure] = useState<EditUserFailure>();
  const [needsReview, setNeedsReview] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);

  const readUser = useCallback(async (signal: AbortSignal) => {
    const user = await api.getUser({ user: userId }, signal);
    signal.throwIfAborted();
    if (user.id !== userId || !user.etag) throw new ApiError(0);
    return user;
  }, [userId]);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]);
    void readUser(signal).then(user => {
      if (!controller.signal.aborted) setRead({ kind: "ready", user });
    }).catch(error => {
      if (!controller.signal.aborted) setRead({ kind: "error", failure: describeFailure(error, "read") });
    });
    return () => controller.abort();
  }, [readUser, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]);
    // These reads supply the system default and the configured provider's availability.
    void api.getSettings(signal).then(settings => {
      if (!signal.aborted) setContext(current => ({ ...current, defaultLimit: settings.projects?.default_max_projects }));
    }).catch(() => {});
    void api.getAuthConfig(signal).then(auth => {
      if (!signal.aborted) setContext(current => ({ ...current, sso: auth.sso }));
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  async function refreshForReview() {
    try {
      const user = await readUser(AbortSignal.timeout(20_000));
      setRead({ kind: "ready", user });
      setNeedsReview(true);
      setNeedsRefresh(false);
    } catch (error) {
      setSaveFailure(describeFailure(error, "read"));
      setNeedsRefresh(true);
    }
  }

  function retry() {
    if (needsRefresh) {
      setSaveFailure(undefined);
      void submit(refreshForReview);
      return;
    }
    setRead({ kind: "loading" });
    setAttempt(current => current + 1);
  }

  function save(patch: AdminUserUpdate) {
    if (read.kind !== "ready" || needsRefresh || !Object.keys(patch).length) return;
    void submit(async () => {
      setSaveFailure(undefined);
      try {
        await api.updateUser({ user: userId, etag: read.user.etag, ...patch });
      } catch (error) {
        if (error instanceof ApiError && error.status === 412) {
          await refreshForReview();
        } else {
          setSaveFailure(describeFailure(error, "save"));
        }
        return;
      }
      onSaved();
    });
  }

  async function resetPassword(password: string): Promise<ResetUserResult> {
    let result: ResetUserResult;
    await submit(async () => {
      try {
        await api.resetUserPassword({ user: userId, new_password: password });
        result = "saved";
      } catch (error) {
        result = describeFailure(error, "reset");
      }
    });
    return result;
  }

  return { read, context, pending, saveFailure, needsReview, needsRefresh, retry, save, resetPassword };
}
