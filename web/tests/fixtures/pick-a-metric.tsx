// Mount O2 from the Metrics explorer Metric entry action with a deterministic owner.
// ?alternate changes the descriptor catalog and selection; ?failure starts the read failed.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Activity, Bell } from "lucide-react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import {
  PickAMetric, type MetricPickerCatalog, type MetricPickerDescriptor, type MetricPickerSelection,
} from "../../app/project/monitoring/pick-a-metric";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";

type Intent = { type: "apply"; selection: MetricPickerSelection } | { type: "retry" };
declare global {
  var observePickAMetric: (intent: Intent) => Promise<void>;
}

// The rows from O2-pick-a-metric.png: Orb CPU metrics plus the other reference resources.
const reference: MetricPickerDescriptor[] = [
  { name: "orb.cpu.utilization", resourceType: "orb", category: "cpu", title: "CPU utilization",
    unit: "%", kind: "gauge", description: "% of vCPU" },
  { name: "orb.cpu.time", resourceType: "orb", category: "cpu", title: "CPU time",
    unit: "vCPU-seconds per second", kind: "rate", description: "vCPU-seconds per second" },
  { name: "orb.cpu.steal", resourceType: "orb", category: "cpu", title: "CPU steal",
    unit: "%", kind: "gauge", description: "% waiting for the host" },
  { name: "orb.memory.used", resourceType: "orb", category: "memory", title: "Memory used",
    unit: "MiB", kind: "gauge", description: "Memory in use" },
  { name: "orb.disk.read.ops", resourceType: "orb", category: "disk", title: "Disk read operations",
    unit: "ops/s", kind: "rate" },
  { name: "orb.network.rx", resourceType: "orb", category: "network", title: "Network received",
    unit: "Mbit/s", kind: "rate" },
  { name: "volume.space.used", resourceType: "volume", category: "disk", title: "Volume space used",
    unit: "MiB", kind: "gauge" },
  { name: "node.cpu.utilization", resourceType: "node", category: "cpu", title: "Node CPU utilization",
    unit: "%", kind: "gauge" },
  { name: "node.uptime", resourceType: "node", category: "uptime", title: "Node uptime",
    unit: "s", kind: "counter", description: "Time since the node started" },
  { name: "project.disk.used", resourceType: "project", category: "disk", title: "Project disk used",
    unit: "MiB", kind: "gauge" },
];

// Changed values: a smaller catalog where one disk metric has no stored series.
const changed: MetricPickerDescriptor[] = [
  { name: "volume.disk.ops", resourceType: "volume", category: "disk", title: "Volume disk operations",
    unit: "ops/s", kind: "rate", description: "Reads and writes per second" },
  { name: "volume.disk.errors", resourceType: "volume", category: "disk", title: "Volume disk errors",
    unit: "errors/s", kind: "rate", description: "Failed operations per second", stored: false },
  { name: "node.uptime", resourceType: "node", category: "uptime", title: "Uptime",
    unit: "s", kind: "counter" },
];

const resourceLabels: Record<MetricPickerDescriptor["resourceType"], string> = {
  orb: "Orb", spark: "Spark", cube: "Cube", volume: "Volume", node: "Node", pool: "Pool", project: "Project",
};

const search = new URLSearchParams(location.search);
const alternate = search.has("alternate");
const failing = search.has("failure");

function Fixture() {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<MetricPickerSelection | undefined>(alternate
    ? { resourceType: "volume", category: "disk", metric: "volume.disk.ops" }
    : { resourceType: "orb", category: "cpu", metric: "orb.cpu.utilization" });
  const [catalog, setCatalog] = useState<MetricPickerCatalog>(failing
    ? { kind: "error", instruction: "The descriptor read timed out.", requestId: "metrics-77" }
    : { kind: "ready", descriptors: alternate ? changed : reference });
  const entry = useRef<HTMLButtonElement>(null);

  const descriptors = catalog.kind === "ready" ? catalog.descriptors : [];
  const current = selection && descriptors.find(item => item.name === selection.metric);
  const label = current ? `${resourceLabels[current.resourceType]} · ${current.title}` : "None";

  function record(intent: Intent) {
    void globalThis.observePickAMetric(intent);
  }

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Monitoring navigation" items={[
      { id: "monitoring", label: "Monitoring", href: "#monitoring", icon: <Activity size={16} />, current: "page", group: "Observability" },
      { id: "alerts", label: "Alerts", href: "#alerts", icon: <Bell size={16} />, group: "Observability" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>ml</span>}>
    {/* The entry stays mounted behind the modal, as in the real explorer. */}
    <main className="route-shell">
      <h1>Metrics explorer</h1>
      <p>Metric <strong>{label}</strong></p>
      <Button ref={entry} onClick={() => setOpen(true)}>Pick a metric</Button>
    </main>
    {open && <PickAMetric catalog={catalog} selection={selection}
      onApply={next => { record({ type: "apply", selection: next }); setSelection(next); setOpen(false); }}
      onClose={() => setOpen(false)}
      onRetry={() => {
        record({ type: "retry" });
        setCatalog({ kind: "ready", descriptors: alternate ? changed : reference });
      }} />}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
