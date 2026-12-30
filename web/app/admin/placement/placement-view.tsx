// Renders A10 placement controls and a node's current admission headroom.
import { Input } from "../../../components/ui/input.tsx";
import { useEffect, useRef, useState } from "react";
import { Alert } from "../../../components/feedback/alert";
import { ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import type { ClusterOverview } from "../../../data/contract";
import {
  parsePlacementField, placementBounds, placementFields,
  type PlacementField, type placementDefaults, type usePlacement,
} from "./use-placement";
import "./placement.css";

const fields: Record<PlacementField, { label: string; unit?: string; hint?: string }> = {
  cpu_overcommit: { label: "CPU overcommit", unit: "×", hint: "Override CPU per node." },
  disk_overcommit: { label: "Disk overcommit", unit: "×", hint: "Override disk per pool." },
  host_reserve_base_mib: { label: "Base RAM", unit: "GiB" },
  host_reserve_per_vm_mib: { label: "RAM per running Orb", unit: "MiB", hint: "Grows with each running Orb." },
  host_reserve_millivcpu: { label: "Host CPU reserve", unit: "vCPU", hint: "Set to 0 to use all threads for placement." },
  live_growth_factor: { label: "Orbs can grow live to", unit: "× boot", hint: "Larger resizes need a restart." },
  control_plane_cpu_weight: { label: "Control plane" },
  system_cpu_weight: { label: "System services" },
  workload_cpu_weight: { label: "All workloads" },
};

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 3 });
const format = (value: number) => number.format(value);
const gib = (mib: number) => format(mib / 1024) + " GiB";
const unavailable = "Unavailable";

