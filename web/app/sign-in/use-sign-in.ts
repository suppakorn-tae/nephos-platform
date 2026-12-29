// Owns the public auth configuration read, sign-in draft and user-initiated navigation.
import { useEffect, useRef, useState } from "react";
import { createSubmitGuard } from "../../components/forms/submit-guard";
import { mapProblem } from "../../components/forms/validation";
import { ApiError, createClient, startOidcUrl } from "../../data/client";
import type { GetAuthConfigOutput, LoginInput } from "../../data/contract";
import { signInDestination } from "./return-destination";
import type { SignInFormProps } from "./sign-in-form";

const emptyDraft: LoginInput = { username: "", password: "" };
const client = createClient();

type Field = keyof LoginInput;
type Feedback = { kind: "credentials" } | { kind: "form"; messages: readonly string[] };
type Failure = {
  feedback: Feedback;
  fields?: SignInFormProps["fieldErrors"];
  invalidField?: Field;
};
type ConfigState = { kind: "loading" } | { kind: "ready"; config: GetAuthConfigOutput }
  | { kind: "error"; requestId?: string };

function missingField(field: Field, value: string) {
  if (value) return [];
  return [field === "username" ? "Enter a username." : "Enter a password."];
}

function loginFailure(error: unknown, password: string): Failure {
  const status = error instanceof ApiError ? error.status : undefined;
  const retry = "Couldn’t sign in. Try again.";
  if (status === 400 || status === 422) {
    const { fieldErrors, formErrors } = mapProblem(error, ["/username", "/password"], retry);
    // Problem details must not expose the submitted password.
    const safe = (message: string) => password && message.includes(password) ? retry : message;
    const username = fieldErrors.get("/username")?.map(safe);
    const passwordErrors = fieldErrors.get("/password")?.map(safe);
    return {
      fields: { username, password: passwordErrors },
      feedback: { kind: "form", messages: formErrors.map(safe) },
      invalidField: username?.length ? "username" : passwordErrors?.length ? "password" : undefined,
    };
  }
  let message = retry;
  if (status === 401) return { feedback: { kind: "credentials" }, invalidField: "password" };
  if (status === 429) message = "Too many sign-in attempts. Wait a moment and try again.";
  if (status === 503) message = "Sign-in is temporarily unavailable. Try again shortly.";
  return { feedback: { kind: "form", messages: [message] } };
}

export function useSignIn() {
  const [configState, setConfigState] = useState<ConfigState>({ kind: "loading" });
  const [configAttempt, setConfigAttempt] = useState(0);
  const [draft, setDraft] = useState(emptyDraft);
  const [feedback, setFeedback] = useState<Feedback>();
  const [fieldErrors, setFieldErrors] = useState<SignInFormProps["fieldErrors"]>({});
  const [invalidFocus, setInvalidFocus] = useState<SignInFormProps["invalidFocus"]>();
  const [pending, setPending] = useState<SignInFormProps["pending"]>(null);
  const navigating = useRef(false);
  const [submit] = useState(() => createSubmitGuard(active => {
    if (!active && !navigating.current) setPending(null);
  }));
  const config = configState.kind === "ready" ? configState.config : undefined;

  useEffect(() => {
    const controller = new AbortController();
    client.getAuthConfig(controller.signal).then(
      config => {
        if (!controller.signal.aborted) setConfigState({ kind: "ready", config });
      },
      error => {
        if (!controller.signal.aborted) setConfigState({
          kind: "error", requestId: error instanceof ApiError ? error.requestId : undefined,
        });
      },
    );
    return () => controller.abort();
  }, [configAttempt]);

  useEffect(() => {
    // Back from the provider can restore the cached page with its old pending state.
    function restorePage(event: PageTransitionEvent) {
      if (event.persisted && navigating.current) {
        navigating.current = false;
        setPending(null);
      }
    }
    window.addEventListener("pageshow", restorePage);
    return () => window.removeEventListener("pageshow", restorePage);
  }, []);

  function onEdit(field: Field, value: string) {
    setDraft(previous => ({ ...previous, [field]: value }));
    setFieldErrors(previous => previous[field] ? { ...previous, [field]: missingField(field, value) } : previous);
    setFeedback(undefined);
    setInvalidFocus(undefined);
  }

  function onFieldBlur(field: Field) {
    // Keep server feedback for an unchanged value.
    setFieldErrors(previous => previous[field]?.length ? previous : {
      ...previous, [field]: missingField(field, draft[field]),
    });
  }

  function onSubmit(action: NonNullable<SignInFormProps["pending"]>) {
    if (navigating.current || (action === "sso" && !config?.sso.enabled)) return;
    void submit(async () => {
      if (action === "local" && (!draft.username || !draft.password)) {
        setFieldErrors({
          username: missingField("username", draft.username), password: missingField("password", draft.password),
        });
        setFeedback(undefined);
        setInvalidFocus({ field: draft.username ? "password" : "username" });
        return;
      }
      setPending(action);
      setFeedback(undefined);
      setFieldErrors({});
      setInvalidFocus(undefined);
      try {
        const destination = signInDestination(window.location);
        if (action === "sso") {
          // The provider navigates directly to the API callback, which sets the session and redirects.
          navigating.current = true;
          window.location.assign(startOidcUrl({ return_to: destination }));
          setDraft(previous => ({ ...previous, password: "" }));
          return;
        }
        await client.login(draft);
        navigating.current = true;
        window.location.replace(destination);
        setDraft(emptyDraft);
      } catch (error) {
        navigating.current = false;
        const failure: Failure = action === "local" ? loginFailure(error, draft.password) : {
          feedback: { kind: "form", messages: ["Couldn’t open SSO. Use your local account or try again."] },
        };
        setDraft(previous => ({ ...previous, password: "" }));
        setFeedback(failure.feedback);
        setFieldErrors(failure.fields ?? {});
        setInvalidFocus(failure.invalidField ? { field: failure.invalidField } : undefined);
      }
    });
  }

  const rejectedCredentials = feedback?.kind === "credentials";
  const form: SignInFormProps = {
    draft, clusterName: config?.cluster_name,
    ssoLabel: config?.sso.enabled ? config.sso.button_label?.trim() || "Sign in with SSO" : undefined,
    pending,
    messages: rejectedCredentials ? ["Wrong username or password."] : feedback?.messages ?? [],
    fieldErrors: rejectedCredentials ? { password: ["Try again, or ask an admin to reset it."] } : fieldErrors,
    invalidFocus, onEdit, onFieldBlur, onSubmit,
  };
  function retryConfig() {
    setConfigState({ kind: "loading" });
    setConfigAttempt(attempt => attempt + 1);
  }
  return { form, configState, retryConfig };
}
