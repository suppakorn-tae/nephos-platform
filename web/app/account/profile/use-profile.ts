// Owns the G14 profile read, drafts, validation, 412 review and both self mutations.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToasts } from "../../../components/feedback/toast";
import { createSubmitGuard } from "../../../components/forms/submit-guard";
import { mapProblem } from "../../../components/forms/validation";
import { ApiError, createClient } from "../../../data/client";
import type { Me, UpdateMeInput } from "../../../data/contract";
import type {
  ProfileDetailsField, ProfileInvalidFocus, ProfilePasswordField, ProfilePasswordDraft, ProfileReadFailure,
} from "./profile-view";

const api = createClient();
const readDeadline = 20_000;
const passwordMinimum = 12;
const detailsPointers = ["/email", "/time_zone"];
const passwordPointers = ["/current_password", "/new_password"];
const detailsFieldNames: Record<string, ProfileDetailsField> = { "/email": "email", "/time_zone": "timeZone" };
const passwordFieldNames: Record<string, ProfilePasswordField> = {
  "/current_password": "current", "/new_password": "next",
};
const emptyPassword: ProfilePasswordDraft = { current: "", next: "", confirm: "" };

type State = { kind: "loading" } | { kind: "error"; error: unknown }
  | { kind: "ready"; me: Me & { etag?: string } };

// Mirrors the screen copy: timeouts, refusals and connection failures each get retry guidance.
export function readFailure(error: unknown): ProfileReadFailure {
  const status = error instanceof ApiError ? error.status : undefined;
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  if ((error instanceof Error && error.name === "TimeoutError") || status === 408 || status === 504) return {
    title: "Your profile took too long to respond.",
    instruction: "Retry. If the request times out again, contact your administrator.", requestId,
  };
  if (status === 429) return { title: "Too many requests.", instruction: "Wait a moment before retrying.", requestId };
  if (status === 401) return { title: "Your session ended.", instruction: "Sign in again, then retry.", requestId };
  if (status === 0) return {
    title: "Nephos returned an invalid profile response.",
    instruction: "Retry. If the problem persists, contact your administrator.", requestId,
  };
  if (status) return {
    title: status >= 500 ? "Your profile is unavailable." : "Nephos rejected the profile request.",
    instruction: `Nephos returned HTTP ${status}. Retry shortly. If this continues, contact your administrator.`,
    requestId,
  };
  return {
    title: "Couldn't reach Nephos.",
    instruction: "Check your connection to Nephos and retry.", requestId,
  };
}

function browserZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function draftOf(me: Me): { email: string; timeZone: string } {
  // A stored null zone falls back to the browser zone so the picker always shows a value.
  return { email: me.account.email ?? "", timeZone: me.account.time_zone ?? browserZone() };
}

function validateDetails(draft: { email: string; timeZone: string }) {
  const errors: Partial<Record<ProfileDetailsField, readonly string[]>> = {};
  const email = draft.email.trim();
  if (email && !/^\S+@\S+\.\S+$/.test(email)) errors.email = ["Enter a valid email address."];
  if (!draft.timeZone) errors.timeZone = ["Choose a time zone."];
  return errors;
}

function validatePassword(draft: ProfilePasswordDraft) {
  const errors: Partial<Record<ProfilePasswordField, readonly string[]>> = {};
  if (!draft.current) errors.current = ["Enter your current password."];
  if (!draft.next) errors.next = ["Enter a new password."];
  else if (draft.next.length < passwordMinimum) errors.next = ["Use at least " + passwordMinimum + " characters."];
  // G19: a mismatch is caught before the request, so the server never sees the pair.
  if (draft.confirm !== draft.next) errors.confirm = ["The confirmation does not match. Enter the new password again."];
  return errors;
}

// Problem violations map onto draft keys; unmapped text stays in the section alert.
type SectionFailure<F extends string> = {
  messages: readonly string[];
  fields?: Partial<Record<F, readonly string[]>>;
  invalidField?: F;
};