function reading(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function PlacementSummary({ overview, saved }: { overview?: ClusterOverview; saved: typeof placementDefaults }) {
  const nodes = overview?.nodes?.filter(node => typeof node?.name === "string" && node.name) ?? [];
  const node = nodes.find(node => node.id === overview?.status.leader?.id)
    ?? nodes.find(node => node.health === "ready") ?? nodes[0];
  const threads = reading(node?.cpu_threads);
  const cpuAllocated = reading(node?.allocated?.millivcpu);
  const ram = reading(node?.ram_mib);
  const ramAllocated = reading(node?.allocated?.ram_mib);
  // Orbs are the only workload kind in MVP 1.
  const running = reading(node?.allocated?.running_workloads);
  const override = node?.cpu_overcommit;
  const hasOverride = typeof override === "number" && Number.isFinite(override) && override >= 1;
  const ratio = hasOverride ? override : saved.cpu_overcommit;
  const reserve = saved.host_reserve_millivcpu / 1000;
  const rawLimit = threads === undefined ? undefined
    : Math.floor(Math.max(0, threads * 1000 - saved.host_reserve_millivcpu) * ratio);
  const limit = reading(rawLimit);
  const cpuInputs = (threads === undefined ? "threads" : format(threads)) + " − " + format(reserve);
  const cpuFormula = (threads !== undefined && threads < reserve ? "max(0, " : "(")
    + cpuInputs + ") × " + format(ratio);
  const ramReserve = running === undefined ? undefined
    : saved.host_reserve_base_mib + saved.host_reserve_per_vm_mib * running;
  const ramFormula = gib(saved.host_reserve_base_mib) + " + " + (running ?? "running Orbs")
    + " × " + format(saved.host_reserve_per_vm_mib) + " MiB";
  const ramFree = ram === undefined || ramReserve === undefined || ramAllocated === undefined ? undefined
    : Math.max(0, ram - ramReserve - ramAllocated);

  return <section className="placement-panel" aria-labelledby="placement-summary">
    <header className="placement-panel-heading">
      <h2 id="placement-summary">{node ? node.name + " right now" : "Node headroom summary"}</h2>
      <p>How these settings add up</p>
    </header>
    <dl className="placement-summary">
      <div><dt>Threads</dt><dd>{threads === undefined ? unavailable : format(threads)}</dd></div>
      <div><dt>vCPU limit</dt><dd>
        {limit !== undefined && <>{format(limit / 1000)} = </>}{cpuFormula}
        {hasOverride && <small>Uses the node’s CPU overcommit override.</small>}
      </dd></div>
      <div><dt>vCPU usage</dt><dd>
        {cpuAllocated === undefined ? "Allocation unavailable" : format(cpuAllocated / 1000) + " allocated"}
        {" · "}
        {limit === undefined || cpuAllocated === undefined ? "vCPU limit − allocated"
          : format(Math.max(0, limit - cpuAllocated) / 1000) + " free"}
      </dd></div>
      <div><dt>RAM</dt><dd>{ram === undefined ? unavailable : gib(ram)}</dd></div>
      <div><dt>RAM reserve</dt><dd>{ramReserve === undefined ? ramFormula : gib(ramReserve) + " (" + ramFormula + ")"}</dd></div>
      <div><dt>RAM allocated</dt><dd>{ramAllocated === undefined ? unavailable : gib(ramAllocated)}</dd></div>
      <div><dt>Free RAM</dt><dd>{ramFree === undefined
        ? (ram === undefined ? "RAM" : gib(ram)) + " − reserve − "
          + (ramAllocated === undefined ? "allocated" : gib(ramAllocated))
        : <strong>{gib(ramFree)}</strong>}</dd></div>
      <div><dt>Pick order</dt><dd>Most free RAM first</dd></div>
    </dl>
  </section>;
}

type PlacementProps = ReturnType<typeof usePlacement>;

export function PlacementView({
  read, overview, saved, draft, dirty, pending, conflict, rejection,
  edit, cancel, save, retry, retryConflict,
}: PlacementProps) {
  const [touched, setTouched] = useState<ReadonlySet<PlacementField>>(new Set());
  const controls = useRef<Partial<Record<PlacementField, HTMLInputElement | null>>>({});
  const firstRejected = rejection?.firstField;

  useEffect(() => {
    if (firstRejected && !pending) controls.current[firstRejected]?.focus();
  }, [firstRejected, pending]);

  useEffect(() => setTouched(new Set()), [saved]);

  function renderField(field: PlacementField) {
    if (!draft) return null;
    const { label, unit, hint } = fields[field];
    const { min, max, step } = placementBounds[field];
    const value = draft[field];
    const local = touched.has(field) ? parsePlacementField(field, value).error : undefined;
    const messages = [...(rejection?.fields.get("/placement/" + field) ?? [])];
    if (local) messages.push(local);

    return <FormField id={"placement-" + field} label={<>{label}{unit && <span className="visually-hidden">
      {" (" + unit + ")"}
    </span>}</>} hint={hint} messages={messages}>
      {control => <div className="placement-input">
        <Input {...control} ref={node => { controls.current[field] = node; }} type="number"
          inputMode={step === 1 ? "numeric" : "decimal"} min={min} max={max} step={step}
          value={value} readOnly={pending} data-unit={unit}
          onChange={event => edit(field, event.target.value)}
          onBlur={event => {
            // The action handles validation or reset. Keep its position stable through the click.
            if (!event.relatedTarget?.closest(".placement-actions")) {
              setTouched(previous => new Set([...previous, field]));
            }
          }} />
        {unit && <span aria-hidden="true" className="placement-unit">{unit}</span>}
      </div>}
    </FormField>;
  }

  function cancelDraft() {
    cancel();
    setTouched(new Set());
    controls.current.cpu_overcommit?.focus();
  }

  function submitDraft() {
    if (!draft) return;
    const firstInvalid = placementFields.find(field => parsePlacementField(field, draft[field]).error);
    if (firstInvalid) {
      setTouched(new Set(placementFields));
      controls.current[firstInvalid]?.focus();
      return;
    }
    save();
  }

  return <RouteShell scope="public" className="placement-main">
    <nav className="placement-crumb" aria-label="Breadcrumb">
      <a href="/admin/overview/">Cluster</a> <span aria-hidden="true">›</span> <span aria-current="page">Placement</span>
    </nav>
    <h1>Placement</h1>
    <p className="placement-intro">Nephos picks the eligible node with the most free RAM unless you choose one.</p>
    {read.kind === "loading" && <Skeleton label="Loading placement settings…" />}
    {read.kind === "denied" && <Alert tone="error">Only administrators can change placement settings.</Alert>}
    {read.kind === "failed" && <ErrorState title={read.title} instruction={read.instruction}
      requestId={read.requestId} action={<Button onClick={retry}>Retry</Button>} />}
    {saved && draft && <form noValidate onSubmit={event => { event.preventDefault(); submitDraft(); }}>
      {conflict === "refreshing" && <Alert tone="info">Refreshing placement settings…</Alert>}
      {conflict === "review" && <Alert tone="warning">
        Placement settings changed since you opened this page. We refreshed the settings and kept your edits.
        Review them before saving again.
      </Alert>}
      {conflict === "refreshFailed" && <Alert tone="error" action={<Button onClick={retryConflict}>Retry refresh</Button>}>
        Couldn’t refresh placement settings. Your edits are still here. Refresh before saving again.
      </Alert>}
      {!!rejection?.messages.length && <Alert tone="error">
        {rejection.messages.map((message, index) => <p key={index}>{message}</p>)}
        {rejection.requestId && <p>Request ID {rejection.requestId}</p>}
      </Alert>}
      <div className="placement-grid">
        <div className="placement-column">
          <section className="placement-panel" aria-labelledby="placement-defaults">
            <h2 id="placement-defaults">Cluster defaults</h2>
            <div className="placement-fields">
              {renderField("cpu_overcommit")}
              {renderField("disk_overcommit")}
              <div className="form-field">
                <span className="form-field-label">RAM</span>
                <p className="placement-fixed">1× · never overcommitted</p>
              </div>
            </div>
          </section>
          <section className="placement-panel" aria-labelledby="placement-headroom">
            <header className="placement-panel-heading">
              <h2 id="placement-headroom">Node headroom</h2>
              <p>Reserved for the host on each node</p>
            </header>
            <div className="placement-fields">
              {renderField("host_reserve_base_mib")}
              {renderField("host_reserve_per_vm_mib")}
              {renderField("host_reserve_millivcpu")}
            </div>
          </section>
          <section className="placement-panel" aria-labelledby="placement-growth">
            <h2 id="placement-growth">Live growth</h2>
            <div className="placement-fields">{renderField("live_growth_factor")}</div>
          </section>
          <Alert tone="info">
            <strong>Existing Orbs keep their resources.</strong> New requests must fit the updated limits.
          </Alert>
        </div>
        <div className="placement-column">
          <PlacementSummary overview={overview} saved={saved} />
          <section className="placement-panel" aria-labelledby="placement-weights">
            <h2 id="placement-weights">CPU weights</h2>
            <p>Higher weights give a group more CPU when groups compete.</p>
            <div className="placement-weights">
              {renderField("control_plane_cpu_weight")}
              {renderField("system_cpu_weight")}
              {renderField("workload_cpu_weight")}
            </div>
            <p>Use whole numbers from 1 to 10,000. Idle CPU stays available.</p>
            <p>Weights do not guarantee a minimum share.</p>
          </section>
        </div>
      </div>
      <footer className="placement-actions">
        <Button disabled={pending} onClick={cancelDraft}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…"
          aria-disabled={!dirty || conflict === "refreshFailed"}>Save</Button>
      </footer>
    </form>}
  </RouteShell>;
}
