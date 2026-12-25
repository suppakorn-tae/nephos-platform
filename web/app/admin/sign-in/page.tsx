// Mounts A13 with the admin sign-in configuration feature owner.
"use client";

import { ErrorState } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { SsoConfigForm } from "./sso-config-form";
import { useSsoConfig } from "./use-sso-config";
import "./sso-config.css";

export default function AdminSignIn() {
  const { form, configState, retryConfig } = useSsoConfig();
  // The header and its heading stay mounted so every state keeps the page landmark.
  const feedback = configState.kind === "error" ? <ErrorState
    title="Couldn’t load sign-in settings."
    instruction="Retry to read the current SSO configuration."
    requestId={configState.requestId}
    action={<Button onClick={retryConfig}>Retry</Button>}
  /> : configState.kind === "loading"
    ? <p className="sso-config-loading" role="status">Loading sign-in settings…</p>
    : undefined;

  return <RouteShell className="sso-config-shell">
    <SsoConfigForm {...form} ready={configState.kind === "ready"} feedback={feedback} />
  </RouteShell>;
}
