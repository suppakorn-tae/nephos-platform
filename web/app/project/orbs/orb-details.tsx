// C12 and C30 render authorized snapshots and hand navigation and action intents to their owner.
"use client";

import { Copy, Play, RotateCw, Square, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { DrawerContent, Title } from "../../../components/ui/dialog";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Problem, Ref } from "../../../data/contract";
import { OrbActivity, type OrbActivityProps } from "./orb-activity";
import { OrbConnectMenu, type OrbConnectMenuProps } from "./orb-connect-menu";
import { OrbDisks, type OrbDisksProps } from "./orb-disks";
import { OrbEditLabels } from "./orb-edit-labels";
import { OrbMoreMenu, type OrbMoreAction } from "./orb-more-menu";
import { OrbMove, type OrbMoveProps } from "./orb-move";
import { OrbObservability, type OrbObservabilityProps } from "./orb-observability";
import { OrbSnapshots, type OrbSnapshotsProps } from "./orb-snapshots";
import { OrbUnknownActions, OrbUnknownOverview, type OrbUnknownBackupPolicy, type OrbUnknownRead } from "./orb-unknown";
import "./orb-details.css";
import "./orb-ssh-connection.css";

type OrbScope = { project: string; orb: string };
type Volume = Ref & { kind: "root" | "data"; size_gib: number };
type OrbState = "pending" | "creating" | "running" | "stopped" | "unknown" | "failed" | "deleting";

// Display projections of Orb, BackupPolicyState and MetricResult in OpenAPI.
export type GetOrbDetails = Ref & {
  project_id: string;
  hostname?: string;
  state: OrbState;
  image?: Ref | null;
  size?: Ref | null;
  millivcpu: number;
  ram_mib: number;
  home_node: Ref;
  interface?: {
    private_ip: string;
    public_ip?: { address: string } | null;
    vpc: Ref;
    subnet: Ref;
    security_groups?: readonly Ref[];
  } | null;
  volumes: readonly Volume[];
  recipes?: readonly { recipe: Ref; version: string }[];
  created_at: string;
  created_by?: Ref | null;
  labels?: Readonly<Record<string, string>>;
  connect?: { ssh_command?: string | null; inside_vpc_ip?: string };
  device?: Ref | null;
  backup_policy?: OrbUnknownBackupPolicy | null;
  etag: string;
};
type BackupPolicy = { workload: Ref; enabled: boolean; next_run_at?: string };
type MetricResult = {
  metric: { unit: string };
  alignment_period_s: number;
  series: readonly {
    resource?: Ref | null;
    labels: Readonly<Record<string, string>>;
    points: readonly (readonly number[])[];
  }[];
};
type MetricRead = {
  start: string;
  end: string;
  result: MetricResult;
};
const metricTitles = { cpu: "CPU utilization", memory: "Memory used", network: "Network traffic" };
type Metric = keyof typeof metricTitles;
const tabs = ["Observability", "Console", "Disks", "Networking", "Snapshots", "Backups", "Activity"] as const;
type Tab = (typeof tabs)[number];
type PowerAction = "startOrb" | "stopOrb" | "restartOrb";
// Opening the corresponding editor is an intent. The editor owns the updateOrb body and submission.
type OrbUpdateIntent = {
  target: OrbScope;
  ifMatch: string;
  field: "name" | "labels" | "device";
};

type Actions = {
  update?: Partial<Record<OrbUpdateIntent["field"], (intent: OrbUpdateIntent) => void>>;
  tabs?: Partial<Record<Tab, (target: OrbScope) => void>>;
  power?: Partial<Record<PowerAction, (target: OrbScope) => void>>;
  more?: { allowedActions: readonly OrbMoreAction[]; onAction: (action: OrbMoreAction, target: OrbScope) => void };
  connect?: Pick<OrbConnectMenuProps, "onOpen" | "onCopyCommand" | "onDownloadSshConfig">;
  turnOnBackups?: (target: OrbScope) => void;
  refresh?: (target: OrbScope) => void;
};

// Local mirror of getOrbSshConfig path parameters. The owner handles its plain-text Host block.
type GetOrbSshConfigRequest = OrbScope;

