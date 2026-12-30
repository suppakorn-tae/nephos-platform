// Renders G1 and G2 with the feature's current draft, actions and feedback.
import { Input } from "../../components/ui/input.tsx";
import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import { Alert } from "../../components/feedback/alert";
import { FormField } from "../../components/forms/form-field";
import { Button } from "../../components/ui/button";
import type { LoginInput } from "../../data/contract";

type Field = keyof LoginInput;
type Action = "local" | "sso";

export type SignInFormProps = {
  draft: LoginInput;
  clusterName?: string;
  ssoLabel?: string;
  configFeedback?: ReactNode;
  pending: Action | null;
  messages: readonly string[];
  fieldErrors: Partial<Record<Field, readonly string[]>>;
  invalidFocus?: { field: Field };
  onEdit: (field: Field, value: string) => void;
  onFieldBlur: (field: Field) => void;
  onSubmit: (action: Action) => void;
};

export function SignInForm({
  draft, clusterName, ssoLabel, configFeedback, pending, messages, fieldErrors, invalidFocus,
  onEdit, onFieldBlur, onSubmit,
}: SignInFormProps) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const visibilityLabel = revealed ? "Hide password" : "Show password";

  useEffect(() => {
    if (invalidFocus) document.getElementById(`${id}-${invalidFocus.field}`)?.focus();
  }, [id, invalidFocus]);

  return <>
    <div className="sign-in-brand">
      <img className="brand-light" src="/nephos-light.svg" width="240" height="54" alt="Nephos" />
      <img className="brand-dark" src="/nephos.svg" width="240" height="54" alt="Nephos" />
    </div>
    <section className="sign-in-card" aria-labelledby={`${id}-title`}>
      <header>
        <h1 id={`${id}-title`}>Sign in to Nephos</h1>
        {clusterName && <p className="sign-in-cluster">cluster {clusterName}</p>}
        {configFeedback}
      </header>
      <form method="post" noValidate onSubmit={event => {
        event.preventDefault();
        setRevealed(false);
        onSubmit("local");
      }}>
        {messages.length > 0 && <Alert tone="error">
          {messages.length === 1 ? messages[0] : <ul>
            {messages.map((message, index) => <li key={index}>{message}</li>)}
          </ul>}
        </Alert>}
        <FormField id={`${id}-username`} label="Username" messages={fieldErrors.username}>
          {control => <Input {...control} name="username" autoComplete="username" autoCapitalize="none"
            spellCheck={false} required readOnly={pending !== null} value={draft.username}
            onChange={event => onEdit("username", event.target.value)}
            onBlur={() => onFieldBlur("username")} />}
        </FormField>
        <FormField id={`${id}-password`} label="Password" messages={fieldErrors.password}>
          {control => <div className="sign-in-password">
            <Input {...control} name="password" type={revealed ? "text" : "password"}
              autoComplete="current-password" required readOnly={pending !== null} value={draft.password}
              onChange={event => onEdit("password", event.target.value)}
              onBlur={() => onFieldBlur("password")} />
            <Button className="sign-in-visibility" aria-label={visibilityLabel} title={visibilityLabel}
              aria-controls={control.id} onClick={() => setRevealed(value => !value)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.5" aria-hidden="true">
                <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
                <circle cx="12" cy="12" r="3" />
                {revealed && <path d="M3 3l18 18" />}
              </svg>
            </Button>
          </div>}
        </FormField>
        <Button variant="primary" type="submit" pending={pending === "local"} pendingLabel="Signing in…"
          aria-disabled={pending === "sso"}>Sign in</Button>
      </form>
      {ssoLabel && <>
        <p className="sign-in-divider">or</p>
        <Button pending={pending === "sso"} pendingLabel="Opening SSO…" aria-disabled={pending === "local"}
          onClick={() => {
            setRevealed(false);
            onSubmit("sso");
          }}>{ssoLabel}</Button>
      </>}
    </section>
    <p className="sign-in-help">Forgot your password? Ask an admin to reset it.</p>
  </>;
}
