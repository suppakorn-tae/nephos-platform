// Mounts A55 with the quota-defaults owner; the view renders inside the route shell.
"use client";

import { QuotaDefaultsView } from "./quota-defaults-view";
import { useQuotaDefaults } from "./use-quota-defaults";

export default function AdminQuotaDefaults() {
  const quotas = useQuotaDefaults();
  return <QuotaDefaultsView
    quotaDefaults={quotas.quotaDefaults}
    isAdmin={quotas.isAdmin}
    loading={quotas.loading}
    failure={quotas.failure}
    pending={quotas.pending}
    mutationFailure={quotas.mutationFailure}
    reviewNotice={quotas.reviewNotice}
    onSave={quotas.save}
    onRefresh={quotas.refresh}
    onDismissReview={quotas.dismissReview}
  />;
}
