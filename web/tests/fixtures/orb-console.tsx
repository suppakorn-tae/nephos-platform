// Mounts C19 and C20 under an Orb details tab using the existing Connect menu entry.
import { ChevronDown, CircleHelp, Layers, LayoutGrid, RotateCw, Server, Square } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbConnectMenu } from "../../app/project/orbs/orb-connect-menu";
import { OrbConsole, type OrbConsoleProps } from "../../app/project/orbs/orb-console";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orb-console.css";

type Scope = OrbConsoleProps["scope"];
type Connected = Extract<OrbConsoleProps["state"], { kind: "connected" }>;

const reference = {
  scope: { project: "project-ml", orb: "orb-dev" },
  projectName: "ml",
  orbName: "dev-1",
  state: {
    kind: "connected", device: "ttyS0", baudRate: 115200, readOnly: false,
    output: [
      "Ubuntu 24.04.1 LTS dev-1 ttyS0", "", "dev-1 login: ubuntu", "Password:",
      "Welcome to Ubuntu 24.04.1 LTS (GNU/Linux 6.8.0-49-generic x86_64)", "",
      "ubuntu@dev-1:~$ systemctl status docker --no-pager | head -3",
      "* docker.service - Docker Application Container Engine",
      "     Loaded: loaded (/usr/lib/systemd/system/docker.service; enabled)",
      "     Active: active (running) since Wed 2026-12-02 09:14:02 UTC", "ubuntu@dev-1:~$ _",
    ].join("\n"),
  } satisfies Connected,
};

const alternate = {
  scope: { project: "project-edge", orb: "orb-proxy" },
  projectName: "edge",
  orbName: "edge-proxy",
  state: {
    kind: "connected", device: "ttyAMA1", baudRate: 9600, readOnly: true,
    output: "edge-proxy boot report\n    [ 1.442] Initializing the serial adapter for the edge proxy\n    [ OK ] Reached target multi-user.target.",
  } satisfies Connected,
};

const sshOnlyReference = {
  ...reference,
  scope: { project: "project-ml", orb: "orb-dev-2" },
  orbName: "dev-2",
  guestUser: "ubuntu",
  canOpenSsh: true,
  state: {
    ...reference.state,
    output: [
      "[    0.000000] Linux version 6.8.0-49-generic (buildd@lcy02-amd64-103)",
      "[    1.412907] Run /init as init process",
      "[    4.118230] cloud-init[612]: Cloud-init v. 24.3 running 'modules:config'",
      "[    4.920114] cloud-init[612]: ssh_pwauth: false, no password set for ubuntu",
      "[  OK  ] Started ssh.service - OpenBSD Secure Shell server.",
      "[  OK  ] Reached target multi-user.target - Multi-User System.", "",
      "Ubuntu 24.04.1 LTS dev-2 ttyS0", "", "dev-2 login: _",
    ].join("\n"),
  },
};

const sshOnlyAlternate = {
  ...alternate,
  guestUser: "operator",
  canOpenSsh: false,
};

declare global {
  interface Window {
    observeConsole?: (event: { action: string; scope: Scope; text?: string }) => void;
  }
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const useAlternate = params.has("alternate");
  const sshOnly = params.has("ssh-only") && !params.has("has-password")
    ? (useAlternate ? sshOnlyAlternate : sshOnlyReference) : undefined;
  const data = sshOnly ?? (useAlternate ? alternate : reference);
  const [selected, setSelected] = useState(params.get("tab") === "console");
  const [failed, setFailed] = useState(params.has("failure"));
  const [fullScreen, setFullScreen] = useState(false);
  const compact = matchMedia("(width < 48rem)").matches;

  function select(console: boolean) {
    const url = new URL(location.href);
    url.searchParams.set("tab", console ? "console" : "details");
    history.replaceState(null, "", url);
    setSelected(console);
  }

  function record(action: string, scope: Scope, text?: string) {
    window.observeConsole?.(text === undefined ? { action, scope } : { action, scope, text });
  }

  function openConsole(scope: Scope) {
    record("openOrbConsole", scope);
    select(true);
  }

  return <AppShell menuPlacement="rail" menu={compact ? undefined : <NavRail label="Project navigation" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", current: "page", icon: <Server size={16} /> },
    { id: "volumes", label: "Volumes", href: "#volumes", group: "Storage", icon: <Layers size={16} /> },
  ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<span className="c19-inline"><LayoutGrid size={14} /> Services</span>}
    project={<strong>{data.projectName}</strong>}
    search={!compact && <Input className="c19-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    help={!compact && <CircleHelp size={16} />} account={<strong>TK</strong>}>
    <main className="c19-fixture">
      <div className="c19-breadcrumb">{data.projectName} › Orbs › {data.orbName}</div>
      <div className="c19-heading">
        <div className="c19-inline"><h1>{data.orbName}</h1><StatusBadge variant="success">Running</StatusBadge></div>
        <div className="c19-inline">
          <OrbConnectMenu scope={data.scope} onOpenConsole={openConsole} />
          {!compact && <div className="c19-inline c19-reference-actions" aria-hidden="true">
            <span><Square size={12} /> Stop</span>
            <span><RotateCw size={14} /> Restart</span>
            <span>More <ChevronDown size={12} /></span>
          </div>}
        </div>
      </div>
      <nav aria-label="Orb views">
        <Button aria-current={!selected ? "page" : undefined} onClick={() => select(false)}>Details</Button>
        {!compact && <span>Observability</span>}
        <Button aria-current={selected ? "page" : undefined} onClick={() => openConsole(data.scope)}>Console</Button>
        {!compact && <><span>Disks</span><span>Networking</span><span>Snapshots</span><span>Backups</span><span>Activity</span></>}
      </nav>
      {selected && <OrbConsole scope={data.scope} fullScreen={fullScreen}
        state={failed ? { kind: "error", reason: "The node disconnected. Retry to reopen the stream.", requestId: "c19-fixture" } : data.state}
        sshKeysOnly={sshOnly && {
          orbName: sshOnly.orbName,
          guestUser: sshOnly.guestUser,
          onOpenSsh: sshOnly.canOpenSsh ? scope => record("open-ssh", scope) : undefined,
        }}
        onCopy={(scope, text) => record("copy", scope, text)}
        onFullScreen={(scope, panel) => {
          record("full-screen", scope, panel.getAttribute("aria-label") ?? undefined);
          setFullScreen(!fullScreen);
        }}
        onSendCtrlAltDel={scope => record("ctrl_alt_del", scope)}
        onTerminalKey={(scope, key) => {
          record("key", scope, key.key);
          return true;
        }}
        onRetry={scope => {
          record("retry", scope);
          setFailed(false);
        }}
      />}
    </main>
  </AppShell>;
}

const root = document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
