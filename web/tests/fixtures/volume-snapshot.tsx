// Mounts S14 from the S3 Take snapshot action with a test-only owner.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { VolumeSnapshot, type VolumeSnapshotOperations, type VolumeSnapshotProps } from "../../app/project/volumes/volume-snapshot";
import { Button } from "../../components/ui/button";
import { VolumeDetailsFixture } from "./volume-details";
import "./volume-snapshot.css";

type CreateSnapshotInput = VolumeSnapshotOperations["createSnapshot"]["input"];

declare global {
  var s14Intents: CreateSnapshotInput[];
}

const reference = {
  project: "project-ml", projectName: "ml", name: "before-training",
  volume: {
    id: "volume-train-data", name: "train-data",
    node: { id: "node-forge-1", name: "forge-1" }, pool: { id: "pool-nvme", name: "nvme-thin" },
  },
  attachedTo: { id: "orb-train-3", name: "train-3" },
};
const alternate = {
  project: "project-recovery", projectName: "rescue", name: "before-restore",
  volume: {
    id: "volume-archive", name: "archive-data",
    node: { id: "node-recovery", name: "recovery-2" }, pool: { id: "pool-archive", name: "archive-pool" },
  },
  attachedTo: { id: "orb-restore", name: "restore-1" },
};

function ThroughputFixture() {
  return <div className="s14-throughput" aria-hidden="true">
    <div className="s14-throughput-axis">{[400, 300, 200, 100, 0].map(value => <span key={value}>{value}</span>)}</div>
    <div className="s14-throughput-plot"><i /><i /></div>
    <div className="s14-throughput-time"><span>18:00</span><span>18 Dec</span><span>06:00</span><span>12:00</span></div>
    <div className="s14-throughput-legend"><span>read</span><span>write</span></div>
  </div>;
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const data = params.has("alternate") ? alternate : reference;
  const [canCreate, setCanCreate] = useState(!params.has("viewer"));
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(data.name);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<VolumeSnapshotProps["failure"]>();
  const opener = useRef<HTMLElement>(null);

  function submit(input: CreateSnapshotInput) {
    globalThis.s14Intents.push(input);
    if (params.has("deny")) {
      setCanCreate(false);
      setFailure({ instruction: "Your project permissions changed. Ask a project owner for access.", requestId: "snapshot-403" });
    } else if (params.has("conflict") && globalThis.s14Intents.length === 1) {
      setFailure({ instruction: "A snapshot with this name already exists. Choose another name.", requestId: "snapshot-409" });
    } else {
      setPending(true);
      setFailure(undefined);
    }
  }

  return <VolumeDetailsFixture className="s14-fixture" projectName={data.projectName}
    volume={data.volume} attachedTo={data.attachedTo} node={data.volume.node} poolName={data.volume.pool.name}
    throughput={<ThroughputFixture />} detachAction={<Button>Detach</Button>}
    snapshotAction={canCreate && <Button onClick={event => {
      opener.current = event.currentTarget;
      setName(data.name);
      setPending(false);
      setFailure(undefined);
      setOpen(true);
    }}>Take snapshot</Button>}>
    {open && <VolumeSnapshot project={data.project} volume={data.volume} name={name} canCreate={canCreate}
      idempotencyKey={`snapshot-${data.volume.id}-${name}`} pending={pending} failure={failure} returnFocus={opener}
      onNameChange={setName} onCreate={submit} onClose={() => setOpen(false)} />}
  </VolumeDetailsFixture>;
}

globalThis.s14Intents = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
