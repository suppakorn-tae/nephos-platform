// Mounts S16 from S6 with a test owner that records intents and supplies render states.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { VolumeCreation } from "../../app/project/volumes/volume-creation";
import { VolumeFromSnapshot, type VolumeFromSnapshotIntent } from "../../app/project/volumes/volume-from-snapshot";
import type { CreateVolumeFailure } from "../../app/project/volumes/create-volume";
import type { CreateResult, GetOperationInput } from "../../data/contract";
import { SnapshotListFixture, type SnapshotRow } from "./snapshot-list";

declare global {
  var s16Intents: VolumeFromSnapshotIntent[];
  var s16OperationIntents: GetOperationInput[];
}

const reference = {
  projectId: "project-ml", projectName: "ml", name: "dev-1-recovery",
  placement: { sizeGib: 20, node: { id: "node-forge-1", name: "forge-1" }, pool: { id: "pool-nvme", name: "nvme-thin" } },
};
const alternate = {
  projectId: "project-archive", projectName: "archive", name: "train-recovery",
  placement: { sizeGib: 160, node: { id: "node-atlas", name: "atlas" }, pool: { id: "pool-ssd", name: "ssd-thin" } },
};

function Fixture() {
  const params = new URLSearchParams(location.search);
  const isAlternate = params.has("alternate");
  const data = isAlternate ? alternate : reference;
  const [target, setTarget] = useState<SnapshotRow>();
  // Local row selection keeps the S16 consumer spec's checkboxes usable and checked.
  const [selected, setSelected] = useState(new Set<string>());
  const [name, setName] = useState(data.name);
  const [failure, setFailure] = useState<CreateVolumeFailure>();
  const [pending, setPending] = useState(false);
  const [accepted, setAccepted] = useState<CreateResult>();
  const opener = useRef<HTMLButtonElement>(null);

  function submit(intent: VolumeFromSnapshotIntent) {
    globalThis.s16Intents.push(intent);
    if (params.has("accept")) {
      const volume = { id: "created-volume", name: intent.body.name, attachment: "detached" };
      setAccepted({ resource: volume, operation: {
        id: "operation-copy", kind: "volume.create", state: "running", project_id: intent.projectId,
        target: { type: "volume", id: volume.id, name: volume.name }, created_at: "2026-12-02T17:00:00Z",
        created_by: { kind: "account", id: "account-tae", name: "Tae" },
        steps: [{ seq: 1, name: "Copy snapshot to a new volume", state: "running" }],
      } });
      setTarget(undefined);
    } else if (params.has("reject") && !failure) {
      setFailure({ instruction: "The pool is full. Free space before trying again.", requestId: "copy-422" });
    } else {
      setFailure(undefined);
      setPending(true);
    }
  }

  return <SnapshotListFixture useAlternate={isAlternate} projectName={data.projectName}
    selection={{ ids: selected, onChange: (ids, isSelected) => setSelected(previous => {
      const next = new Set(previous);
      for (const id of ids) if (isSelected) next.add(id); else next.delete(id);
      return next;
    }) }} actions={{
    "create-volume": (row, button) => {
      opener.current = button;
      setTarget(row);
      setName(data.name);
      setPending(false);
      setFailure(undefined);
    },
  }}>
    {target && <VolumeFromSnapshot projectId={data.projectId} name={name}
      snapshot={{ id: target.id, name: target.name, volume: target.volume, state: params.has("creating") ? "creating" : "ready" }}
      placement={params.has("unavailable") ? null : data.placement} canCreate={!params.has("viewer")}
      idempotencyKey={`copy-${target.id}`} pending={pending} failure={failure} returnFocus={opener}
      onNameChange={setName} onCreate={submit} onClose={() => setTarget(undefined)} />}
    {accepted && <VolumeCreation returnFocus={opener} onClose={() => setAccepted(undefined)} state={{
      operation: accepted.operation, node: data.placement.node,
      onViewOperation: input => globalThis.s16OperationIntents.push(input),
    }} />}
  </SnapshotListFixture>;
}

globalThis.s16Intents = [];
globalThis.s16OperationIntents = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
