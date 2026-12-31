import { useState } from "react";
import { createRoot } from "react-dom/client";
import { frameRailItems } from "../../app/_chrome/app-frame";
import { NodesView } from "../../app/admin/nodes/nodes-view";
import type { NodeDisk, NodeDiskSelection } from "../../app/admin/nodes/select-node-disks";
import type { Enrollment } from "../../app/admin/nodes/use-node-enrollment";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { discovery, nodes } from "./add-node";

import { inventory, lsblkReport } from "./node-disk-inventory";

type Draft = NodeDiskSelection["draft"];
type Action =
  | { action: "generate"; draft: Draft }
  | { action: "import"; report: string }
  | { action: "select"; path: string; checked: boolean };

declare global {
  interface Window { recordA80: (event: Action) => Promise<boolean> }
}

const noop = () => undefined;

function Fixture() {
  const query = new URLSearchParams(window.location.search);
  const readOnly = query.has("read-only");
  const host = readOnly ? "aspen-42" : "boreas";
  const [state, setState] = useState<Enrollment>();
  const [name, setName] = useState(host);
  const [report, setReport] = useState("");
  const [disks, setDisks] = useState<readonly NodeDisk[] | undefined>(readOnly
    ? [{ kind: "disk", path: "/dev/sdz", model: "Cobalt Archive", sizeBytes: 768 * 2 ** 30 }] : undefined);
  const [selected, setSelected] = useState(readOnly ? ["/dev/sdz"] : []);
  const [importPending, setImportPending] = useState(false);
  const [importError, setImportError] = useState<string>();
  const [first, ...rest] = selected;
  const draft: Draft = {
    node_name: name,
    ...(first ? { disk_device: first } : {}),
    ...(rest.length ? { additional_disk_devices: rest } : {}),
    ...(readOnly ? { ttl_s: 1200 } : {}),
  };
  const selection: NodeDiskSelection = {
    draft, inventory: disks, report, importPending, importError,
    canGenerate: !readOnly && /^[a-z][a-z0-9-]{0,62}$/.test(name) && !(state?.kind === "edit" && state.validation),
    onNameChange: readOnly ? undefined : next => { setName(next); setState({ kind: "edit" }); },
    onReportChange: readOnly ? undefined : next => { setReport(next); setImportError(undefined); },
    onImportInventory: readOnly ? undefined : async input => {
      setImportPending(true);
      const accepted = await window.recordA80({ action: "import", report: input });
      setImportPending(false);
      if (accepted && input === lsblkReport) {
        setDisks(inventory);
        setSelected([]);
      } else setImportError("Paste the JSON output from the new node.");
    },
    onDiskSelect: readOnly ? undefined : (path, checked) => {
      void window.recordA80({ action: "select", path, checked });
      setSelected(current => checked ? [...current, path] : current.filter(device => device !== path));
      setState({ kind: "edit" });
    },
  };
  const enrollment = {
    state: state?.kind === "edit" ? { ...state, diskSelection: selection } : state,
    denied: false,
    open: () => setState({ kind: "edit" }),
    close: () => setState(undefined),
    copy: async () => undefined,
    back: noop,
    generate: async (input: Draft) => {
      setState({ kind: "edit", pending: true });
      if (await window.recordA80({ action: "generate", draft: input })) {
        setState({ kind: "ready", token: discovery, target: { host: input.node_name, devices: selected } });
      } else setState({ kind: "edit", requestId: "req-a80", validation: { name: ["This node name is already in use."], disks: [] } });
    },
  };
  return <AppShell menuPlacement="rail" services="Services" project="Administration" cluster="1 node down"
    menu={<NavRail label="Administration navigation" items={frameRailItems("/admin/nodes/", "admin")} onActivate={(_item, event) => event.preventDefault()} />}>
    <NodesView owner={{
      page: nodes, navigation: { number: 1, size: 25, sort: "name asc" }, loading: false, error: "", selected: undefined,
      draft: undefined, pending: false, notice: "", fields: {}, open: async () => undefined, edit: noop, save: async () => undefined,
      enrollment, saving: undefined, settingsNotice: undefined, editable: false, certificate: undefined,
      openCertificate: async () => undefined, closeCertificate: noop, canRemove: false, remove: async () => undefined,
      removal: { state: undefined, readError: "", canReopen: false, blockingNode: undefined, retry: noop,
        accepted: noop, reopen: noop, close: noop },
      changed: { control: false, cpu: false }, permitted: [], close: noop, refresh: noop, change: noop, previous: noop, next: noop,
    }} />
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
