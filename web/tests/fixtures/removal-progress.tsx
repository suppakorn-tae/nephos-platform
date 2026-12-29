import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { RemovalProgress } from "../../app/admin/nodes/removal-progress";
import type { RemovalProgressState } from "../../app/admin/nodes/removal-progress";
import { Button } from "../../components/ui/button";
type Inputs = { state: RemovalProgressState; canViewOperation: boolean };

// Stand-in for A7's acceptance callback, mounted inside the real Node details.
export function mountRemovalFixture(host: Element, input: Inputs, onViewOperation: (id: string) => void) {
  const container = document.createElement("div");
  host.append(container);
  const root = createRoot(container, { identifierPrefix: "a43-fixture-" });

  function Fixture({ state, canViewOperation }: Inputs) {
    const [open, setOpen] = useState(false);
    const entry = useRef<HTMLButtonElement>(null);
    return <>
      <Button ref={entry} aria-haspopup="dialog" onClick={() => setOpen(true)}>Show accepted removal</Button>
      {open && createPortal(
        <RemovalProgress state={state} canViewOperation={canViewOperation} onViewOperation={onViewOperation}
          onClose={() => { setOpen(false); entry.current?.focus(); }} />,
        document.body,
      )}
    </>;
  }

  const render = (next: Inputs) => root.render(<Fixture {...next} />);
  render(input);
  return render;
}
