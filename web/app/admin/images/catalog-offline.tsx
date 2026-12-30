import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import type { CatalogRelease } from "../../../data/contract";

type CatalogOfflineProps = {
  releases: readonly Pick<CatalogRelease, "refreshed_at">[];
  installedImagesAvailable: boolean;
  refreshDenied: boolean;
  refreshPending: boolean;
  onRetry: () => void;
};

const verifiedDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});
const verifiedTime = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit", minute: "2-digit", timeZone: "UTC",
});

export function CatalogOffline({
  releases, installedImagesAvailable, refreshDenied, refreshPending, onRetry,
}: CatalogOfflineProps) {
  let latest = -Infinity;
  for (const release of releases) {
    const refreshed = Date.parse(release.refreshed_at);
    if (refreshed > latest) latest = refreshed;
  }
  const timestamp = Number.isFinite(latest) ? new Date(latest) : undefined;

  return <Alert tone="error" className="feedback-alert catalog-offline"
    action={!refreshDenied && <Button className="catalog-offline-retry" aria-disabled={refreshPending}
      onClick={onRetry}>Retry refresh</Button>}>
    Catalog refresh failed. Showing the last verified list{timestamp && <>
      {" from "}<time dateTime={timestamp.toISOString()}>
        {verifiedDate.format(timestamp)} at {verifiedTime.format(timestamp)} UTC
      </time>
    </>}.
    {installedImagesAvailable && " Installed images are still available."}
    {refreshDenied && " You don’t have permission to refresh the catalog."}
  </Alert>;
}
