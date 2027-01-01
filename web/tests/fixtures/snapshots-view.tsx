// Mounts S6 from the storage rail with owner-supplied permissions and a delete review.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { VolumeSnapshotDelete } from "../../app/project/volumes/volume-snapshot";
import type { SnapshotActions, SnapshotRow } from "../../app/project/volumes/snapshots-view";
import { SnapshotListFixture } from "./snapshot-list";

declare global {
  var s6Intents: { action: string; snapshotId: string }[];
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const [target, setTarget] = useState<SnapshotRow>();
  const [query, setQuery] = useState("");
  const [error, setError] = useState(params.has("error"));
  const [order, setOrder] = useState<"ascending" | "descending">("ascending");
  const opener = useRef<HTMLElement | null>(null);

  function actionsForRow(row: SnapshotRow): SnapshotActions {
    if (params.has("viewer")) return {};
    const actions: SnapshotActions = {
      rollback: snapshot => globalThis.s6Intents.push({ action: "rollback", snapshotId: snapshot.id }),
      "create-volume": snapshot => globalThis.s6Intents.push({ action: "create-volume", snapshotId: snapshot.id }),
      delete: (snapshot, button) => {
        opener.current = button;
        setTarget(snapshot);
      },
    };
    return alternate
      ? { "create-volume": actions["create-volume"], delete: row.workload ? actions.delete : undefined }
      : actions;
  }

  return <SnapshotListFixture enterFromRail useAlternate={alternate} projectName={alternate ? "training" : "ml"}
    actions={actionsForRow} viewProps={{
      query: { value: query, onChange: setQuery },
      sort: { order, onChange: setOrder },
      error: error ? { instruction: "Refresh to load the current snapshot list.", requestId: "s6-read-failed" } : undefined,
      onRefresh: () => setError(false),
    }}>
    {target && <VolumeSnapshotDelete project={alternate ? "project-training" : "project-ml"} snapshot={target}
      etag={target.etag} canDelete returnFocus={opener} onCancel={() => setTarget(undefined)}
      onDelete={request => globalThis.s6Intents.push({ action: "delete", snapshotId: request.snapshotId })} />}
  </SnapshotListFixture>;
}

globalThis.s6Intents = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
