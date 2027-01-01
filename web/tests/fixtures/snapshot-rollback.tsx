// Mounts S7 over the existing S6 list and supplies synthetic owner state.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { SnapshotRollback, type SnapshotRollbackRequest } from "../../app/project/volumes/snapshot-rollback";
import { SnapshotListFixture, type SnapshotRow } from "./snapshot-list";

declare global {
  var s7Intents: SnapshotRollbackRequest[];
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const viewer = params.has("viewer");
  const [target, setTarget] = useState<SnapshotRow>();
  const [safetySelected, setSafetySelected] = useState(false);
  const [stale, setStale] = useState(false);
  const [refreshed, setRefreshed] = useState(false);
  const [pending, setPending] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const project = alternate ? "training" : "ml";

  return <SnapshotListFixture useAlternate={alternate} projectName={project}
    selection={{ ids: new Set(), onChange: () => {} }} viewProps={{ onRefresh: () => {} }}
    actions={{
      rollback: viewer ? undefined : (row, button) => {
        opener.current = button;
        setSafetySelected(!alternate);
        setRefreshed(false);
        setStale(false);
        setPending(false);
        setTarget(row);
      },
      "create-volume": viewer ? undefined : () => {},
      delete: viewer ? undefined : () => {},
    }}>
    {target && <SnapshotRollback project={`project-${project}`} snapshot={target} takenLabel={target.takenLabel}
      canRollback={!params.has("revoked")} etag={refreshed ? '"snap-refreshed"' : target.etag}
      idempotencyKey={refreshed ? "rollback-refreshed" : `rollback-${target.id}`}
      impact={{
        orb: target.workload ? { name: target.workload.name, stopsAndRestarts: !refreshed } : undefined,
        newerSnapshots: refreshed ? "3 newer snapshots are affected." : alternate
          ? "2 newer snapshots are affected." : "None, nothing else is lost",
      }}
      safetySnapshot={{ name: alternate ? "train-safety" : "pre-rollback-1218",
        selected: safetySelected, onChange: setSafetySelected }}
      pending={pending}
      failure={stale ? {
        kind: "stale", message: "The snapshot changed. Refresh and review the current impact before retrying.",
        requestId: "req-s7-stale", onRefresh: () => {
          setStale(false);
          setRefreshed(true);
        },
      } : undefined}
      returnFocus={opener} onCancel={() => setTarget(undefined)} onRollback={intent => {
        globalThis.s7Intents.push(intent);
        if (params.has("stale") && !refreshed) setStale(true);
        else setPending(true);
      }} />}
  </SnapshotListFixture>;
}

globalThis.s7Intents = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
