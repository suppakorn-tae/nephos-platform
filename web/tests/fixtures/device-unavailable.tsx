import { Cpu, HardDrive, Layers } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import type { DeviceUnavailableState } from "../../app/project/devices/device-unavailable";
import { ProjectDevicesView } from "../../app/project/devices/devices-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Input } from "../../components/ui/input";
import type { Device, DeviceList } from "../../data/contract";

type ListState = Extract<ComponentProps<typeof ProjectDevicesView>["state"], { kind: "ready" }>;

declare global {
  var c50Fixture: {
    project: string;
    result: DeviceList;
    canInspect: boolean;
    canChooseAnother: boolean;
    rejection?: DeviceUnavailableState["rejection"];
  };
  var c50Actions: [string, Device["id"]][];
}

function DeviceFixture() {
  const { project, result, canInspect, canChooseAnother, rejection } = globalThis.c50Fixture;
  const [unavailable, setUnavailable] = useState<Device["id"]>();
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<ListState["sort"]>("descending");
  const [visibleColumns, setVisibleColumns] = useState<ListState["visibleColumns"]>(["kind", "node", "usedBy", "status"]);
  const [size, setSize] = useState(25);
  const rows = result.items.filter(row => row.description.toLowerCase().includes(filter.toLowerCase()));
  const ordered = sort === "descending" ? rows : rows.toReversed();
  const exit = (action: string, id: Device["id"]) => {
    globalThis.c50Actions.push([action, id]);
    setUnavailable(undefined);
  };
  const state: ListState = {
    kind: "ready", rows: ordered.slice(0, size), total: result.total_size, filter, sort, visibleColumns,
    selectedId: unavailable,
    cursor: { number: 1, first: 1, last: Math.min(ordered.length, size), size, sizes: [10, 25] },
    onRefresh: () => {}, onFilter: setFilter, onSort: setSort, onPageSize: setSize,
    onColumnChange: (column, visible) => setVisibleColumns(previous =>
      visible ? [...previous, column] : previous.filter(value => value !== column)),
    onSelectDevice: canInspect ? id => {
      const selected = result.items.find(row => row.id === id);
      if (selected && (rejection || selected.node_up === false || selected.state !== "assigned")) {
        globalThis.c50Actions.push(["entry", id]);
        setUnavailable(id);
      }
    } : undefined,
    onOpenOrb: id => globalThis.c50Actions.push(["orb", id]),
    unavailable: unavailable ? {
      deviceId: unavailable, rejection,
      onClose: () => exit("close", unavailable),
      onChooseAnotherDevice: canChooseAnother ? id => exit("choose", id) : undefined,
    } : undefined,
  };

  const compact = matchMedia("(width < 48rem)").matches;
  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute navigation" items={[
      { id: "orbs", label: "Orbs", href: "/project/orbs/", icon: <HardDrive size={16} />, group: "Compute" },
      { id: "images", label: "Images", href: "/project/images/", icon: <Layers size={16} />, group: "Compute" },
      { id: "devices", label: "Devices", href: "/project/devices/", icon: <Cpu size={16} />, group: "Compute", current: "page" },
    ]} onActivate={(_item, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{project}</span>}
    search={!compact && <Input className="form-field-control" aria-label="Search console"
      style={{ width: "100%", maxWidth: "30rem", minHeight: "var(--control-height)", paddingBlock: 0,
        color: "var(--header-text)", background: "var(--header-control)", borderColor: "var(--header-border)" }}
      placeholder="Search resources, services and docs" />}>
    <ProjectDevicesView projectName={project} state={state} />
  </AppShell>;
}

globalThis.c50Actions = [];
createRoot(document.getElementById("fixture")!).render(<DeviceFixture />);