type SshConnection = {
  onOpen?: (request: GetOrbSshConfigRequest) => void;
  drawer?: {
    target: GetOrbSshConfigRequest;
    state: { kind: "loading" }
      | { kind: "ready"; user: string; address: string; command: string; insideVpcIp?: string }
      | { kind: "error"; problem: Problem };
    onCopyCommand?: (target: OrbScope, command: string) => void;
    onClose: (target: OrbScope) => void;
  };
};

export type OrbDetailsProps = {
  target: OrbScope;
  projectName: string;
  state: { orb: GetOrbDetails; updateFailure?: Problem; unknown?: OrbUnknownRead } | { problem: Problem };
  backupPolicy?: BackupPolicy;
  /** Query results already scoped to this Orb by the owner, with their requested windows. */
  metrics?: Partial<Record<Metric, MetricRead>>;
  /** Supply only actions authorized for the current scope and lifecycle. */
  actions?: Actions;
  /** Persistent feedback for the selected Orb, displayed below the tabs. */
  notice?: ReactNode;
  /** Supply while the owner is reviewing the Move to node action. */
  move?: Omit<OrbMoveProps, "target" | "orb">;
  sshConnection?: SshConnection;
  /** The owner supplies this scoped state while the Disks view is active. */
  disks?: OrbDisksProps;
  /** The owner supplies this scoped state while the Snapshots view is active. */
  snapshots?: Omit<OrbSnapshotsProps, "orb"> & { onBackToDetails: (target: OrbScope) => void };
  /** The owner supplies scoped metric reads while Observability is active. */
  observability?: OrbObservabilityProps;
  /** The owner supplies this scoped read while Activity is selected. */
  activity?: OrbActivityProps & { onBackToDetails: (target: OrbScope) => void };
  onBackToOrbs: (target: Pick<OrbScope, "project">) => void;
};

const stateLabel: Record<OrbState, string> = {
  pending: "Pending", creating: "Creating", running: "Running", stopped: "Stopped",
  unknown: "Unknown", failed: "Failed", deleting: "Deleting",
};
const stateTone = {
  pending: "info", creating: "info", running: "success", stopped: "neutral",
  unknown: "warning", failed: "error", deleting: "warning",
} as const;

function refName(ref?: Ref | null) {
  return ref?.name ?? "Unavailable";
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}

