// Renders cluster configuration, monitoring history and read-only cluster identity.
import { RadioGroup, RadioGroupItem } from "../../../components/ui/radio-group.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { useEffect, useRef, type ReactNode } from "react";
import { Alert } from "../../../components/feedback/alert";
import { ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { fieldRules, type LeaseTiming, type ServiceAddresses, type SettingsField, type useClusterSettings } from "./use-cluster-settings";
import "./settings.css";

const unavailable = "Unavailable";
const leaseWarningId = "cluster-settings-lease-warning";
const fields: Record<Exclude<SettingsField, "underlay_mtu">, { label: string; unit?: string; hint?: string }> = {
  voter_target: { label: "Number of control nodes", hint: "Only nodes that can serve every configured VIP are eligible to vote." },
  promotion_wait_s: { label: "Promote a stand-in after", unit: "min", hint: "If no eligible replacement is available, the voter set stays unchanged." },
  lease_ms: { label: "Lease duration", unit: "s" },
  election_timeout_ms: { label: "Election timeout", unit: "s" },
  drift_margin_ms: { label: "Clock drift margin", unit: "s" },
  full_days: { label: "Full resolution", unit: "days" },
  hourly_days: { label: "Hourly averages", unit: "days" },
};

type Props = ReturnType<typeof useClusterSettings>;
type FormState = Pick<Props["cluster"], "pending" | "dirty" | "conflict" | "rejection" | "retryConflict" | "save"> & {
  focus?: { field: SettingsField };
};

function NumberField({ field, value, pending, messages, edit }: {
  field: keyof typeof fields; value: string; pending: boolean; messages?: readonly string[]; edit: (value: string) => void;
}) {
  const { label, unit, hint } = fields[field];
  const { min, step } = fieldRules[field];
  return <FormField id={"cluster-settings-" + field} label={<>{label}{unit && <span className="visually-hidden">
    {" (" + unit + ")"}
  </span>}</>} hint={hint} messages={messages}>
    {control => <div className="cluster-settings-input">
      <Input {...control} type="number" inputMode={step === 1 ? "numeric" : "decimal"}
        min={min} step={step} value={value} readOnly={pending} data-unit={unit}
        onChange={event => edit(event.target.value)} />
      {unit && <span aria-hidden="true" className="cluster-settings-unit">{unit}</span>}
    </div>}
  </FormField>;
}

function SettingsForm({ label, state, className, blockedBy, children }: {
  label: string; state: FormState; className?: string; blockedBy?: string; children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const { pending, dirty, conflict, rejection, focus } = state;
  const submittedTiming = rejection?.submittedTiming;
  useEffect(() => {
    if (pending) return;
    if (submittedTiming) form.current?.querySelector<HTMLElement>("#cluster-settings-lease-refusal")?.focus();
    else if (focus) form.current?.querySelector<HTMLInputElement>("#cluster-settings-" + focus.field)?.focus();
  }, [focus, pending, submittedTiming]);

  const notice = !submittedTiming && rejection && (rejection.messages.length > 0 || rejection.requestId) ? rejection : undefined;

  return <form ref={form} className={className ? `cluster-settings-form ${className}` : "cluster-settings-form"}
    aria-label={label} noValidate
    onSubmit={event => { event.preventDefault(); state.save(); }}>
    {(conflict || notice) && <div className="cluster-settings-notices">
      {conflict === "refreshing" && <Alert>Refreshing {label.toLowerCase()}…</Alert>}
      {conflict === "review" && <Alert tone="warning">
        {label} changed since you opened this page. We refreshed the saved values and kept your edits.
        Review them before saving again.
      </Alert>}
      {conflict === "refreshFailed" && <Alert tone="error" action={<Button onClick={state.retryConflict}>
        Retry refresh
      </Button>}>
        Couldn’t refresh {label.toLowerCase()}. Your edits are still here. Refresh before saving again.
      </Alert>}
      {notice && <Alert tone="error">
        {notice.messages.map((message, index) => <p key={index}>{message}</p>)}
        {!notice.messages.length && <p>Review the highlighted fields and try again.</p>}
        {notice.requestId && <p>Request ID {notice.requestId}</p>}
      </Alert>}
    </div>}
    {children}
    <div className="cluster-settings-actions">
      <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…"
        aria-disabled={!dirty || !!blockedBy || conflict === "refreshing" || conflict === "refreshFailed"}
        aria-describedby={blockedBy}
        aria-label={"Save " + label.toLowerCase()}>Save</Button>
    </div>
  </form>;
}

function NodePreferences({ nodes }: { nodes: Props["nodes"] }) {
  const named = nodes?.filter(node => typeof node?.name === "string" && node.name);
  const preferred = named?.filter(node => node.preferred_control === true) ?? [];
  const ranked = named?.filter(node => Number.isInteger(node.leader_rank))
    .sort((a, b) => a.name.localeCompare(b.name)) ?? [];
  return <>
    <div className="cluster-settings-preferences">
      <h3>Preferred control nodes</h3>
      {preferred.length ? <ul className="cluster-settings-node-list">
        {preferred.map(node => <li key={node.id}>{node.name}</li>)}
      </ul> : <p>{named?.length && named.every(node => typeof node.preferred_control === "boolean") ? "None" : unavailable}</p>}
    </div>
    <div className="cluster-settings-rank">
      <h3 id="cluster-settings-rank-title">Leader rank</h3>
      <p>Lower numbers have higher priority. Only eligible nodes can lead.</p>
      {ranked.length ? <table aria-labelledby="cluster-settings-rank-title">
        <thead><tr><th scope="col">Node</th><th scope="col">Rank</th></tr></thead>
        <tbody>{ranked.map(node => <tr key={node.id}>
          <th scope="row">{node.name}</th><td>{node.leader_rank}</td>
        </tr>)}</tbody>
      </table> : <p>{unavailable}</p>}
    </div>
  </>;
}

function Network({ form }: { form: Props["cluster"] }) {
  const messages = form.messages("underlay_mtu");
  const errorId = messages?.length ? "cluster-settings-mtu-error" : undefined;
  return <fieldset className="cluster-settings-mtu" disabled={form.pending}>
    <legend>Underlay MTU in bytes</legend>
    <RadioGroup aria-label="Underlay MTU in bytes" name="underlay_mtu" disabled={form.pending}
      value={form.value("underlay_mtu")} onValueChange={value => form.edit("underlay_mtu", value)}
      className="cluster-settings-fields cluster-settings-pair">
      {[1500, 9000].map((mtu, index) => {
        const labelId = "cluster-settings-mtu-label-" + mtu;
        const hintId = "cluster-settings-mtu-hint-" + mtu;
        return <Label key={mtu} className="cluster-settings-radio">
          <RadioGroupItem id={index === 0 ? "cluster-settings-underlay_mtu" : undefined}
            value={String(mtu)} aria-labelledby={labelId}
            aria-describedby={errorId ? `${hintId} ${errorId}` : hintId} aria-invalid={errorId ? true : undefined} />
          <span id={labelId}>{mtu}</span>
          <span id={hintId} className="form-field-hint">{mtu === 1500 ? "Orbs use an MTU of 1450 bytes."
            : "Orbs use 1500 bytes. The network must support jumbo frames."}</span>
        </Label>;
      })}
    </RadioGroup>
    {messages && <ValidationMessage id={errorId} messages={messages} />}
  </fieldset>;
}

function seconds(ms: number | bigint) {
  const value = BigInt(ms);
  const digits = (value < 0 ? -value : value).toString().padStart(4, "0");
  const fractional = digits.slice(-3).replace(/0+$/, "");
  return `${value < 0 ? "−" : ""}${digits.slice(0, -3)}${fractional ? "." + fractional : ""}\u00a0s`;
}

function TimingReadings({ timing, showTotal = false }: { timing: LeaseTiming; showTotal?: boolean }) {
  return <dl className="cluster-settings-timing-readings">
    <div><dt className="cluster-settings-lease-key">Lease</dt><dd>{seconds(timing.lease_ms)}</dd></div>
    <div><dt className="cluster-settings-drift-key">Drift margin</dt><dd>{seconds(timing.drift_margin_ms)}</dd></div>
    <div><dt className="cluster-settings-timeout-key">Election timeout</dt><dd>{seconds(timing.timeoutMs)}</dd></div>
    {showTotal && <div><dt>Lease + drift</dt><dd>{seconds(timing.sumMs)}</dd></div>}
  </dl>;
}

function timingComparison({ deltaMs }: LeaseTiming) {
  if (deltaMs > 0) return `Lease and drift exceed the timeout by ${seconds(deltaMs)}.`;
  if (deltaMs < 0) return `Lease and drift are ${seconds(-deltaMs)} below the timeout.`;
  return "Lease and drift meet the timeout. Equality is unsafe.";
}

function TimingScale({ timing }: { timing: LeaseTiming }) {
  const { sumMs, timeoutMs, deltaMs } = timing;
  const zero = BigInt(0);
  const lease = BigInt(timing.lease_ms);
  const ends = [zero, lease, sumMs, timeoutMs].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  const start = ends[0];
  const span = Number(ends[ends.length - 1] - start) || 1;
  const percent = (ms: bigint) => `${Number(ms) / span * 100}%`;
  const segment = (from: bigint, to: bigint) => ({
    insetInlineStart: percent((from < to ? from : to) - start),
    width: percent(from < to ? to - from : from - to),
  });

  return <figure className="cluster-settings-timing-scale" aria-label="Leader lease timing scale"
    aria-describedby="cluster-settings-timing-comparison">
    <figcaption><TimingReadings timing={timing} showTotal /></figcaption>
    <div className="cluster-settings-timing-plot" aria-hidden="true" data-outside={deltaMs >= 0}
      data-folded={(lease < 0 && sumMs > lease) || (lease > 0 && sumMs < lease)}>
      <span className="cluster-settings-lease-bar" style={segment(zero, lease)} />
      <span className="cluster-settings-drift-bar" style={segment(lease, sumMs)} />
      {deltaMs > 0 && <span className="cluster-settings-overflow-bar" style={segment(timeoutMs, sumMs)} />}
      <span className="cluster-settings-timeout-marker" style={{ insetInlineStart: percent(timeoutMs - start) }} />
    </div>
    <p id="cluster-settings-timing-comparison">{timingComparison(timing)}</p>
  </figure>;
}

function TimingWarning({ timing }: { timing: LeaseTiming }) {
  const { sumMs, timeoutMs, deltaMs, leaseLimitMs } = timing;
  const relation = deltaMs > 0 ? "above" : "equal to";
  return <div className="cluster-settings-timing-warning" id={leaseWarningId}>
    <Alert tone="warning">
      <p><strong>Lease plus drift is {seconds(sumMs)}, {relation} the {seconds(timeoutMs)} timeout.</strong></p>
      <p>Reduce the lease to less than {seconds(leaseLimitMs)} or increase the timeout above {seconds(sumMs)}.</p>
    </Alert>
  </div>;
}

function TimingRefusal({ rejection, timing }: {
  rejection: NonNullable<Props["cluster"]["rejection"]>; timing: LeaseTiming;
}) {
  return <section id="cluster-settings-lease-refusal" className="cluster-settings-lease-refusal" tabIndex={0}
    aria-labelledby="cluster-settings-lease-refusal-title" aria-describedby="cluster-settings-lease-refusal-summary">
    <h3 id="cluster-settings-lease-refusal-title">Changes were not saved</h3>
    <p>Cluster settings / Leader lease</p>
    <div id="cluster-settings-lease-refusal-summary">
      {rejection.messages.map((message, index) => <p key={index}>{message}</p>)}
      {!rejection.messages.length && <p>Review the highlighted fields and try again.</p>}
      <p>Your draft is still available.</p>
    </div>
    <h4>Submitted timing</h4>
    <TimingReadings timing={timing} showTotal />
    <p>{timingComparison(timing)}</p>
    {rejection.requestId && <p>Request ID {rejection.requestId}</p>}
  </section>;
}

function ClusterForm({ form, nodes }: { form: Props["cluster"]; nodes: Props["nodes"] }) {
  if (!form.available) return <Alert tone="error">Cluster configuration is unavailable.</Alert>;
  if (form.failure) return <ErrorState title="Couldn’t load cluster configuration." {...form.failure}
    action={<Button onClick={form.retry}>Retry</Button>} />;
  if (!form.data) return <Skeleton label="Loading cluster configuration…" />;

  function number(field: "voter_target" | "promotion_wait_s" | "lease_ms" | "election_timeout_ms" | "drift_margin_ms") {
    return <NumberField field={field} value={form.value(field)} pending={form.pending}
      messages={form.messages(field)} edit={value => form.edit(field, value)} />;
  }

  const { timing, rejection } = form;
  const unsafe = timing?.safe === false;
  return <SettingsForm label="Cluster configuration" state={form} className="cluster-settings-config"
    blockedBy={unsafe ? leaseWarningId : undefined}>
    <section className="cluster-settings-panel cluster-settings-control" aria-labelledby="cluster-settings-control">
      <h2 id="cluster-settings-control">Control nodes</h2>
      <div className="cluster-settings-single">{number("voter_target")}</div>
      <div className="cluster-settings-single">{number("promotion_wait_s")}</div>
      <NodePreferences nodes={nodes} />
    </section>
    <section className="cluster-settings-panel cluster-settings-lease" aria-labelledby="cluster-settings-lease">
      <h2 id="cluster-settings-lease">Leader lease</h2>
      <p>The lease plus the clock drift margin must be less than the election timeout.</p>
      <div className="cluster-settings-fields cluster-settings-timing">
        {number("lease_ms")}{number("election_timeout_ms")}{number("drift_margin_ms")}
      </div>
      {unsafe && <TimingWarning timing={timing} />}
      {timing && <TimingScale timing={timing} />}
      {rejection?.submittedTiming && <TimingRefusal rejection={rejection} timing={rejection.submittedTiming} />}
    </section>
    <section className="cluster-settings-panel cluster-settings-network" aria-labelledby="cluster-settings-network">
      <h2 id="cluster-settings-network">Network</h2>
      <Network form={form} />
    </section>
  </SettingsForm>;
}

function MetricsForm({ form }: { form: Props["metrics"] }) {
  if (form.failure) return <ErrorState title="Couldn’t load monitoring history." {...form.failure}
    action={<Button onClick={form.retry}>Retry</Button>} />;
  if (!form.data) return <Skeleton label="Loading monitoring history…" />;
  return <section className="cluster-settings-panel cluster-settings-monitoring" aria-labelledby="cluster-settings-monitoring">
    <h2 id="cluster-settings-monitoring">Monitoring history</h2>
    <p>Choose how long to keep each level of metric detail.</p>
    <SettingsForm label="Monitoring history" state={form}>
      <div className="cluster-settings-fields cluster-settings-pair">
        {(["full_days", "hourly_days"] as const).map(field => <NumberField key={field} field={field}
          value={form.value(field)} pending={form.pending} messages={form.messages(field)}
          edit={value => form.edit(field, value)} />)}
      </div>
    </SettingsForm>
  </section>;
}

function Addresses({ data }: { data?: ServiceAddresses }) {
  const vip = data?.nephos_vip;
  return <section className="cluster-settings-panel" aria-labelledby="cluster-settings-addresses">
    <h2 id="cluster-settings-addresses">Service addresses</h2>
    <p>Read-only. Set during activation. Both addresses follow the same leader.</p>
    <dl className="cluster-settings-fields cluster-settings-pair cluster-settings-addresses">
      <div>
        <dt>Strata VIP · Node enrollment</dt>
        <dd>{data?.vip_address ? <code>{data.vip_address}</code> : unavailable}</dd>
      </div>
      <div>
        <dt>Nephos VIP · Dashboard and API</dt>
        <dd>{vip === null ? "Shared with Strata" : vip ? <>
          <code>{vip.address}/{vip.prefix_len}</code><span>VLAN {vip.vlan_id}</span>
        </> : unavailable}</dd>
      </div>
    </dl>
  </section>;
}

export function SettingsView({ access, name, nodes, cluster, metrics, retry }: Props) {
  return <RouteShell scope="public" className="cluster-settings-main">
    <nav className="cluster-settings-crumb" aria-label="Breadcrumb">
      <a href="/admin/overview/">Cluster</a> <span aria-hidden="true">›</span>
      <span aria-current="page">Cluster settings</span>
    </nav>
    <h1>Cluster settings</h1>
    <p className="cluster-settings-intro">Manage control nodes, leader elections, networking and metric retention.</p>
    {access.kind === "loading" && <Skeleton label="Loading cluster settings…" />}
    {access.kind === "denied" && <Alert tone="error">Only administrators can change cluster settings.</Alert>}
    {access.kind === "failed" && <ErrorState title="Couldn’t load cluster settings." {...access.failure}
      action={<Button onClick={retry}>Retry</Button>} />}
    {access.kind === "admin" && <div className="cluster-settings-content">
      <p className="cluster-settings-identity">Cluster name <strong>{name ?? unavailable}</strong></p>
      <div className="cluster-settings-forms">
        <ClusterForm form={cluster} nodes={nodes} />
        <MetricsForm form={metrics} />
      </div>
      <Addresses data={cluster.data} />
    </div>}
  </RouteShell>;
}
