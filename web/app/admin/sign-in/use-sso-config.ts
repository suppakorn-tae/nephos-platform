// Owns the A13 admin SSO configuration read, draft, validation and 412 review flow.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToasts } from "../../../components/feedback/toast";
import { createSubmitGuard } from "../../../components/forms/submit-guard";
import { mapProblem } from "../../../components/forms/validation";
import { ApiError, createClient } from "../../../data/client";
import type { SetSsoConfigInput, SsoConfig } from "../../../data/contract";
import type { SsoConfigFormProps, SsoDraft, SsoTextField } from "./sso-config-form";

const client = createClient();
const serverFields = ["/issuer", "/client_id", "/client_secret", "/button_label"];
const fieldPointers: Record<string, SsoTextField> = {
  "/issuer": "issuer", "/client_id": "clientId", "/client_secret": "secret", "/button_label": "buttonLabel",
};
const fieldOrder: SsoTextField[] = ["issuer", "clientId", "secret", "buttonLabel"];
const emptyDraft: SsoDraft = { enabled: false, issuer: "", clientId: "", secret: "", buttonLabel: "" };
type ConfigState = { kind: "loading" } | { kind: "ready"; config: SsoConfig } | { kind: "error"; requestId?: string };

function draftOf(config: SsoConfig, secret: string): SsoDraft {
  return {
    enabled: config.enabled ?? false,
    issuer: config.issuer ?? "",
    clientId: config.client_id ?? "",
    secret,
    buttonLabel: config.button_label ?? "",
  };
}

// The saved configuration is only invalid when SSO is enabled without every required setting.
export function missingRequiredSettings(config: SsoConfig): SsoTextField[] {
  const gaps: SsoTextField[] = [];
  const issuer = config.issuer?.trim() ?? "";
  if (!issuer || !issuer.toLowerCase().startsWith("https://")) gaps.push("issuer");
  if (!config.client_id?.trim()) gaps.push("clientId");
  if (!(config.client_secret_set ?? false)) gaps.push("secret");
  return gaps;
}

export function isInvalidSavedConfig(config: SsoConfig) {
  return (config.enabled ?? false) && missingRequiredSettings(config).length > 0;
}

// Enabling SSO without a reachable provider would lock users out, so credentials gate the switch.
function validate(draft: SsoDraft, secretSet: boolean): Partial<Record<SsoTextField, readonly string[]>> {
  if (!draft.enabled) return {};
  const errors: Partial<Record<SsoTextField, readonly string[]>> = {};
  const issuer = draft.issuer.trim();
  if (!issuer) errors.issuer = ["Enter the HTTPS issuer URL."];
  else if (!issuer.toLowerCase().startsWith("https://")) errors.issuer = ["Issuer URL must use HTTPS."];
  if (!draft.clientId.trim()) errors.clientId = ["Enter the client ID."];
  if (!secretSet && !draft.secret) errors.secret = ["Enter the client secret or keep SSO off."];
  return errors;
}

function saveFailure(error: unknown) {
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 401) return { messages: ["Your session ended. Sign in again, then retry."] };
  if (status === 403) return { messages: ["Only administrators can change sign-in settings."] };
  if (status === 429) return { messages: ["Too many attempts. Wait a moment and try again."] };
  if (status === 503) return { messages: ["Sign-in settings are temporarily unavailable. Try again shortly."] };
  if (status !== undefined && status !== 400 && status !== 422) {
    return { messages: [`Couldn’t save the sign-in settings. Nephos returned HTTP ${status}. Try again shortly.`] };
  }
  const { fieldErrors, formErrors } = mapProblem(error, serverFields, "Nephos rejected the sign-in settings.");
  const fields: Partial<Record<SsoTextField, readonly string[]>> = {};
  for (const pointer of serverFields) {
    const violation = fieldErrors.get(pointer);
    if (violation) fields[fieldPointers[pointer]] = violation;
  }
  return { messages: formErrors, fields, invalidField: fieldOrder.find(field => fields[field]?.length) };
}

