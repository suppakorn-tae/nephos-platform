// Mounts A82 in the real Nodes drawer with a synthetic enrollment owner.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { frameRailItems } from "../../app/_chrome/app-frame";
import { NodesView } from "../../app/admin/nodes/nodes-view";
import type { NodeDisk, NodeDiskSelection } from "../../app/admin/nodes/select-node-disks";
import type { Enrollment } from "../../app/admin/nodes/use-node-enrollment";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { discovery, nodes } from "./add-node";
import { alternate, archiveDisk, inventory } from "./disk-picker-inventory";

type Draft = NodeDiskSelection["draft"];
type Action =
  | { action: "toggle"; id: string; checked: boolean }
  | { action: "done"; paths: readonly string[] }
  | { action: "generate"; draft: Draft };

declare global {
  interface Window { recordA82: (event: Action) => void }
}

const GiB = 2 ** 30;
const changedInventory = [
  { ...alternate[0], unavailableReason: "Formatted" },
  { kind: "disk", path: "/dev/sdc", model: "Harbor Backup", sizeBytes: 512 * GiB, unavailableReason: "Read-only" },
  { kind: "disk", path: "/dev/mapper/alias", model: "Archive Alias", sizeBytes: 768 * GiB, unavailableReason: "Overlaps Cobalt Archive" },
  { kind: "disk", path: "/dev/sde", model: "Tundra", sizeBytes: 128 * GiB },
] satisfies readonly NodeDisk[];
const noop = () => undefined;

function Fixture() {
  const query = new URLSearchParams(window.location.search);
  const changed = query.has("changed");
  const editable = !query.has("read-only");
  const initial = changed ? [archiveDisk] : [];
  const [state, setState] = useState<Enrollment>();
  const [name, setName] = useState(changed ? "aspen-42" : "boreas");
  const [checked, setChecked] = useState<readonly string[]>(initial);
  const [committed, setCommitted] = useState<readonly string[]>(initial);
  const [first, ...rest] = committed;
  const selection: NodeDiskSelection = {
    draft: { node_name: name, ttl_s: 1800, ...(first ? { disk_device: first } : {}),
      ...(rest.length ? { additional_disk_devices: rest } : {}) },
    inventory: changed ? changedInventory : inventory,
    report: "",
    canGenerate: editable && !changed && state?.kind === "edit" && !state.validation,
    onNameChange: editable ? setName : undefined,
    picker: {
      checkedDeviceIds: checked,
      onToggleDevice: editable ? (id, next) => {
        window.recordA82({ action: "toggle", id, checked: next });
        setChecked(current => next ? [...current, id] : current.filter(path => path !== id));
      } : undefined,
      onDone: paths => {
        window.recordA82({ action: "done", paths });
        setCommitted(paths);
        setState({ kind: "edit" });
      },
    },
  };
  const enrollment = {
    state: state?.kind === "edit" ? { ...state, diskSelection: selection } : state,
    denied: !editable && !!state,
    open: () => setState({ kind: "edit" }),
    close: () => setState(undefined),
    copy: async () => undefined,
    back: noop,
    generate: async (draft: Draft) => {
      window.recordA82({ action: "generate", draft });
      if (draft.disk_device) {
        setState({ kind: "edit", requestId: "req-a82",
          validation: { name: [], disks: ["Review the selected devices."] } });
      } else {
        setState({ kind: "ready", token: discovery, target: { host: draft.node_name, devices: [] } });
      }
    },
  };
  return <AppShell menuPlacement="rail" services="Services" project="Administration" cluster="1 node down"
    menu={<NavRail label="Administration navigation" items={frameRailItems("/admin/nodes/", "admin")}
      onActivate={(_item, event) => event.preventDefault()} />}>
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
