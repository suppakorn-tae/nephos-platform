// Mounts A27 from the Images flow using test-controlled observations and permissions.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import "../../app/account/services-menu.css";
import { Button } from "../../components/ui/button";
import { StatusBadge } from "../../components/ui/status-badge";
import { DownloadProgress, type DownloadProgressState } from "../../app/admin/images/download-progress";
import "../../app/admin/images/images.css";

type Observation = {
  title: string;
  destination?: string;
  source?: string;
  canView: boolean;
  state: DownloadProgressState;
};

declare global {
  interface Window {
    startDownloadFixture: () => void;
    viewDownloadFixture: (id: string) => void;
    observeDownloadFixture: (observation: Observation) => void;
  }
}

const rows = [
  ["Ubuntu Server", "24.04 LTS", "612 MiB", "forge-1, forge-2, hestia, atlas", 12],
  ["Ubuntu Server", "22.04 LTS", "598 MiB", "—", 0],
  ["Debian", "13", "402 MiB", "forge-1, forge-2", 4],
  ["Rocky Linux", "10", "540 MiB", "hestia", 2],
  ["Alpine Linux", "3.22", "58 MiB", "forge-2, hestia", 2],
  ["Fedora Cloud", "43", "470 MiB", "—", 0],
  ["AlmaLinux", "9", "—", "—", 0],
];
const columns = ["Image", "Version", "Size", "Cached on", "Orbs", "Status", "Enabled"];
const railItems = [{
  id: "cluster", label: "Cluster", href: "/admin/overview/", group: "Administration",
  icon: <span className="services-menu-icon" data-service="cluster" />,
}];

function ImagesFixture() {
  const [open, setOpen] = useState(false);
  const [observation, setObservation] = useState<Observation | null>(() => {
    const saved = sessionStorage.getItem("a27-observation");
    return saved ? JSON.parse(saved) : null;
  });
  const trigger = useRef<HTMLButtonElement>(null);
  window.observeDownloadFixture = next => {
    sessionStorage.setItem("a27-observation", JSON.stringify(next));
    setObservation(next);
  };

  function enter() {
    if (!observation) {
      window.startDownloadFixture();
      setObservation({
        title: "Fedora Cloud 43", destination: "forge-1", source: "Fedora Cloud", canView: false,
        state: { kind: "pending" },
      });
    }
    setOpen(true);
  }

  return <AppShell menuPlacement="rail" menu={<NavRail label="Administration navigation" items={railItems}
    onActivate={(_, event) => event.preventDefault()} />}
    services={<span>Services</span>} project={<span>Administration</span>}
    search={<span className="a27-fixture-search">Search resources, services and docs</span>} account={<span>TK</span>}>
    <main className="images-main route-shell">
      <nav aria-label="Breadcrumb"><a href="/admin/overview/">Cluster</a> › Images</nav>
      <div className="images-heading"><h1>Images</h1></div>
      <p>Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running.</p>
      <section className="images-panel" aria-label="Images">
        <header><h2>Images <span>({rows.length})</span></h2></header>
        <div className="images-tools">
          <input aria-label="Filter images" placeholder="Filter images" />
          <select aria-label="Filter by status"><option>Status</option></select>
        </div>
        <table aria-label="Image catalog">
          <thead><tr>{columns.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{rows.map(([name, version, ...values]) => {
            const selected = name === "Fedora Cloud";
            const alternate = selected && observation && observation.title !== "Fedora Cloud 43";
            return <tr key={`${name}-${version}`}>
              <th scope="row" data-label="Image">{alternate ? observation.title : name}</th>
              <td data-label="Version">{alternate ? "—" : version}</td>
              {values.map((value, index) => <td key={columns[index + 2]} data-label={columns[index + 2]}>{value}</td>)}
              <td data-label="Status"><StatusBadge>{observation && selected ? "Download requested" : "Available"}</StatusBadge></td>
              <td data-label="Enabled">{selected && <Button ref={trigger} aria-haspopup="dialog" onClick={enter}>
                {observation ? "View progress" : "Enable"}
              </Button>}</td>
            </tr>;
          })}</tbody>
        </table>
        <footer><label>Rows per page <select><option>25</option></select></label></footer>
      </section>
      <p>The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed.</p>
      {open && observation && <DownloadProgress {...observation}
        onViewOperation={observation.canView ? window.viewDownloadFixture : undefined}
        onClose={() => {
          setOpen(false);
          requestAnimationFrame(() => trigger.current?.focus());
        }} />}
    </main>
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<ImagesFixture />);