function MetricCard({ title, read, target, capacity }: {
  title: string; read?: MetricRead; target: Ref; capacity?: string;
}) {
  const id = useId();
  const start = Date.parse(read?.start ?? "");
  const end = Date.parse(read?.end ?? "");
  const unit = read?.result.metric.unit;
  const series = (read?.result.series ?? [])
    .filter(series => !series.resource || series.resource.id === target.id)
    .map(series => ({
      name: Object.values(series.labels).join(" · ") || series.resource?.name || target.name,
      points: series.points.filter(([time, value]) => time >= start && time <= end && Number.isFinite(value))
        .sort(([a], [b]) => a - b),
    })).filter(series => series.points.length);
  const range = end - start;
  const days = range / 86_400_000;
  const rangeLabel = days === 1 ? "Last 1 day" : days > 1 ? `Last ${Number(days.toFixed(1))} days`
    : `Last ${Number((range / 3_600_000).toFixed(1))} hours`;
  const max = Math.max(unit === "%" ? 100 : 1, ...series.map(series =>
    series.points.reduce((highest, [, value]) => Math.max(highest, value), 0)));
  const stepSize = 10 ** Math.floor(Math.log10(max / 4));
  const ceiling = unit === "%" ? max : Math.ceil(max / (4 * stepSize)) * 4 * stepSize;
  const ticks = [1, .75, .5, .25, 0];
  const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

  return <section className="orb-details-panel orb-details-metric" aria-labelledby={id}>
    <h2 id={id}>{title}</h2>
    {range > 0 && <p className="orb-details-note">{rangeLabel} · {unit}{unit === "%" && capacity ? ` of ${capacity}` : ""}</p>}
    {read && range > 0 && series.length > 0 ? <>
      <div className="orb-details-chart" role="img" aria-label={series.map(({ name, points }) =>
        `${name}, latest sample ${points.at(-1)?.[1]} ${unit}`).join("; ")}>
        <div className="orb-details-scale" aria-hidden="true">{ticks.map(tick =>
          <span key={tick}>{Number((tick * ceiling).toFixed(2))}{unit === "%" && "%"}</span>)}</div>
        <div className="orb-details-graph">
          <svg viewBox="0 0 400 128" preserveAspectRatio="none" aria-hidden="true">
            {ticks.map(tick => <line key={tick} x1="0" x2="400" y1={128 * (1 - tick)} y2={128 * (1 - tick)} />)}
            {series.map(({ points }, index) => {
              const color = `var(--series-${index % 6 + 1})`;
              const path = points.map(([time, value], i) => {
                const gap = i === 0 || time - points[i - 1][0] > read.result.alignment_period_s * 1000;
                return `${gap ? "M" : "L"}${(time - start) / range * 400},${128 * (1 - value / ceiling)}`;
              }).join(" ");
              return <g key={index} style={{ color }}>
                <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                {points.map(([time, value], i) => {
                  const interval = read.result.alignment_period_s * 1000;
                  if ((i > 0 && time - points[i - 1][0] <= interval) ||
                      (i + 1 < points.length && points[i + 1][0] - time <= interval)) return null;
                  return <circle key={i} cx={(time - start) / range * 400} cy={128 * (1 - value / ceiling)} r="2" fill="currentColor" />;
                })}
              </g>;
            })}
          </svg>
          <div className="orb-details-times" aria-hidden="true">
            {[0, .25, .5, .75, 1].map(offset => <span key={offset}>{clock.format(start + range * offset)}</span>)}
          </div>
        </div>
      </div>
      <ul className="orb-details-legend" role="list">{series.map(({ name }, index) =>
        <li key={index}><span style={{ background: `var(--series-${index % 6 + 1})` }} aria-hidden="true" />{name}</li>)}</ul>
    </> : <p className="orb-details-note">{read ? "No samples in this range." : "Metrics unavailable."}</p>}
  </section>;
}

