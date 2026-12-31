// Renders the C27 cold move review and delegates selection and submission to its owner.
"use client";

import { Info, X } from "lucide-react";
import { useEffect, useId, useRef, type FormEvent, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { DrawerContent } from "../../../components/ui/dialog";
import { Label } from "../../../components/ui/label";
import { RadioGroup, RadioGroupItem } from "../../../components/ui/radio-group";
import type { Page, Problem, Ref, Violation } from "../../../data/contract";
import type { GetOrbDetails } from "./orb-details";
import "./orb-move.css";

type Target = { project: string; orb: string };

// OpenAPI projections for the operations that are absent from the web binding.
type NodeSummary = Ref & { up: boolean; free_millivcpu?: number; free_ram_mib?: number };
type NodeFit = Omit<NodeSummary, "id" | "name"> & {
  node: Ref;
  fits: boolean;
  free_disk_gib?: number;
  reason?: string | null;
};
type MovePlan = {
  targets: readonly NodeFit[];
  violations: readonly Violation[];
  copy_bytes?: number;
  estimated_downtime_s?: number;
  public_ip_kept?: boolean;
};

export type OrbMoveIntent = {
  target: Target;
  ifMatch: string;
  body: { node_id: string };
};

export type OrbMoveProps = {
  target: Target;
  orb: Pick<GetOrbDetails, "name" | "state" | "home_node" | "interface" | "volumes" | "device" | "etag">;
  nodes?: Page & { items: readonly NodeSummary[] };
  selectedNodeId?: string;
  /** Validation result for the given destination and reviewed Orb version. */
  review?: { nodeId: string; ifMatch: string; plan: MovePlan };
  returnFocus: RefObject<HTMLElement | null>;
  blockedReason?: string;
  failure?: Problem;
  pending?: boolean;
  onSelectNode: (intent: OrbMoveIntent) => void;
  /** Omit without permission. The caller owns request headers and operation tracking. */
  onMove?: (intent: OrbMoveIntent) => void;
  onCancel: (target: Target) => void;
};

function gib(value: number) {
  return `${Number(value.toFixed(2))} GiB`;
}

export function OrbMove({
  target, orb, nodes, selectedNodeId, review, returnFocus, blockedReason, failure,
  pending, onSelectNode, onMove, onCancel,
}: OrbMoveProps) {
  const title = useId();
  const description = useId();
  const hint = useId();
  const drawer = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const running = orb.state === "running";
  const source = orb.home_node;
  const currentReview = review?.ifMatch === orb.etag ? review : undefined;
  const fits = new Map(currentReview?.plan.targets.map(fit => [fit.node.id, fit]));
  const candidates = (nodes?.items ?? []).filter(node => node.id !== source.id && node.up);
  const down = nodes?.items.filter(node => node.id !== source.id && !node.up) ?? [];
  const selected = candidates.find(node => node.id === selectedNodeId);
  const selectedFit = selected && fits.get(selected.id);
  const plan = selected && currentReview?.nodeId === selected.id ? currentReview.plan : undefined;
  const blocked = blockedReason
    ?? (orb.device ? `Detach ${orb.device.name} before moving this Orb.` : undefined)
    ?? (!running && orb.state !== "stopped" ? "Confirm the Orb’s power state before moving it." : undefined)
    ?? (!onMove ? "Move is unavailable." : undefined);
  const stale = failure?.status === 412;
  const editable = !blocked && !pending && !stale;
  const ready = editable && !!plan && plan.violations.length === 0 && selectedFit?.fits === true && selectedFit.up;
  const copy = orb.volumes.map(volume => `${gib(volume.size_gib)} ${volume.kind}`).join(" + ");
  const seconds = plan?.estimated_downtime_s;
  const ip = orb.interface?.public_ip?.address;

  useEffect(() => {
    const opener = returnFocus.current;
    const frame = requestAnimationFrame(() => {
      const checked = drawer.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]:enabled');
      const first = drawer.current?.querySelector<HTMLElement>('[role="radio"]:enabled');
      (checked ?? first ?? close.current)?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      opener?.focus();
    };
  }, [returnFocus]);

  function intent(nodeId: string): OrbMoveIntent {
    return { target, ifMatch: orb.etag, body: { node_id: nodeId } };
  }

  function dismiss() {
    if (!pending) onCancel(target);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready && selected) onMove?.(intent(selected.id));
  }

  return <>
    <div className="orb-move-overlay" aria-hidden="true" />
    <DrawerContent ref={drawer} className="orb-move-drawer" aria-labelledby={title}
      aria-describedby={description} onDismiss={dismiss}>
      <header className="orb-move-header">
        <div>
          <h2 id={title}>Move {orb.name} to another node</h2>
          <p id={description}>{running ? `${orb.name} stops, its disks copy over, then it starts there.`
            : "Nephos copies the Orb’s disks to the destination node."}</p>
        </div>
        <Button ref={close} className="orb-move-close" aria-label="Close" aria-disabled={pending} onClick={dismiss}>
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <form className="orb-move-form" onSubmit={submit}>
        <div className="orb-move-body">
          {failure && <Alert tone="error">
            {stale ? "Orb details changed. Refresh and review the move again." : failure.detail || failure.title}
            {failure.request_id && <div>Request ID <code>{failure.request_id}</code></div>}
          </Alert>}
          {blocked && <Alert tone="warning">{blocked}</Alert>}
          <div>
            {candidates.length > 0 && <RadioGroup className="orb-move-nodes" aria-label="Destination node"
              aria-describedby={hint} value={selected?.id ?? ""} disabled={!editable}
              onValueChange={nodeId => onSelectNode(intent(nodeId))}>
              <div className="orb-move-columns" aria-hidden="true">
                <span>Node</span><span>Free vCPU</span><span>Free RAM</span><span>Pool free</span>
              </div>
              {candidates.map(node => {
                const fit = fits.get(node.id);
                const reason = fit && (!fit.up ? "Down" : !fit.fits ? fit.reason || "Doesn’t fit" : undefined);
                const cpu = fit?.free_millivcpu ?? node.free_millivcpu;
                const ram = fit?.free_ram_mib ?? node.free_ram_mib;
                const cpuText = cpu === undefined ? undefined : String(cpu / 1000);
                const ramText = ram === undefined ? undefined : gib(ram / 1024);
                const poolText = fit?.free_disk_gib === undefined ? undefined : gib(fit.free_disk_gib);
                const name = [
                  node.name, `free vCPU ${cpuText ?? "unavailable"}`, `free RAM ${ramText ?? "unavailable"}`,
                  reason ?? `pool free ${poolText ?? "unavailable"}`,
                ].join(", ");
                return <Label key={node.id} className="orb-move-choice">
                  <RadioGroupItem value={node.id} disabled={!!reason} aria-label={name} />
                  <span>{node.name}</span>
                  <span><small>Free vCPU</small>{cpuText ?? "—"}</span>
                  <span><small>Free RAM</small>{ramText ?? "—"}</span>
                  <span>{!reason && <small>Pool free</small>}{reason ?? poolText ?? "—"}</span>
                </Label>;
              })}
            </RadioGroup>}
            <p className="orb-move-hint" id={hint}>
              {orb.name} is already on {source.name}.
              {down.map(node => ` ${node.name} is down.`)}
              {!nodes ? " Destination nodes are unavailable." : candidates.length === 0 ? " No destination nodes are available." : ""}
            </p>
          </div>
          {selected && !plan && editable && <p className="orb-move-hint">Waiting for a move plan.</p>}
          {!!plan?.violations.length && <Alert tone="warning">
            {plan.violations.map((violation, index) => <div key={index}>{violation.message}</div>)}
          </Alert>}
          <dl className="orb-move-impact">
            <dt>Copies</dt><dd>{copy || "Unavailable"}
              {plan?.copy_bytes !== undefined && <div className="orb-move-hint">Estimated transfer {gib(plan.copy_bytes / 1024 ** 3)}</div>}
            </dd>
            <dt>Downtime</dt><dd>{seconds === undefined ? "Unavailable"
              : seconds >= 60 ? `About ${Math.ceil(seconds / 60)} min` : `About ${seconds} s`}</dd>
            <dt>Pseudo public IP</dt><dd>{ip ? <>
              {plan?.public_ip_kept === true ? "Stays " : plan?.public_ip_kept === false ? "Changes from " : "Current "}
              <code>{ip}</code>
            </> : orb.interface ? "None" : "Unavailable"}</dd>
          </dl>
          <Alert className="feedback-alert orb-move-notice">
            <div className="orb-move-info"><Info size={14} aria-hidden="true" /><strong>Live migration isn’t available yet.</strong></div>
          </Alert>
        </div>
        <footer className="orb-move-footer">
          <Button aria-disabled={pending} onClick={dismiss}>Cancel</Button>
          <Button type="submit" variant="primary" aria-disabled={!ready} pending={pending ?? false} pendingLabel="Moving…">
            {running ? "Stop and move" : "Move"}
          </Button>
        </footer>
      </form>
    </DrawerContent>
  </>;
}
