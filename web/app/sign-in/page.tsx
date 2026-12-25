// Mounts G1 with the public sign-in feature owner.
"use client";

import { ErrorState } from "../../components/feedback/read-state";
import { RouteShell } from "../../components/route-shell";
import { Button } from "../../components/ui/button";
import { SignInForm } from "./sign-in-form";
import { useSignIn } from "./use-sign-in";
import "./sign-in.css";

export default function SignIn() {
  const { form, configState, retryConfig } = useSignIn();
  const configFeedback = configState.kind === "error" ? <ErrorState
    title="Couldn’t load sign-in options."
    instruction="Sign in with a local account or retry."
    requestId={configState.requestId}
    action={<Button onClick={retryConfig}>Retry</Button>}
  /> : configState.kind === "loading"
    ? <p className="sign-in-cluster" role="status">Loading sign-in options…</p>
    : null;

  return <RouteShell scope="public" className="sign-in-shell">
    <SignInForm {...form} configFeedback={configFeedback} />
  </RouteShell>;
}
