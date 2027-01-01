// Mounts S26 over S3 with a synthetic acceptance or a resumed operation.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { GrowthProgress, type GrowthProgressState } from "../../app/project/volumes/growth-progress";
import { Button } from "../../components/ui/button";
import type { GetOperationInput, Ref } from "../../data/contract";
import { VolumeDetailsFixture } from "./volume-details";

type FixtureData = {
  volume: Ref;
  operation: NonNullable<GrowthProgressState["operation"]>;
  requestedSizeGiB?: number;
  resume?: boolean;
  canGrow: boolean;
  canViewOperation: boolean;
};

declare global {
  var s26Data: FixtureData;
  var s26Views: GetOperationInput[];
}

function Fixture({ volume, operation, requestedSizeGiB, resume, canGrow, canViewOperation }: FixtureData) {
  const [open, setOpen] = useState(resume ?? false);
  const opener = useRef<HTMLButtonElement>(null);
  const state: GrowthProgressState = canViewOperation ? {
    operation, requestedSizeGiB, onViewOperation: input => globalThis.s26Views.push(input),
  } : {};

  return <VolumeDetailsFixture projectName="ml" volume={volume} poolName="nvme-thin"
    attachedTo={{ id: "orb-train-3", name: "train-3" }} node={{ id: "node-forge-1", name: "forge-1" }}
    detachAction={<Button>Detach</Button>} snapshotAction={<Button>Take snapshot</Button>}
    growAction={<Button ref={opener} disabled={!canGrow} onClick={() => setOpen(true)}>Grow</Button>}>
    {open && <GrowthProgress state={state} returnFocus={opener} onClose={() => setOpen(false)} />}
  </VolumeDetailsFixture>;
}

globalThis.s26Views = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s26Data} />);
