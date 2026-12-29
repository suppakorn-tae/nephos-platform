// Exercises T14 with a fixture owner that separates action dispatch from observed feedback.
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { AppShell } from "../../components/app-shell";
import { OperationToast, type ActionFeedback } from "../../components/feedback/operation-toast";
import { ToastProvider } from "../../components/feedback/toast";
import { Button } from "../../components/ui/button";

type Row = { name: string; status: string; action: string; canStart: boolean };
type Observation = { index: number; feedback: ActionFeedback; canView: boolean };

declare global {
  interface Window {
    toastRows: Row[];
    startToastAction: (index: number) => void;
    viewToastOperation: (id: string) => void;
    observeToastAction: (result: Observation) => void;
  }
}

function OrbRow({ row, result, start }: {
  row: Row; result?: Observation; start: () => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [attempt, setAttempt] = useState(0);
  return <tr>
    <th scope="row">{row.name}</th>
    <td>{row.status}</td>
    <td><Button ref={trigger} aria-disabled={!row.canStart}
      onClick={() => { setAttempt(attempt + 1); start(); }}>{row.action} {row.name}</Button>
      {result && <OperationToast key={attempt} feedback={result.feedback}
        onViewOperation={result.canView ? window.viewToastOperation : undefined}
        onDismiss={() => trigger.current?.focus()} />}
    </td>
  </tr>;
}

const storageKey = "t14-fixture-observations";
function Orbs() {
  const [observations, setObservations] = useState<Record<number, Observation>>(
    () => JSON.parse(sessionStorage.getItem(storageKey) ?? "{}"),
  );
  useEffect(() => {
    window.observeToastAction = result => setObservations(current => ({ ...current, [result.index]: result }));
  }, []);
  useEffect(() => sessionStorage.setItem(storageKey, JSON.stringify(observations)), [observations]);
  return <AppShell services={<span>Services</span>} project={<span>Model training</span>}>
    <main className="route-shell">
      <h1>Orbs</h1>
      <p>Virtual machines in this project. Each Orb runs on one node.</p>
      <table aria-label="Orbs" className="t14-fixture-orbs">
        <thead><tr><th>Name</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>{window.toastRows.map((row, index) => <OrbRow key={row.name} row={row}
          result={observations[index]} start={() => {
            window.startToastAction(index);
            window.observeToastAction({ index, canView: false,
              feedback: { state: "pending", message: `${row.action} requested for ${row.name}` } });
          }} />)}</tbody>
      </table>
    </main>
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<ToastProvider><Orbs /></ToastProvider>);
