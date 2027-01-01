// Mounts S15 from the S6 snapshot row Delete action with a test-only owner.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  VolumeSnapshotDelete, type DeleteSnapshotRequest, type VolumeSnapshotDeleteProps,
} from "../../app/project/volumes/volume-snapshot";
import { SnapshotListFixture, type SnapshotRow } from "./snapshot-list";

declare global {
  var s15Intents: DeleteSnapshotRequest[];
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const canDelete = !params.has("viewer");
  const [target, setTarget] = useState<SnapshotRow | undefined>();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<VolumeSnapshotDeleteProps["failure"]>();
  const opener = useRef<HTMLElement | null>(null);

  function submit(request: DeleteSnapshotRequest) {
    globalThis.s15Intents.push(request);
    if (params.has("fail")) {
      setPending(true);
      setFailure({
        message: "This snapshot is still referenced by an open restore point.",
        requestId: "snapshot-409",
      });
    }
  }

  return <SnapshotListFixture useAlternate={params.has("alternate")} actions={{
    delete: (row, button) => {
      opener.current = button;
      setPending(false);
      setFailure(undefined);
      setTarget(row);
    },
  }}>
    {target && <VolumeSnapshotDelete project="project-ml" canDelete={canDelete} pending={pending}
      failure={failure} returnFocus={opener}
      snapshot={{ id: target.id, name: target.name, volume: target.volume, state: "ready" }}
      etag={params.has("stale") ? undefined : target.etag}
      onCancel={() => { setTarget(undefined); setPending(false); }}
      onDelete={submit} />}
  </SnapshotListFixture>;
}

globalThis.s15Intents = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
