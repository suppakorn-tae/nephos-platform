// Mounts S27 over S3 after a synthetic S14 acceptance or an observed operation read.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { SnapshotCreation, type SnapshotCreationState } from "../../app/project/volumes/snapshot-creation";
import { VolumeSnapshot, type VolumeSnapshotOperations } from "../../app/project/volumes/volume-snapshot";
import { Button } from "../../components/ui/button";
import type { GetOperationInput, Ref } from "../../data/contract";
import { VolumeDetailsFixture } from "./volume-details";

type CreateInput = VolumeSnapshotOperations["createSnapshot"]["input"];

type FixtureData = {
  project: Ref;
  volume: Ref & { node: Ref; pool: Ref };
  attachedTo: Ref;
  operation: NonNullable<SnapshotCreationState["operation"]>;
  idempotencyKey: string;
  resume?: boolean;
  canCreate: boolean;
  canViewOperation: boolean;
};

declare global {
  var s27Data: FixtureData;
  var s27Actions: (CreateInput | GetOperationInput)[];
}

function Fixture({ project, volume, attachedTo, operation, idempotencyKey, resume, canCreate, canViewOperation }: FixtureData) {
  const [screen, setScreen] = useState<"details" | "review" | "operation">(resume ? "operation" : "details");
  const [name, setName] = useState("");
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => setScreen("details");
  const state: SnapshotCreationState = canViewOperation ? {
    operation, attachedOrbName: attachedTo.name, onViewOperation: input => globalThis.s27Actions.push(input),
  } : {};

  return <>
    <VolumeDetailsFixture projectName={project.name} volume={volume} attachedTo={attachedTo}
      node={volume.node} poolName={volume.pool.name} detachAction={<Button>Detach</Button>}
      snapshotAction={<Button ref={opener} disabled={!canCreate} onClick={() => {
        setName("");
        setScreen("review");
      }}>Take snapshot</Button>} />
    {screen === "review" && <VolumeSnapshot project={project.id} volume={volume} name={name}
      idempotencyKey={idempotencyKey} canCreate={canCreate} returnFocus={opener}
      onNameChange={setName} onClose={close} onCreate={input => {
        globalThis.s27Actions.push(input);
        setScreen("operation");
      }} />}
    {screen === "operation" && <SnapshotCreation state={state} returnFocus={opener} onClose={close} />}
  </>;
}

globalThis.s27Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s27Data} />);