export function useSsoConfig() {
  const { show } = useToasts();
  const [configState, setConfigState] = useState<ConfigState>({ kind: "loading" });
  const [draft, setDraft] = useState(emptyDraft);
  const [secretSet, setSecretSet] = useState(false);
  const etag = useRef<string | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [messages, setMessages] = useState<readonly string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<SsoConfigFormProps["fieldErrors"]>({});
  const [invalidFocus, setInvalidFocus] = useState<SsoConfigFormProps["invalidFocus"]>();
  const [reviewNotice, setReviewNotice] = useState(false);
  // A54 holds the saved configuration observed when a save left it incomplete; null keeps it closed.
  const [errorConfig, setErrorConfig] = useState<SsoConfig | null>(null);
  const [submit] = useState(() => createSubmitGuard(active => {
    if (!active) setPending(false);
  }));

  const load = useCallback(async (secret: string) => {
    setConfigState({ kind: "loading" });
    try {
      const config = await client.getSsoConfig();
      etag.current = config.etag;
      setSecretSet(config.client_secret_set ?? false);
      setDraft(draftOf(config, secret));
      setConfigState({ kind: "ready", config });
    } catch (error) {
      setConfigState({ kind: "error", requestId: error instanceof ApiError ? error.requestId : undefined });
    }
  }, []);

  useEffect(() => { void load(""); }, [load]);

  // A 412 means another admin wrote since this draft loaded: refresh, keep the typed secret
  // (the server never returns it) and let the admin review before the next write.
  // Returns the refreshed configuration so the caller can choose review notice or the A54 drawer.
  async function refreshAfterConflict(keepSecret: string): Promise<SsoConfig | undefined> {
    try {
      const config = await client.getSsoConfig();
      etag.current = config.etag;
      setSecretSet(config.client_secret_set ?? false);
      setDraft(draftOf(config, keepSecret));
      setConfigState({ kind: "ready", config });
      setFieldErrors({});
      setMessages([]);
      setInvalidFocus(undefined);
      return config;
    } catch (error) {
      setReviewNotice(false);
      setConfigState({ kind: "error", requestId: error instanceof ApiError ? error.requestId : undefined });
      return undefined;
    }
  }

  function closeError() {
    setErrorConfig(null);
  }

  // Returning to edit preserves the refreshed draft and focuses the first saved gap.
  function editFromError() {
    const gap = errorConfig ? missingRequiredSettings(errorConfig)[0] : undefined;
    setErrorConfig(null);
    if (gap) setInvalidFocus({ field: gap });
  }

  function onEdit(field: SsoTextField, value: string) {
    setDraft(previous => ({ ...previous, [field]: value }));
    setFieldErrors(previous => previous[field] ? { ...previous, [field]: [] } : previous);
    setMessages([]);
    setInvalidFocus(undefined);
  }

  function onToggleEnabled(enabled: boolean) {
    setDraft(previous => ({ ...previous, enabled }));
    setFieldErrors({});
    setMessages([]);
    setInvalidFocus(undefined);
  }

  function onSave() {
    if (pending) return;
    void submit(async () => {
      const errors = validate(draft, secretSet);
      const invalid = fieldOrder.find(field => errors[field]?.length);
      if (invalid) {
        setFieldErrors(errors);
        setMessages([]);
        setInvalidFocus({ field: invalid });
        return;
      }
      setPending(true);
      setMessages([]);
      setFieldErrors({});
      setInvalidFocus(undefined);
      const input: SetSsoConfigInput = {
        enabled: draft.enabled,
        issuer: draft.issuer.trim() || null,
        client_id: draft.clientId.trim() || null,
        button_label: draft.buttonLabel.trim() || null,
        ...(draft.secret ? { client_secret: draft.secret } : {}),
        ...(etag.current !== undefined ? { etag: etag.current } : {}),
      };
      try {
        const saved = await client.setSsoConfig(input);
        etag.current = saved.etag;
        setSecretSet(saved.client_secret_set ?? false);
        setDraft(draftOf(saved, ""));
        setReviewNotice(false);
        show({ tone: "success", message: "Sign-in settings saved." });
      } catch (error) {
        if (error instanceof ApiError && error.status === 412) {
          const refreshed = await refreshAfterConflict(draft.secret);
          if (!refreshed) return;
          // A54: the saved configuration itself is incomplete, so recovery starts in the drawer
          // and never resubmits; a merely changed configuration keeps the inline review notice.
          if (isInvalidSavedConfig(refreshed)) {
            setReviewNotice(false);
            setErrorConfig(refreshed);
            return;
          }
          setReviewNotice(true);
          return;
        }
        const failure = saveFailure(error);
        setMessages(failure.messages);
        setFieldErrors(failure.fields ?? {});
        setInvalidFocus(failure.invalidField ? { field: failure.invalidField } : undefined);
      }
    });
  }

  // The page supplies ready/feedback so the heading stays mounted across states.
  const form: Omit<SsoConfigFormProps, "ready" | "feedback"> = {
    draft, secretSet, pending, messages, reviewNotice, fieldErrors, invalidFocus,
    onEdit, onToggleEnabled, onSave,
    onDismissReview: () => setReviewNotice(false),
  };
  return {
    form, configState, retryConfig: () => { void load(""); },
    errorConfig, closeError, editFromError,
  };
}
