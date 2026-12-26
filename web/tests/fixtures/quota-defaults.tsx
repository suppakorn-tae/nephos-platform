// Mounts the A55 default quotas form with synthetic reads and records owner callbacks.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { QuotaDefaultsView } from "../../app/admin/quota-defaults/quota-defaults-view";
import type {
  QuotaDraft, QuotaMutationFailure, QuotaReadFailure,
} from "../../app/admin/quota-defaults/quota-defaults-view";
import type { QuotaDefaults } from "../../data/contract";

type RecordedEvent =
  | { event: "save"; draft: QuotaDraft }
  | { event: "refresh" }
  | { event: "dismissReview" };

declare global {
  interface Window {
    quotaDefaultsFixture: { quotaDefaults?: QuotaDefaults; isAdmin: boolean };
    quotaDefaultsEvents: RecordedEvent[];
    quotaDefaultsControl: {
      setMutation: (state: { pending?: boolean; failure?: QuotaMutationFailure }) => void;
      setRead: (state: {
        loading?: boolean; failure?: QuotaReadFailure | null; reviewNotice?: boolean;
      }) => void;
    };
  }
}

function QuotaDefaults() {
  const initial = window.quotaDefaultsFixture;
  const [read, setRead] = useState<{
    loading: boolean; failure: QuotaReadFailure | null; reviewNotice: boolean;
  }>({ loading: false, failure: null, reviewNotice: false });
  const [mutation, setMutation] = useState<{ pending: boolean; failure: QuotaMutationFailure }>(
    { pending: false, failure: null });
  window.quotaDefaultsControl = {
    setMutation: state => setMutation(previous => ({ ...previous, ...state })),
    setRead: state => setRead(previous => ({ ...previous, ...state })),
  };

  const record = (event: RecordedEvent) => { window.quotaDefaultsEvents.push(event); };

  return <QuotaDefaultsView
    quotaDefaults={initial.quotaDefaults}
    isAdmin={initial.isAdmin}
    loading={read.loading}
    failure={read.failure}
    pending={mutation.pending}
    mutationFailure={mutation.failure}
    reviewNotice={read.reviewNotice}
    onSave={draft => record({ event: "save", draft })}
    onRefresh={() => record({ event: "refresh" })}
    onDismissReview={() => { setRead(previous => ({ ...previous, reviewNotice: false })); record({ event: "dismissReview" }); }}
  />;
}

window.quotaDefaultsEvents = window.quotaDefaultsEvents ?? [];
createRoot(document.getElementById("fixture")!).render(<QuotaDefaults />);
