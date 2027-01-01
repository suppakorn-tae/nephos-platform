// Supplies owner-controlled rollback acceptance and resumed reads to S29 over the S6 fixture.
import { useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { RollbackProgress } from "../../app/project/volumes/rollback-progress";
import { SnapshotListFixture } from "./snapshot-list";

type State = ComponentProps<typeof RollbackProgress>["state"];
type FixtureData = {
  operation: NonNullable<State["operation"]>;
  useAlternate: boolean;
  canRollback: boolean;
  canViewOperation: boolean;
  resume?: boolean;
};

declare global {
  var s29Data: FixtureData;
  var s29Actions: ({ snapshot: string } | { operation: string })[];
}

function Fixture({ operation, useAlternate, canRollback, canViewOperation, resume }: FixtureData) {
  const [open, setOpen] = useState(resume ?? false);
  const opener = useRef<HTMLElement | null>(null);
  const state: State = canViewOperation ? {
    operation, onViewOperation: input => globalThis.s29Actions.push(input),
  } : {};

  return <SnapshotListFixture useAlternate={useAlternate} projectName={useAlternate ? "training" : "ml"}
    actions={canRollback ? {
      rollback: (row, button) => {
        opener.current = button;
        // Stand in for the owner's 202 response after S7 confirmation.
        globalThis.s29Actions.push({ snapshot: row.id });
        setOpen(true);
      },
    } : {}}>
    {open && <RollbackProgress state={state} returnFocus={opener} onClose={() => setOpen(false)} />}
  </SnapshotListFixture>;
}

globalThis.s29Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s29Data} />);
