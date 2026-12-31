import { useState } from "react";
import { createRoot } from "react-dom/client";
import { frameRailItems } from "../../app/_chrome/app-frame";
import { NodesView } from "../../app/admin/nodes/nodes-view";
import type { NodeDiskSelection } from "../../app/admin/nodes/select-node-disks";
import type { Enrollment } from "../../app/admin/nodes/use-node-enrollment";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { nodes } from "./add-node";

import { alternate, archiveDisk, inventory } from "./disk-picker-inventory";

type Draft = NodeDiskSelection["draft"];
type Action =
  | { action: "toggle"; id: string; checked: boolean }
  | { action: "done"; paths: readonly string[] }
  | { action: "generate"; draft: Draft };

declare global {
  interface Window { recordA81: (event: Action) => void }
}

const noop = () => undefined;

function Fixture() {
  const query = new URLSearchParams(window.location.search);
  const restricted = query.has("restricted");
  const [state, setState] = useState<Extract<Enrollment, { kind: "edit" }>>();
  const [name, setName] = useState(restricted ? "aspen-42" : "boreas");
  const [checked, setChecked] = useState<string[]>(restricted ? [archiveDisk, "/dev/absent"] : []);
  const [committed, setCommitted] = useState<readonly string[]>([]);
  const [first, ...rest] = committed;
  const selection: NodeDiskSelection = {
    draft: { node_name: name, ...(first ? { disk_device: first } : {}),
      ...(rest.length ? { additional_disk_devices: rest } : {}) },
    inventory: query.has("empty") ? [] : restricted ? alternate : inventory,
    report: "",
    canGenerate: !restricted && !state?.validation,
    onNameChange: setName,
    picker: {
      checkedDeviceIds: checked,
      onToggleDevice: query.has("read-only") ? undefined : (id, next) => {
        window.recordA81({ action: "toggle", id, checked: next });
        setChecked(current => next ? [...current, id] : current.filter(path => path !== id));
      },
      onDone: paths => {
        window.recordA81({ action: "done", paths });
        setCommitted(paths);
      },
    },
  };
  const enrollment = {
    state: state && { ...state, diskSelection: selection },
    denied: false,
    open: () => setState({ kind: "edit" }),
    close: () => setState(undefined),
    copy: async () => undefined,
    back: noop,
    generate: async (draft: Draft) => {
      window.recordA81({ action: "generate", draft });
      setState({ kind: "edit", requestId: "req-a81",
        validation: { name: [], disks: ["Review the selected devices."] } });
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
