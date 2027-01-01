// Mounts S13 from the S3 volume details actions with a test owner for the detachVolume intent.
import { Camera } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { VolumeDetach, type VolumeDetachProps } from "../../app/project/volumes/volume-detach";
import { Button } from "../../components/ui/button";
import { VolumeDetailsFixture } from "./volume-details";

type FixtureData = Omit<VolumeDetachProps, "returnFocus" | "onDetach" | "onCancel" | "pending" | "failure"> & {
  projectName: string;
  canDetach: boolean;
  pending?: boolean;
  /** The owner review copy when the write is rejected, such as a stale If-Match. */
  reject?: string;
};

declare global {
  var s13Data: FixtureData;
  var s13Actions: unknown[][];
}

function Fixture({ projectName, canDetach, pending, reject, ...detach }: FixtureData) {
  const { project, volume, attachedTo, node } = detach;
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string>();
  const opener = useRef<HTMLElement>(null);
  const record = (action: string, input: unknown) => globalThis.s13Actions.push([action, input]);

  return <VolumeDetailsFixture projectName={projectName} volume={volume} attachedTo={attachedTo} node={node}
    poolName="nvme-thin"
    detachAction={<Button onClick={event => {
      opener.current = event.currentTarget;
      record("open", { project, volume: volume.id });
      setOpen(true);
    }}>Detach</Button>}
    snapshotAction={<Button><Camera size={14} aria-hidden="true" />Take snapshot</Button>}>
      {open && <VolumeDetach {...detach} pending={pending} returnFocus={opener} failure={failure}
        onDetach={canDetach ? request => {
          record("detachVolume", request);
          if (reject) setFailure(reject);
          else setOpen(false);
        } : undefined}
        onCancel={target => {
          record("cancel", target);
          setOpen(false);
          setFailure(undefined);
        }} />}
  </VolumeDetailsFixture>;
}

globalThis.s13Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s13Data} />);
