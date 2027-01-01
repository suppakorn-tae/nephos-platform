// Mounts S28 over S6 after a synthetic S15 deleteSnapshot acceptance or an observed operation read.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { SnapshotDeletion, type SnapshotDeletionState } from "../../app/project/volumes/snapshot-deletion";
import { VolumeSnapshotDelete, type DeleteSnapshotRequest } from "../../app/project/volumes/volume-snapshot";
import type { GetOperationInput } from "../../data/contract";
import { SnapshotListFixture, type SnapshotRow } from "./snapshot-list";

type FixtureData = {
  project: string;
  snapshot: SnapshotRow;
  operation: NonNullable<SnapshotDeletionState["operation"]>;
  useAlternate: boolean;
  resume?: boolean;
  canDelete: boolean;
  canViewOperation: boolean;
};

declare global {
  var s28Data: FixtureData;
  var s28Actions: (DeleteSnapshotRequest | GetOperationInput)[];
}

function Fixture({ project, snapshot, operation, useAlternate, resume, canDelete, canViewOperation }: FixtureData) {
  const [screen, setScreen] = useState<"list" | "review" | "operation">(resume ? "operation" : "list");
  const opener = useRef<HTMLElement | null>(null);
  const close = () => setScreen("list");
  const state: SnapshotDeletionState = canViewOperation ? {
    operation, onViewOperation: input => globalThis.s28Actions.push(input),
  } : {};

  return <SnapshotListFixture useAlternate={useAlternate} projectName="ml" actions={{
    delete: (row, button) => {
      opener.current = button;
      setScreen("review");
    },
  }}>
    {screen === "review" && <VolumeSnapshotDelete project={project} canDelete={canDelete} returnFocus={opener}
      snapshot={{ id: snapshot.id, name: snapshot.name, volume: snapshot.volume, state: "ready" }}
      etag={snapshot.etag}
      onCancel={close}
      onDelete={request => {
        globalThis.s28Actions.push(request);
        setScreen("operation");
      }} />}
    {screen === "operation" && <SnapshotDeletion state={state} returnFocus={opener} onClose={close} />}
  </SnapshotListFixture>;
}

globalThis.s28Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s28Data} />);
