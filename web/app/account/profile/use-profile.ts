// Owns the profile reads, drafts and self mutations, including the G19 rejection and expiry paths.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToasts } from "../../../components/feedback/toast";
import { createSubmitGuard } from "../../../components/forms/submit-guard";
import { mapProblem } from "../../../components/forms/validation";
import { ApiError, createClient } from "../../../data/client";
import type { ChangeMyPasswordInput, Me, Session, UpdateMeInput } from "../../../data/contract";
import type {
  ProfileDetailsDraft, ProfileDetailsField, ProfileInvalidFocus, ProfilePasswordField, ProfilePasswordDraft, ProfilePasswordMode,
  ProfileReadFailure,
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
const sessionEnded = "Your session ended. Sign in again to manage your password.";
const verifySetup = "Verify with SSO before setting a local password.";
const setupExpired = "SSO verification expired. Verify with SSO again to set a password.";

/** Observed by the owner after fresh SSO verification. The proof stays in the server's cookie. */
export type VerifiedPasswordSetup = Readonly<{
  accountId: Session["account"]["id"];
  providerLabel: string;
  expiresAt: string;
}>;

type State = { kind: "loading" } | { kind: "error"; error: unknown }
  | { kind: "ready"; me: Me & { etag?: string } };

type DetailsDraft = ProfileDetailsDraft & { zoneTouched: boolean };
type DetailsSubmission = {
  accountId: Me["account"]["id"];
  draft: DetailsDraft;
  edits: Partial<ProfileDetailsDraft>;
};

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

function draftOf(me: Me): ProfileDetailsDraft {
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

function validatePassword(draft: ProfilePasswordDraft, change: boolean) {
  const errors: Partial<Record<ProfilePasswordField, readonly string[]>> = {};
  if (change && !draft.current) errors.current = ["Enter your current password."];
  if (!draft.next) errors.next = ["Enter a new password."];
  else if (draft.next.length < passwordMinimum) errors.next = ["Use at least " + passwordMinimum + " characters."];
  // G19: a mismatch is caught before the request, so the server never sees the pair.
  if (draft.next && draft.confirm !== draft.next) {
    errors.confirm = ["The confirmation does not match. Enter the new password again."];
  }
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

export function useProfile(verifiedSetup?: VerifiedPasswordSetup) {
  const { show } = useToasts();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [draft, setDraft] = useState<DetailsDraft>({ email: "", timeZone: "UTC", zoneTouched: false });
  const [passwordDraft, setPasswordDraft] = useState<ProfilePasswordDraft>(emptyPassword);
  const [detailsErrors, setDetailsErrors] = useState<Partial<Record<ProfileDetailsField, readonly string[]>>>({});
  const [detailsMessages, setDetailsMessages] = useState<readonly string[]>([]);
  const [passwordErrors, setPasswordErrors] = useState<Partial<Record<ProfilePasswordField, readonly string[]>>>({});
  const [passwordMessages, setPasswordMessages] = useState<readonly string[]>([]);
  const [invalidFocus, setInvalidFocus] = useState<ProfileInvalidFocus | null>(null);
  const [reviewNotice, setReviewNotice] = useState(false);
  const [savePending, setSavePending] = useState(false);
  const [passwordPending, setPasswordPending] = useState(false);
  const [session, setSession] = useState<Session>();
  const [openSetup, setOpenSetup] = useState<VerifiedPasswordSetup>();
  const [rejectedSetup, setRejectedSetup] = useState<{ proof: VerifiedPasswordSetup; reason: string }>();
  const [sessionExpired, setSessionExpired] = useState(false);
  const lastMe = useRef<(Me & { etag?: string }) | undefined>(undefined);
  const pendingDetails = useRef<DetailsSubmission | null>(null);
  const request = useRef<AbortController | null>(null);
  const passwordRequest = useRef<AbortController | null>(null);
  const [submitSave] = useState(() => createSubmitGuard(active => {
    if (!active) {
      pendingDetails.current = null;
      setSavePending(false);
    }
  }));
  const [submitPassword] = useState(() => createSubmitGuard(active => {
    if (!active) setPasswordPending(false);
  }));

  const clearPassword = useCallback((focus: ProfileInvalidFocus | null = null) => {
    passwordRequest.current?.abort();
    setPasswordDraft(emptyPassword);
    setPasswordErrors({});
    setPasswordMessages([]);
    setOpenSetup(undefined);
    setInvalidFocus(focus);
  }, []);

  const applyMe = useCallback((me: Me & { etag?: string }, preserveDetails = false, submission?: DetailsSubmission) => {
    const previousAccount = lastMe.current?.account;
    lastMe.current = me;
    const fresh = draftOf(me);
    if (submission?.accountId === me.account.id) {
      const { email = fresh.email, timeZone = fresh.timeZone } = submission.edits;
      setDraft({ email, timeZone, zoneTouched: submission.edits.timeZone !== undefined && timeZone !== me.account.time_zone });
    } else if (preserveDetails && previousAccount?.id === me.account.id) {
      // A password refresh updates the account and ETag while retaining edited Details fields.
      setDraft(previous => {
        const emailEdited = previous.email !== (previousAccount.email ?? "");
        const zoneEdited = previous.zoneTouched && previous.timeZone !== (previousAccount.time_zone ?? "");
        return {
          email: emailEdited ? previous.email : fresh.email,
          timeZone: zoneEdited ? previous.timeZone : fresh.timeZone,
          zoneTouched: zoneEdited && previous.timeZone !== me.account.time_zone,
        };
      });
    } else {
      setDraft({ ...fresh, zoneTouched: false });
      setDetailsErrors({});
      setDetailsMessages([]);
      setInvalidFocus(null);
    }
    setState({ kind: "ready", me });
  }, []);

  const load = useCallback(async (afterPasswordConflict = false) => {
    request.current?.abort();
    clearPassword();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    request.current = controller;
    setState({ kind: "loading" });
    try {
      let beforeRead = lastMe.current;
      let me = await api.getMe(signal);
      const observedSession = await api.getSession(signal);
      // A Details save may have committed while either read was in flight.
      while (lastMe.current !== beforeRead) {
        beforeRead = lastMe.current;
        me = await api.getMe(signal);
      }
      signal.throwIfAborted();
      setSession(observedSession);
      setSessionExpired(false);
      applyMe(me, true);
      if (afterPasswordConflict) {
        setPasswordMessages(["Nephos could not save your password. Review the available sign-in options below."]);
        setInvalidFocus({ section: "password", field: "heading" });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setState({ kind: "error", error });
    }
  }, [applyMe, clearPassword]);

  useEffect(() => {
    void load();
    return () => {
      request.current?.abort();
      passwordRequest.current?.abort();
    };
  }, [load]);

  const onEdit = useCallback((field: ProfileDetailsField, value: string) => {
    const submission = pendingDetails.current;
    if (submission && submission.accountId === lastMe.current?.account.id) {
      // Record user edits separately from the draft updates applied by a concurrent refresh.
      const changed = value !== submission.draft[field] || (field === "timeZone" && !submission.draft.zoneTouched);
      submission.edits[field] = changed ? value : undefined;
    }
    setDraft(previous => ({ ...previous, [field]: value, zoneTouched: previous.zoneTouched || field === "timeZone" }));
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

  const refreshDetails = useCallback(async (submission?: DetailsSubmission) => {
    const signal = AbortSignal.timeout(readDeadline);
    let beforeRead;
    let me;
    do {
      beforeRead = lastMe.current;
      me = await api.getMe(signal);
    } while (lastMe.current !== beforeRead);
    signal.throwIfAborted();
    applyMe(me, submission !== undefined, submission);
  }, [applyMe]);

  // A 412 means the profile changed since this draft loaded: refresh, show the refreshed values
  // and let the user review before the next write. The retry then carries the fresh etag.
  const refreshAfterConflict = useCallback(async () => {
    try {
      await refreshDetails();
      setReviewNotice(true);
    } catch (error) {
      setReviewNotice(false);
      setState({ kind: "error", error });
    }
  }, [refreshDetails]);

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
      if (draft.zoneTouched && draft.timeZone !== (me.account.time_zone ?? "")) patch.time_zone = draft.timeZone;
      if (me.etag !== undefined) patch.etag = me.etag;
      const beforeSave = lastMe.current;
      const submission: DetailsSubmission = { accountId: me.account.id, draft, edits: {} };
      pendingDetails.current = submission;
      let saved;
      try {
        saved = await api.updateMe(patch);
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
        return;
      }
      setReviewNotice(false);
      if (lastMe.current === beforeSave) {
        applyMe(saved);
      } else {
        // A refresh completed during the write. Read after the save to reconcile its fields
        // with the current policy and ETag without applying the delayed response's snapshot.
        try {
          await refreshDetails(submission);
        } catch {
          setDetailsMessages(["Profile saved, but the latest details could not be loaded. Reload to see them."]);
          return;
        }
      }
      show({ tone: "success", message: "Profile saved." });
    });
  }, [state, draft, submitSave, applyMe, refreshAfterConflict, refreshDetails, show]);

  const ready = state.kind === "ready" ? state : undefined;
  const account = ready?.me.account;
  const methods = account?.sign_in;
  const sessionMatches = session?.auth === "session" && session.account.id === account?.id;
  const setup = sessionMatches && account?.kind !== "iam" && !account?.disabled
    && methods?.has_sso === true && methods.has_password === false && methods.sso_only === false
    && verifiedSetup?.accountId === account?.id ? verifiedSetup : undefined;
  let passwordMode: ProfilePasswordMode;
  if (sessionExpired) passwordMode = { kind: "unavailable", reason: sessionEnded };
  else if (account?.disabled || account?.kind === "iam" || methods?.sso_only) {
    passwordMode = { kind: "unavailable", reason: methods?.sso_only
      ? "Your administrator requires SSO for this account." : "Local passwords are unavailable for this account." };
  } else if (setup && setup === rejectedSetup?.proof) {
    passwordMode = { kind: "unavailable", reason: rejectedSetup.reason };
  } else if (setup) {
    passwordMode = { kind: "setup", providerLabel: setup.providerLabel, open: openSetup === setup };
  } else if (methods?.has_password === false) {
    passwordMode = { kind: "unavailable", reason: verifySetup };
  } else {
    // An older local account can omit sign_in, but still requires its own active browser session.
    passwordMode = { kind: "change", allowed: sessionMatches && (methods
      ? methods.has_password === true : account?.kind === "local") };
  }

  const sessionDeadline = session && !sessionExpired ? Date.parse(session.expires_at) : Infinity;
  const setupDeadline = setup && setup !== rejectedSetup?.proof ? Date.parse(setup.expiresAt) || 0 : Infinity;
  const expiresAt = Math.min(sessionDeadline, setupDeadline);
  const expirePassword = useCallback(() => {
    clearPassword({ section: "password", field: "entry" });
    if (sessionDeadline <= Date.now()) setSessionExpired(true);
    else if (setup) setRejectedSetup({ proof: setup, reason: setupExpired });
  }, [clearPassword, sessionDeadline, setup]);

  useEffect(() => {
    if (!Number.isFinite(expiresAt)) return;
    let timer: ReturnType<typeof setTimeout>;
    const checkExpiry = () => {
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) expirePassword();
      else timer = setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
    };
    timer = setTimeout(checkExpiry, Math.max(0, Math.min(expiresAt - Date.now(), 2_147_483_647)));
    return () => clearTimeout(timer);
  }, [expiresAt, expirePassword]);

  const changeAllowed = passwordMode.kind === "change" && passwordMode.allowed;
  const setupAllowed = passwordMode.kind === "setup" && passwordMode.open;
  useEffect(() => {
    if ((openSetup && !setupAllowed) || (!changeAllowed && !setupAllowed && passwordDraft !== emptyPassword)) {
      clearPassword({ section: "password", field: "entry" });
    }
  }, [changeAllowed, setupAllowed, openSetup, passwordDraft, clearPassword]);

  const onOpenPasswordSetup = () => {
    if (passwordMode.kind !== "setup") return;
    if (expiresAt <= Date.now()) {
      expirePassword();
      return;
    }
    clearPassword({ section: "password", field: "next" });
    setOpenSetup(setup);
  };

  const onChangePassword = () => {
    if (!ready || !(changeAllowed || setupAllowed)) return;
    if (expiresAt <= Date.now()) {
      expirePassword();
      return;
    }
    void submitPassword(async () => {
      const errors = validatePassword(passwordDraft, changeAllowed);
      const invalid = (["confirm", "current", "next"] as const).find(field => errors[field]?.length);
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
      const controller = new AbortController();
      passwordRequest.current = controller;
      const input: ChangeMyPasswordInput = changeAllowed
        ? { current_password: passwordDraft.current, new_password: passwordDraft.next }
        : { first_password: true, new_password: passwordDraft.next };
      try {
        await api.changeMyPassword(input, controller.signal);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 409) {
          if (setup) setRejectedSetup({ proof: setup, reason: verifySetup });
          await load(true);
          return;
        }
        if (setup && error instanceof ApiError && [401, 403].includes(error.status)) {
          clearPassword({ section: "password", field: "entry" });
          setRejectedSetup({ proof: setup, reason: setupExpired });
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          clearPassword({ section: "password", field: "current" });
          setPasswordMessages(["Nephos couldn't verify your current password. Check it or sign in again."]);
          return;
        }
        const failure = failureOf(error, passwordPointers, passwordFieldNames, "Nephos rejected the password change.");
        setPasswordErrors(failure.fields ?? {});
        setPasswordMessages(failure.messages);
        setInvalidFocus(failure.invalidField ? { section: "password", field: failure.invalidField } : null);
        return;
      } finally {
        if (passwordRequest.current === controller) passwordRequest.current = null;
      }
      if (controller.signal.aborted) return;
      if (setup) setRejectedSetup({ proof: setup, reason: verifySetup });
      show({ tone: "success", message: changeAllowed ? "Password changed." : "Password set." });
      await load();
    });
  };

  return {
    me: ready?.me,
    loading: state.kind === "loading",
    failure: state.kind === "error" ? readFailure(state.error) : null,
    draft,
    detailsErrors,
    detailsMessages,
    savePending,
    reviewNotice,
    passwordMode,
    passwordDraft,
    passwordErrors,
    passwordMessages,
    passwordPending,
    invalidFocus,
    onEdit,
    onSave,
    onEditPassword,
    onChangePassword,
    onOpenPasswordSetup,
    onCancelPassword: () => clearPassword({
      section: "password", field: passwordMode.kind === "setup" ? "entry" : "current",
    }),
    onRefresh: () => void load(),
    onDismissReview: () => setReviewNotice(false),
  };
}
