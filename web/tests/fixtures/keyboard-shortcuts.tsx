// Hosts T16 over a synthetic resource list using the shared shell and G12 entry.
import { useRef, useState } from "react";
import { Box } from "lucide-react";
import { AppShell } from "../../components/app-shell.tsx";
import { NavRail } from "../../components/nav-rail.tsx";
import { HelpMenu } from "../../app/account/help-menu.tsx";
import { KeyboardShortcuts, type ShortcutBinding } from "../../components/feedback/keyboard-shortcuts.tsx";
import { Button } from "../../components/ui/button.tsx";
import { Input } from "../../components/ui/input.tsx";
import { StatusBadge } from "../../components/ui/status-badge.tsx";
import type { Session } from "../../data/contract.ts";

export function ShortcutsFixture({ session, project, resources, searchKey, canCreate, onOpenChange, onCreate }: {
  session: Session;
  project: string;
  resources: readonly { name: string; running: boolean; address: string }[];
  searchKey: string;
  canCreate: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const help = useRef<HTMLDivElement>(null);
  const bindings: ShortcutBinding[] = [
    { id: "search", keys: [searchKey], description: "Search", available: true },
    { id: "services", keys: ["g", "s"], description: "Open the Services menu", available: true },
    { id: "project", keys: ["g", "p"], description: "Switch project", available: true },
    { id: "pin", keys: ["["], description: "Pin or unpin the side menu", available: true },
    { id: "create", keys: ["c"], description: "Create in the current list", available: canCreate },
    { id: "shortcuts", keys: ["?"], description: "Show this list", available: true },
    { id: "close", keys: ["Esc"], description: "Close a menu, drawer or dialog", available: true },
  ];
  function changeOpen(next: boolean) {
    setOpen(next);
    onOpenChange(next);
  }

  return <AppShell services={<span>Services</span>} project={<span>{project}</span>}
    menuPlacement="rail" menu={<NavRail label="Project navigation"
      items={[{ id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Box size={16} />,
        current: "page" }]} onActivate={(_, event) => event.preventDefault()} />}
    help={<div ref={help}><HelpMenu session={session}
      onOpenEntry={entry => { if (entry === "keyboard-shortcuts") changeOpen(true); }} /></div>}>
    <main id="orbs" className="route-shell t16-fixture">
      <h1>Orbs ({resources.length})</h1>
      <p>Virtual machines in this project. Each Orb runs on one node.</p>
      <section className="t16-fixture-list" aria-label="Orbs">
        <div className="t16-fixture-controls">
          <Input aria-label="Filter by name" placeholder="Filter by name" value={filter}
            onChange={event => setFilter(event.currentTarget.value)} />
          {canCreate && <Button variant="primary" onClick={onCreate}>Create Orb</Button>}
        </div>
        <table>
          <thead><tr><th scope="col">Name</th><th scope="col">Status</th><th scope="col">Private IP</th></tr></thead>
          <tbody>{resources.filter(({ name }) => name.includes(filter)).map(({ name, running, address }) => <tr key={name}>
            <td>{name}</td>
            <td><StatusBadge variant={running ? "success" : "neutral"}>{running ? "Running" : "Stopped"}</StatusBadge></td>
            <td><code>{address}</code></td>
          </tr>)}</tbody>
        </table>
      </section>
    </main>
    <KeyboardShortcuts bindings={bindings} open={open} onOpenChange={changeOpen}
      getHelpTrigger={() => help.current?.querySelector("button") ?? null} />
  </AppShell>;
}
