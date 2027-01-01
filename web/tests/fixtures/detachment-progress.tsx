// Mounts S25 over S3 after synthetic S13 acceptance or an observed operation read.
import { Camera } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { DetachmentProgress, type DetachmentProgressState } from "../../app/project/volumes/detachment-progress";
import { VolumeDetach, type DetachVolumeRequest } from "../../app/project/volumes/volume-detach";
import { Button } from "../../components/ui/button";
import type { GetOperationInput, Ref } from "../../data/contract";
import { VolumeDetailsFixture } from "./volume-details";

type FixtureData = {
  project: string;
  projectName: string;
  volume: Ref;
  attachedTo: Ref;
  node: Ref;
  poolName: string;
  operation?: DetachmentProgressState["operation"];
  resume?: boolean;
};

declare global {
  var s25Data: FixtureData;
  var s25Detaches: DetachVolumeRequest[];
  var s25Views: GetOperationInput[];
}

function Fixture({ project, projectName, volume, attachedTo, node, poolName, operation, resume }: FixtureData) {
  const [screen, setScreen] = useState(resume ? "progress" : "details");
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => setScreen("details");

  return <VolumeDetailsFixture projectName={projectName} volume={volume} attachedTo={attachedTo} node={node}
    poolName={poolName}
    detachAction={<Button ref={opener} onClick={() => setScreen("confirm")}>Detach</Button>}
    snapshotAction={<Button><Camera size={14} aria-hidden="true" />Take snapshot</Button>}>
    {screen === "confirm" && <VolumeDetach project={project} volume={volume} attachedTo={attachedTo} node={node}
      ifMatch={'"volume-v1"'} idempotencyKey="s25-test-key" returnFocus={opener} onCancel={close}
      onDetach={intent => {
        globalThis.s25Detaches.push(intent);
        setScreen("progress");
      }} />}
    {screen === "progress" && <DetachmentProgress returnFocus={opener} onClose={close}
      state={operation ? { operation, node, onViewOperation: input => globalThis.s25Views.push(input) } : {}} />}
  </VolumeDetailsFixture>;
}

globalThis.s25Detaches = [];
globalThis.s25Views = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s25Data} />);
