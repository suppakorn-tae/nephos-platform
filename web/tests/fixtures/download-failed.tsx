// Mounts A28 from the Images catalog with test-owned observations and callbacks.
import { useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { StatusBadge } from "../../components/ui/status-badge";
import { DownloadFailed } from "../../app/admin/images/download-progress";
import "../../app/account/services-menu.css";
import "../../app/admin/images/images.css";

type Observation = Omit<ComponentProps<typeof DownloadFailed>, "onClose" | "onViewOperation" | "onRetryDownload"> & {
  canView: boolean;
  canRetry: boolean;
};

declare global {
  interface Window {
    initialDownloadFailure: Observation;
    observeDownloadFailure: (result: Observation) => void;
    viewFailedDownload: (id: string) => void;
    reviewDownloadRetry: () => void;
  }
}

const rows = [
  ["Ubuntu Server", "24.04 LTS", "612 MiB", "forge-1, forge-2, hestia, atlas", 12],
  ["Ubuntu Server", "22.04 LTS", "598 MiB", "—", 0],
  ["Debian", "13", "402 MiB", "forge-1, forge-2", 4],
  ["Rocky Linux", "10", "540 MiB", "hestia", 2],
  ["Alpine Linux", "3.22", "58 MiB", "forge-2, hestia", 2],
  ["AlmaLinux", "9", "—", "—", 0],
];
const headers = ["Image", "Version", "Size", "Cached on", "Orbs", "Status", "Enabled"];

function ImagesFixture() {
  const [observation, observe] = useState(window.initialDownloadFailure);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  window.observeDownloadFailure = observe;
  const { canView, canRetry, ...result } = observation;

  return <AppShell menuPlacement="rail" menu={<NavRail label="Administration navigation" items={[{
    id: "cluster", label: "Cluster", href: "/admin/overview/", group: "Administration",
    icon: <span className="services-menu-icon" data-service="cluster" />,
  }]} onActivate={(_, event) => event.preventDefault()} />}
    services={<span>Services</span>} project={<span>Administration</span>}
    search={<span className="a28-fixture-search">Search resources, services and docs</span>} account={<span>TK</span>}>
    <main className="images-main route-shell">
      <nav aria-label="Breadcrumb"><a href="/admin/overview/">Cluster</a> › Images</nav>
      <div className="images-heading"><h1>Images</h1></div>
      <p>Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running.</p>
      <section className="images-panel" aria-label="Images">
        <header><h2>Images <span>({rows.length + 1})</span></h2></header>
        <div className="images-tools">
          <input aria-label="Filter images" placeholder="Filter images" />
          <select aria-label="Filter by status"><option>Status</option></select>
        </div>
        <table aria-label="Image catalog">
          <thead><tr>{headers.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{rows.slice(0, -1).map(([name, ...values]) => <tr key={`${name}-${values[0]}`}>
            <th scope="row" data-label="Image">{name}</th>
            {values.map((value, index) => <td key={headers[index + 1]} data-label={headers[index + 1]}>{value}</td>)}
            <td data-label="Status"></td><td data-label="Enabled"></td>
          </tr>)}
          <tr>
            <th scope="row" data-label="Image" colSpan={2}>{result.title}</th>
            <td data-label="Size">{result.copied ? `${result.copied.totalBytes / 1048576} MiB` : "—"}</td>
            <td data-label="Cached on">—</td><td data-label="Orbs">0</td>
            <td data-label="Status"><StatusBadge variant="error">Failed</StatusBadge></td>
            <td data-label="Enabled">
              <Button ref={trigger} aria-haspopup="dialog" onClick={() => setOpen(true)}>View download failure</Button>
            </td>
          </tr>
          <tr>
            <th scope="row" data-label="Image">{rows.at(-1)?.[0]}</th>
            {rows.at(-1)?.slice(1).map((value, index) =>
              <td key={headers[index + 1]} data-label={headers[index + 1]}>{value}</td>)}
            <td data-label="Status"></td><td data-label="Enabled"></td>
          </tr></tbody>
        </table>
        <footer><label>Rows per page <select><option>25</option></select></label></footer>
      </section>
      <p>The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed.</p>
      {open && <DownloadFailed {...result}
        onViewOperation={canView ? window.viewFailedDownload : undefined}
        onRetryDownload={canRetry ? window.reviewDownloadRetry : undefined}
        onClose={() => {
          setOpen(false);
          requestAnimationFrame(() => trigger.current?.focus());
        }} />}
    </main>
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<ImagesFixture />);
