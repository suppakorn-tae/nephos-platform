// Renders the A13 sign-in configuration draft, validation and review feedback.
import { Input } from "../../../components/ui/input.tsx";
import { useEffect, useId } from "react";
import type { ReactNode } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";

export type SsoTextField = "issuer" | "clientId" | "secret" | "buttonLabel";
export type SsoDraft = {
  enabled: boolean;
  issuer: string;
  clientId: string;
  secret: string;
  buttonLabel: string;
};
export type SsoConfigFormProps = {
  draft: SsoDraft;
  secretSet: boolean;
  ready: boolean;
  feedback?: ReactNode;
  pending: boolean;
  messages: readonly string[];
  reviewNotice: boolean;
  fieldErrors: Partial<Record<SsoTextField, readonly string[]>>;
  invalidFocus?: { field: SsoTextField };
  onEdit: (field: SsoTextField, value: string) => void;
  onToggleEnabled: (enabled: boolean) => void;
  onSave: () => void;
  onDismissReview: () => void;
};

const previewLabelFallback = "Sign in with SSO";

export function SsoConfigForm({
  draft, secretSet, ready, feedback, pending, messages, reviewNotice, fieldErrors, invalidFocus,
  onEdit, onToggleEnabled, onSave, onDismissReview,
}: SsoConfigFormProps) {
  const id = useId();

  useEffect(() => {
    if (invalidFocus) document.getElementById(`${id}-${invalidFocus.field}`)?.focus();
  }, [id, invalidFocus]);

  return <div className="sso-config">
    <header className="sso-config-header">
      <div>
        <h1>Sign-in</h1>
        <p className="sso-config-subtitle">Local accounts always work. SSO adds another way to sign in.</p>
      </div>
      <Button variant="primary" pending={pending} pendingLabel="Saving…" aria-disabled={!ready}
        onClick={onSave}>Save</Button>
    </header>
    {reviewNotice && <Alert tone="warning" action={<Button onClick={onDismissReview}>Dismiss</Button>}>
      <strong>The sign-in settings changed since you loaded this page.</strong> Review the refreshed values,
      then save again to keep your edits.
    </Alert>}
    {messages.length > 0 && <Alert tone="error">
      {messages.length === 1 ? messages[0] : <ul>
        {messages.map((message, index) => <li key={index}>{message}</li>)}
      </ul>}
    </Alert>}
    {feedback ?? (<div className="sso-config-columns">
      <div className="sso-config-column">
        <section className="sso-panel" aria-labelledby={`${id}-local`}>
          <h2 id={`${id}-local`}>Local accounts</h2>
          <p className="sso-toggle-row">
            <input className="sso-switch" type="checkbox" role="switch" checked readOnly disabled
              aria-label="Local accounts" />
            <span>Always on: the way in when SSO is down</span>
          </p>
        </section>
        <section className="sso-panel" aria-labelledby={`${id}-sso`}>
          <div className="sso-panel-header">
            <h2 id={`${id}-sso`}>Single sign-on (OIDC)</h2>
            <span className="sso-panel-note">Any OpenID Connect provider</span>
            <input className="sso-switch sso-switch-end" type="checkbox" role="switch"
              aria-label="Enable single sign-on" checked={draft.enabled} readOnly={pending}
              onChange={event => onToggleEnabled(event.target.checked)} />
          </div>
          <form noValidate onSubmit={event => {
            event.preventDefault();
            onSave();
          }}>
            <FormField id={`${id}-issuer`} label="Issuer URL" messages={fieldErrors.issuer}>
              {control => <Input {...control} data-font="code" name="issuer" autoComplete="off" spellCheck={false}
                readOnly={pending} value={draft.issuer}
                onChange={event => onEdit("issuer", event.target.value)} />}
            </FormField>
            <FormField id={`${id}-clientId`} label="Client ID" messages={fieldErrors.clientId}>
              {control => <Input {...control} data-font="code" name="client_id" autoComplete="off" spellCheck={false}
                readOnly={pending} value={draft.clientId}
                onChange={event => onEdit("clientId", event.target.value)} />}
            </FormField>
            <FormField id={`${id}-secret`} label="Client secret"
              hint="Stored encrypted. Leave as is to keep it." messages={fieldErrors.secret}>
              {control => <Input {...control} name="client_secret" type="password" autoComplete="new-password"
                placeholder={secretSet ? "••••••••••••••••" : undefined} readOnly={pending} value={draft.secret}
                onChange={event => onEdit("secret", event.target.value)} />}
            </FormField>
            <FormField id={`${id}-buttonLabel`} label="Button label" messages={fieldErrors.buttonLabel}>
              {control => <Input {...control} name="button_label" autoComplete="off"
                readOnly={pending} value={draft.buttonLabel}
                onChange={event => onEdit("buttonLabel", event.target.value)} />}
            </FormField>
          </form>
        </section>
      </div>
      <div className="sso-config-column">
        <Alert tone="info">
          <strong>Roles stay in Nephos.</strong> Nephos doesn’t read groups from the provider.
          Add SSO users on each project’s Members page.
        </Alert>
        <section className="sso-panel sso-preview" aria-labelledby={`${id}-preview`}>
          <div className="sso-panel-header">
            <h2 id={`${id}-preview`}>Preview</h2>
            <span className="sso-panel-note">What users see</span>
          </div>
          {/* The preview mirrors the public sign-in page; inert keeps it out of focus and screen readers. */}
          <div className="sso-preview-body" inert>
            <div className="sso-preview-brand">
              <img className="brand-light" src="/nephos-light.svg" width="240" height="54" alt="" />
              <img className="brand-dark" src="/nephos.svg" width="240" height="54" alt="" />
            </div>
            <FormField id={`${id}-preview-username`} label="Username" messages={[]}>
              {control => <Input {...control} tabIndex={-1} readOnly value="" />}
            </FormField>
            <FormField id={`${id}-preview-password`} label="Password" messages={[]}>
              {control => <Input {...control} tabIndex={-1} type="password" readOnly value="" />}
            </FormField>
            <Button variant="primary" className="sso-preview-action">Sign in</Button>
            {draft.enabled && <>
              <p className="sso-preview-divider">or</p>
              <Button className="sso-preview-action">{draft.buttonLabel.trim() || previewLabelFallback}</Button>
            </>}
          </div>
        </section>
      </div>
    </div>)}
  </div>;
}
