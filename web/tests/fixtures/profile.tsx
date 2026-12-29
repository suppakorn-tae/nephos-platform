// Mounts the G14 profile view with synthetic reads and records owner callbacks.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ProfileView } from "../../app/account/profile/profile-view";
import type {
  ProfileDetailsDraft, ProfileDetailsField, ProfileInvalidFocus, ProfilePasswordField,
  ProfilePasswordDraft, ProfileReadFailure,
} from "../../app/account/profile/profile-view";
import type { Me } from "../../data/contract";

type RecordedEvent =
  | { event: "edit"; field: ProfileDetailsField; value: string }
  | { event: "save"; draft: ProfileDetailsDraft }
  | { event: "editPassword"; field: ProfilePasswordField }
  | { event: "changePassword"; draft: ProfilePasswordDraft }
  | { event: "refresh" }
  | { event: "dismissReview" };

type ControlState = {
  loading?: boolean;
  failure?: ProfileReadFailure | null;
  savePending?: boolean;
  passwordPending?: boolean;
  reviewNotice?: boolean;
  detailsErrors?: Partial<Record<ProfileDetailsField, readonly string[]>>;
  detailsMessages?: readonly string[];
  passwordErrors?: Partial<Record<ProfilePasswordField, readonly string[]>>;
  passwordMessages?: readonly string[];
  invalidFocus?: ProfileInvalidFocus | null;
};

declare global {
  interface Window {
    profileFixture: { me: Me; draft?: Partial<ProfileDetailsDraft>; passwordDraft?: Partial<ProfilePasswordDraft> };
    profileEvents: RecordedEvent[];
    profileControl: { set: (state: ControlState) => void };
  }
}

// The harness plays the owner: it keeps the drafts and exposes the owner-side states.
function Profile() {
  const initial = window.profileFixture;
  const [draft, setDraft] = useState<ProfileDetailsDraft>({
    email: initial.me.account.email ?? "",
    timeZone: initial.me.account.time_zone ?? "UTC",
    ...initial.draft,
  });
  const [passwordDraft, setPasswordDraft] = useState<ProfilePasswordDraft>({
    current: "", next: "", confirm: "", ...initial.passwordDraft,
  });
  const [state, setState] = useState<Required<ControlState>>({
    loading: false, failure: null, savePending: false, passwordPending: false, reviewNotice: false,
    detailsErrors: {}, detailsMessages: [], passwordErrors: {}, passwordMessages: [], invalidFocus: null,
  });
  window.profileControl = { set: partial => setState(previous => ({ ...previous, ...partial })) };

  return <ProfileView
    me={initial.me}
    loading={state.loading}
    failure={state.failure}
    draft={draft}
    detailsErrors={state.detailsErrors}
    detailsMessages={state.detailsMessages}
    savePending={state.savePending}
    reviewNotice={state.reviewNotice}
    passwordMode={{ kind: "change", allowed: initial.me.account.kind === "local" }}
    passwordDraft={passwordDraft}
    passwordErrors={state.passwordErrors}
    passwordMessages={state.passwordMessages}
    passwordPending={state.passwordPending}
    invalidFocus={state.invalidFocus}
    onEdit={(field, value) => {
      setDraft(previous => ({ ...previous, [field]: value }));
      window.profileEvents.push({ event: "edit", field, value });
    }}
    onSave={() => window.profileEvents.push({ event: "save", draft })}
    onEditPassword={(field, value) => {
      setPasswordDraft(previous => ({ ...previous, [field]: value }));
      window.profileEvents.push({ event: "editPassword", field });
    }}
    onChangePassword={() => window.profileEvents.push({ event: "changePassword", draft: passwordDraft })}
    onOpenPasswordSetup={() => {}}
    onCancelPassword={() => {
      setPasswordDraft({ current: "", next: "", confirm: "" });
      setState(previous => ({ ...previous, passwordErrors: {}, passwordMessages: [], invalidFocus: null }));
    }}
    onRefresh={() => window.profileEvents.push({ event: "refresh" })}
    onDismissReview={() => {
      setState(previous => ({ ...previous, reviewNotice: false }));
      window.profileEvents.push({ event: "dismissReview" });
    }}
  />;
}

window.profileEvents = window.profileEvents ?? [];
createRoot(document.getElementById("fixture")!).render(<Profile />);