function failureOf<F extends string>(error: unknown, pointers: readonly string[],
  names: Record<string, F>, fallback: string): SectionFailure<F> {
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 401) return { messages: ["Your session ended. Sign in again, then retry."] };
  if (status === 429) return { messages: ["Too many attempts. Wait a moment and try again."] };
  if (status === 503) return { messages: ["Profile changes are temporarily unavailable. Try again shortly."] };
  const { fieldErrors, formErrors } = mapProblem(error, pointers, fallback);
  const fields: Partial<Record<F, readonly string[]>> = {};
  for (const pointer of pointers) {
    const violation = fieldErrors.get(pointer);
    if (violation) fields[names[pointer]] = violation;
  }
  const invalidField = pointers.map(pointer => names[pointer]).find(name => fields[name]?.length);
  return { messages: formErrors, fields, invalidField };
}

export function useProfile() {
  const { show } = useToasts();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [draft, setDraft] = useState(() => ({ email: "", timeZone: "UTC" }));
  const [passwordDraft, setPasswordDraft] = useState<ProfilePasswordDraft>(emptyPassword);
  const [detailsErrors, setDetailsErrors] = useState<Partial<Record<ProfileDetailsField, readonly string[]>>>({});
  const [detailsMessages, setDetailsMessages] = useState<readonly string[]>([]);
  const [passwordErrors, setPasswordErrors] = useState<Partial<Record<ProfilePasswordField, readonly string[]>>>({});
  const [passwordMessages, setPasswordMessages] = useState<readonly string[]>([]);
  const [invalidFocus, setInvalidFocus] = useState<ProfileInvalidFocus | null>(null);
  const [reviewNotice, setReviewNotice] = useState(false);
  const [savePending, setSavePending] = useState(false);
  const [passwordPending, setPasswordPending] = useState(false);
  const etag = useRef<string | undefined>(undefined);
  const zoneTouched = useRef(false);
  const request = useRef<AbortController | null>(null);
  const [submitSave] = useState(() => createSubmitGuard(active => {
    if (!active) setSavePending(false);
  }));
  const [submitPassword] = useState(() => createSubmitGuard(active => {
    if (!active) setPasswordPending(false);
  }));

  const applyMe = useCallback((me: Me & { etag?: string }) => {
    etag.current = me.etag;
    zoneTouched.current = false;
    setDraft(draftOf(me));
    setDetailsErrors({});
    setDetailsMessages([]);
    setInvalidFocus(null);
    setState({ kind: "ready", me });
  }, []);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    request.current = controller;
    setState({ kind: "loading" });
    try {
      applyMe(await api.getMe(signal));
      signal.throwIfAborted();
    } catch (error) {
      if (signal.aborted) return;
      setState({ kind: "error", error });
    }
  }, [applyMe]);

  useEffect(() => { void load(); return () => request.current?.abort(); }, [load]);

  const onEdit = useCallback((field: ProfileDetailsField, value: string) => {
    if (field === "timeZone") zoneTouched.current = true;
    setDraft(previous => ({ ...previous, [field]: value }));
    setDetailsErrors(previous => previous[field] ? { ...previous, [field]: [] } : previous);
    setDetailsMessages([]);
    setInvalidFocus(null);
  }, []);

  const onEditPassword = useCallback((field: ProfilePasswordField, value: string) => {
    setPasswordDraft(previous => ({ ...previous, [field]: value }));
    setPasswordErrors(previous => previous[field] ? { ...previous, [field]: [] } : previous);
    setPasswordMessages([]);
    setInvalidFocus(null);
  }, []);

  // A 412 means the profile changed since this draft loaded: refresh, show the refreshed values
  // and let the user review before the next write. The retry then carries the fresh etag.
  const refreshAfterConflict = useCallback(async () => {
    try {
      applyMe(await api.getMe());
      setReviewNotice(true);
    } catch (error) {
      setReviewNotice(false);
      setState({ kind: "error", error });
    }
  }, [applyMe]);

  const onSave = useCallback(() => {
    if (state.kind !== "ready") return;
    void submitSave(async () => {
      const me = state.kind === "ready" ? state.me : undefined;
      if (!me) return;
      const errors = validateDetails(draft);
      const invalid = (["email", "timeZone"] as const).find(field => errors[field]?.length);
      if (invalid) {
        setDetailsErrors(errors);
        setDetailsMessages([]);
        setInvalidFocus({ section: "details", field: invalid });
        return;
      }
      setSavePending(true);
      setDetailsMessages([]);
      setDetailsErrors({});
      setInvalidFocus(null);
      const patch: UpdateMeInput = {};
      const email = draft.email.trim();
      if (email !== (me.account.email ?? "")) patch.email = email || null;
      // An untouched picker keeps a stored null zone; a touched one records the chosen zone.
      if (zoneTouched.current && draft.timeZone !== (me.account.time_zone ?? "")) patch.time_zone = draft.timeZone;
      if (etag.current !== undefined) patch.etag = etag.current;
      try {
        applyMe(await api.updateMe(patch));
        setReviewNotice(false);
        show({ tone: "success", message: "Profile saved." });
      } catch (error) {
        if (error instanceof ApiError && error.status === 412) {
          await refreshAfterConflict();
          return;
        }
        if (error instanceof ApiError && error.status === 403) {
          setDetailsMessages(["Only your account can change its profile."]);
          return;
        }
        const failure = failureOf(error, detailsPointers, detailsFieldNames, "Nephos rejected the profile changes.");
        setDetailsErrors(failure.fields ?? {});
        setDetailsMessages(failure.messages);
        setInvalidFocus(failure.invalidField ? { section: "details", field: failure.invalidField } : null);
      }
    });
  }, [state, draft, submitSave, applyMe, refreshAfterConflict, show]);

  const onChangePassword = useCallback(() => {
    if (state.kind !== "ready" || state.me.account.kind !== "local") return;
    void submitPassword(async () => {
      const errors = validatePassword(passwordDraft);
      const invalid = (["current", "next", "confirm"] as const).find(field => errors[field]?.length);
      if (invalid) {
        setPasswordErrors(errors);
        setPasswordMessages([]);
        setInvalidFocus({ section: "password", field: invalid });
        return;
      }
      setPasswordPending(true);
      setPasswordMessages([]);
      setPasswordErrors({});
      setInvalidFocus(null);
      try {
        await api.changeMyPassword({
          current_password: passwordDraft.current,
          new_password: passwordDraft.next,
        });
        setPasswordDraft(emptyPassword);
        show({ tone: "success", message: "Password changed." });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          setPasswordMessages(["Nephos couldn't verify your current password. Check it and try again."]);
          return;
        }
        const failure = failureOf(error, passwordPointers, passwordFieldNames, "Nephos rejected the password change.");
        setPasswordErrors(failure.fields ?? {});
        setPasswordMessages(failure.messages);
        setInvalidFocus(failure.invalidField ? { section: "password", field: failure.invalidField } : null);
      }
    });
  }, [state, passwordDraft, submitPassword, show]);

  const ready = state.kind === "ready" ? state : undefined;
  return {
    me: ready?.me,
    loading: state.kind === "loading",
    failure: state.kind === "error" ? readFailure(state.error) : null,
    draft,
    detailsErrors,
    detailsMessages,
    savePending,
    reviewNotice,
    passwordDraft,
    passwordErrors,
    passwordMessages,
    passwordPending,
    invalidFocus,
    onEdit,
    onSave,
    onEditPassword,
    onChangePassword,
    onRefresh: () => void load(),
    onDismissReview: () => setReviewNotice(false),
  };
}