function SshConnectionDrawer({ drawer, projectName, orbName, opener }: {
  drawer: NonNullable<SshConnection["drawer"]>;
  projectName: string;
  orbName: string;
  opener: RefObject<HTMLButtonElement | null>;
}) {
  const id = useId();
  const close = useRef<HTMLButtonElement>(null);
  const { target, state, onClose, onCopyCommand } = drawer;

  useEffect(() => {
    const entry = opener.current;
    close.current?.focus();
    return () => entry?.focus();
  }, [opener]);

  const dismiss = () => onClose(target);

  return <>
    <div className="orb-ssh-overlay" aria-hidden="true" />
    <DrawerContent className="orb-ssh-drawer" aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-project`} onDismiss={dismiss}>
      <header className="orb-ssh-header">
        <div>
          <Title asChild id={`${id}-title`}><h2>SSH connection</h2></Title>
          <p id={`${id}-project`}>Project {projectName}</p>
        </div>
        <Button ref={close} className="orb-ssh-close" aria-label="Close" onClick={dismiss}>
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <div className="orb-ssh-body">
        {state.kind === "loading" && <p role="status">Loading SSH connection…</p>}
        {state.kind === "error" && <Alert tone="error">
          <p>{state.problem.status === 403 ? "You no longer have access to this Orb." : "SSH connection unavailable."}</p>
          {state.problem.request_id && <p>Request ID <code>{state.problem.request_id}</code></p>}
        </Alert>}
        {state.kind === "ready" && <>
          <dl className="orb-ssh-facts">
            <dt>Orb</dt><dd><strong>{orbName}</strong></dd>
            <dt>User</dt><dd>{state.user}</dd>
            <dt>Address</dt><dd><code>{state.address}</code></dd>
            <dt>Command</dt><dd><code className="orb-ssh-command">{state.command}</code></dd>
          </dl>
          <section className="orb-ssh-next">
            <h3>Next step</h3>
            <p>Use the corresponding private key on your computer.
              {state.insideVpcIp && " The private address works from inside the VPC."}</p>
          </section>
        </>}
      </div>
      {state.kind === "ready" && <footer className="orb-ssh-footer">
        <Button variant="primary" disabled={!onCopyCommand}
          onClick={() => onCopyCommand?.(target, state.command)}>Copy command</Button>
      </footer>}
    </DrawerContent>
  </>;
}

export function OrbDetails({ target, projectName, state, backupPolicy, metrics, actions: allowed, notice, move, sshConnection, disks, snapshots, observability, activity, onBackToOrbs }: OrbDetailsProps) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const sshEntry = useRef<HTMLButtonElement>(null);
  const activeTabButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { heading.current?.focus(); }, [target.project, target.orb]);

  const orb = "orb" in state && state.orb.project_id === target.project && state.orb.id === target.orb ? state.orb : undefined;
  const unknownRead = orb?.state === "unknown" && "orb" in state ? state.unknown : undefined;
  const actions = unknownRead && allowed ? { ...allowed, tabs: { ...allowed.tabs, Console: undefined } } : allowed;
  const activeDisks = disks?.target.project === target.project && disks.target.orb === target.orb ? disks : undefined;
  const activeSnapshots = !activeDisks && snapshots?.target.project === target.project && snapshots.target.orb === target.orb ? snapshots : undefined;
  const activeObservability = !activeDisks && !activeSnapshots &&
    observability?.target.project === target.project && observability.target.orb === target.orb ? observability : undefined;
  const activeActivity = !activeDisks && !activeSnapshots && !activeObservability &&
    activity?.target.project === target.project && activity.target.orb === target.orb ? activity : undefined;
  const activeTab = activeDisks ? "Disks" : activeSnapshots ? "Snapshots" : activeObservability ? "Observability"
    : activeActivity ? "Activity" : undefined;
  const activeView = activeDisks ?? activeSnapshots ?? activeObservability ?? activeActivity;
  const problem = "problem" in state ? state.problem : undefined;
  const network = orb?.interface;
  const command = orb?.connect?.ssh_command;
  const sshDrawer = sshConnection?.drawer;
  const policy = backupPolicy?.workload.id === orb?.id ? backupPolicy : undefined;
  const cpu = orb && `${orb.millivcpu / 1000} vCPU`;
  const ram = orb && (orb.ram_mib % 1024 === 0 ? `${orb.ram_mib / 1024} GiB` : `${orb.ram_mib} MiB`);
  const root = orb?.volumes.find(volume => volume.kind === "root");
  const data = orb?.volumes.filter(volume => volume.kind === "data");
  const power = orb?.state === "running" ? ["stopOrb", "restartOrb"] as const
    : orb?.state === "stopped" ? ["startOrb"] as const : [];
  const powerControls = { startOrb: ["Start", Play], stopOrb: ["Stop", Square], restartOrb: ["Restart", RotateCw] } as const;
  const goBack = () => onBackToOrbs({ project: target.project });
  const updateFailure = "orb" in state && orb ? state.updateFailure : undefined;
  const stale = updateFailure?.status === 412;
  const updateActions = stale ? undefined : actions?.update;
  const moreActions = actions?.more?.allowedActions.filter(action =>
    !stale || (action !== "rename" && action !== "edit-labels"));

  function update(field: OrbUpdateIntent["field"]) {
    if (orb) updateActions?.[field]?.({ target, ifMatch: orb.etag, field });
  }

  function openTab(tab: Tab) {
    if (tab === activeTab) return;
    actions?.tabs?.[tab]?.(target);
  }

  return <section className="orb-details" aria-labelledby={`${id}-title`}>
    <nav className="orb-details-path" aria-label="Breadcrumb">
      <span>{projectName}</span><span aria-hidden="true">›</span>
      <Button className="orb-details-link" onClick={goBack}>Orbs</Button>
      {orb && <><span aria-hidden="true">›</span><span aria-current="page">{orb.name}</span></>}
    </nav>
    <header className="orb-details-header">
      <div className="orb-details-identity">
        <h1 ref={heading} id={`${id}-title`} tabIndex={-1}>{orb?.name ?? "Orb unavailable"}</h1>
        {orb && <StatusBadge variant={stateTone[orb.state]}>{stateLabel[orb.state]}</StatusBadge>}
        {orb?.hostname && <strong className="orb-details-hostname">Hostname {orb.hostname}</strong>}
      </div>
      {orb && (unknownRead
        ? <OrbUnknownActions orb={orb} onCopyId={moreActions?.includes("copy-id")
          ? () => actions?.more?.onAction("copy-id", target) : undefined} />
        : <div className="orb-details-actions">
        {!activeSnapshots && !activeObservability && !activeActivity && <Button disabled={!updateActions?.name} onClick={() => update("name")}>Rename</Button>}
        <OrbConnectMenu scope={target} {...actions?.connect}
          ssh={command ? {
            command, addressKind: network?.public_ip && command.endsWith(`@${network.public_ip.address}`) ? "pseudo-public" : "private",
          } : undefined}
          onOpenConsole={actions?.tabs?.Console} />
        {power.map(operation => {
          const [label, Icon] = powerControls[operation];
          return <Button key={operation} disabled={!actions?.power?.[operation]}
            onClick={() => actions?.power?.[operation]?.(target)}><Icon size={14} aria-hidden="true" />{label}</Button>;
        })}
        <OrbMoreMenu key={JSON.stringify([target.project, target.orb])} orb={orb} allowedActions={moreActions ?? []}
          onAction={action => actions?.more?.onAction(action, target)} />
      </div>)}
    </header>

    {orb ? <>
      <nav className="orb-details-tabs" aria-label="Orb views">
        {activeView ? <Button className="orb-details-link" onClick={() => {
          if (activeActivity && !actions?.tabs?.Activity) heading.current?.focus();
          else activeTabButton.current?.focus();
          activeView.onBackToDetails(target);
        }}>Details</Button> : <span aria-current="page">Details</span>}
        {tabs.map(tab => <Button className="orb-details-link" key={tab}
          ref={tab === activeTab ? activeTabButton : undefined} aria-current={tab === activeTab ? "page" : undefined}
          disabled={tab !== activeTab && !actions?.tabs?.[tab]}
          onClick={() => openTab(tab)}>{tab}</Button>)}
      </nav>
      {notice}
      {activeDisks ? <OrbDisks {...activeDisks} orb={orb.name} node={orb.home_node} />
        : activeSnapshots ? <OrbSnapshots {...activeSnapshots} orb={orb} />
        : activeObservability ? <OrbObservability key={`${target.project}/${target.orb}`} {...activeObservability}
          orb={{ name: orb.name, cpu: cpu!, ram: ram! }} />
        : activeActivity ? <OrbActivity {...activeActivity} /> : <>
      {updateFailure && <Alert tone="error">
        <strong>{stale ? "Orb details changed. Refresh before trying again." : updateFailure.title}</strong>
        {stale && actions?.refresh && <p><Button onClick={() => actions.refresh?.(target)}>Refresh details</Button></p>}
        {updateFailure.request_id && <p>Request ID <code>{updateFailure.request_id}</code></p>}
      </Alert>}
      {unknownRead ? <OrbUnknownOverview orb={orb} read={unknownRead} /> : <>
      <div className="orb-details-overview">
        <section className="orb-details-panel orb-details-facts" aria-labelledby={`${id}-facts`}>
          <header>
            <h2 id={`${id}-facts`}>Details</h2>
            <OrbEditLabels target={target} labels={orb.labels ?? {}} onEdit={updateActions?.labels ? () => update("labels") : undefined} />
          </header>
          <dl>
            <Field label="Image">{refName(orb.image)}</Field>
            <Field label="Size">{orb.size && `${orb.size.name} · `}{cpu} · {ram}</Field>
            <Field label="Node">{orb.home_node.name}</Field>
            <Field label="Private IP"><code>{network?.private_ip ?? "Unavailable"}</code></Field>
            <Field label="Pseudo public IP"><code>{network ? network.public_ip?.address ?? "None" : "Unavailable"}</code></Field>
            <Field label="VPC / subnet">{network ? `${network.vpc.name} / ${network.subnet.name}` : "Unavailable"}</Field>
            <Field label="Security groups">{network?.security_groups
              ? network.security_groups.map(group => <span key={group.id} className="orb-details-chip">{group.name}</span>)
              : "Unavailable"}{network?.security_groups?.length === 0 && "None"}</Field>
            <Field label="Root disk">{root ? `${root.size_gib} GiB` : "Unavailable"}</Field>
            <Field label="Data volumes">{data?.length ? data.map(volume => <div key={volume.id}>{volume.name} · {volume.size_gib} GiB</div>) : "None"}</Field>
            <Field label="Recipes">{orb.recipes?.length ? orb.recipes.map(({ recipe, version }) => `${recipe.name} ${version}`).join(", ")
              : orb.recipes ? "None" : "Unavailable"}</Field>
            <Field label="Created"><time dateTime={orb.created_at}>{new Intl.DateTimeFormat(undefined, {
              day: "numeric", month: "short", year: "numeric",
            }).format(new Date(orb.created_at))}</time>{orb.created_by && ` by ${orb.created_by.name}`}</Field>
            <Field label="Labels">{orb.labels ? Object.entries(orb.labels).map(([key, value]) =>
              <span key={key} className="orb-details-chip" data-label>{key}: {value}</span>) : "Unavailable"}
              {orb.labels && Object.keys(orb.labels).length === 0 && "None"}</Field>
            {orb.device && <Field label="Device">{orb.device.name} {orb.state === "stopped" && updateActions?.device &&
              <Button className="orb-details-link" onClick={() => update("device")}>Detach device</Button>}</Field>}
          </dl>
        </section>
        <section className="orb-details-panel" aria-labelledby={`${id}-connect`}>
          <h2 id={`${id}-connect`}>Connect</h2>
          {command ? <div className="orb-details-command">
            <code>{command}</code>
            <Button className="orb-details-link" aria-label="Copy SSH command" disabled={!actions?.connect?.onCopyCommand}
              onClick={() => actions?.connect?.onCopyCommand?.(command)}><Copy size={14} aria-hidden="true" /></Button>
          </div> : <p className="orb-details-note">SSH command unavailable.</p>}
          {orb.connect?.inside_vpc_ip && <p className="orb-details-note">Inside the VPC, use <code>{orb.connect.inside_vpc_ip}</code>.</p>}
          {sshConnection?.onOpen && <Button ref={sshEntry} className="orb-details-link" aria-haspopup="dialog"
            onClick={() => sshConnection.onOpen?.(target)}>SSH connection</Button>}
        </section>
        <section className="orb-details-panel" aria-labelledby={`${id}-backups`}>
          <header>
            <h2 id={`${id}-backups`}>Backups</h2>
            {policy?.enabled === false && actions?.turnOnBackups && <Button className="orb-details-link"
              onClick={() => actions.turnOnBackups?.(target)}>Turn on</Button>}
          </header>
          {policy ? <>
            <StatusBadge variant={policy.enabled ? "success" : "neutral"}>{policy.enabled ? "On" : "Off"}</StatusBadge>
            {policy.enabled ? policy.next_run_at && <p className="orb-details-note">Next run <time dateTime={policy.next_run_at}>
              {new Date(policy.next_run_at).toLocaleString()}</time></p>
              : <p className="orb-details-note">Snapshots stay on {orb.home_node.name}. Turn on backups for a copy off the node.</p>}
          </> : <p className="orb-details-note">Backup policy unavailable.</p>}
        </section>
      </div>
      <div className="orb-details-metrics">
        <MetricCard title={metricTitles.cpu} read={metrics?.cpu} target={orb} capacity={cpu} />
        <MetricCard title={metricTitles.memory} read={metrics?.memory} target={orb} capacity={ram} />
        <MetricCard title={metricTitles.network} read={metrics?.network} target={orb} />
      </div>
      </>}
      </>}
    </> : <Alert tone="error">
      <p>{problem?.status === 403 ? "You no longer have access to this Orb." : "Orb details could not be loaded."}</p>
      {problem?.request_id && <p>Request ID <code>{problem.request_id}</code></p>}
    </Alert>}
    {orb && move && <OrbMove {...move} target={target} orb={orb} />}
    {orb && sshDrawer?.target.project === target.project && sshDrawer.target.orb === target.orb &&
      <SshConnectionDrawer key={JSON.stringify([target.project, target.orb])}
        drawer={sshDrawer} projectName={projectName} orbName={orb.name} opener={sshEntry} />}
  </section>;
}
