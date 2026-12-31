// Renders C26 from the owning Orb Details flow and delegates the reviewed size choice.
"use client";

import { Info, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { DrawerContent } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { RadioGroup, RadioGroupItem } from "../../../components/ui/radio-group";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { ListSizesOutput, Ref, Size } from "../../../data/contract";
import "./orb-resize.css";

type Capacity = Pick<Size, "millivcpu" | "ram_mib">;
type Target = { project: string; orb: string };
type ResizeMode = "live" | "restart" | "stop_required" | "stopped";

// The generated web binding does not yet include resizeOrb. This is the C26
// projection of ResizeRequest. The owner handles authorization and consent.
export type OrbResizeRequest = {
  target: Target;
  ifMatch: string;
  body: { size: { size_id: string } | Capacity };
};

export type OrbResizeProps = {
  project: string;
  orb: Pick<Ref, "id" | "name">;
  current: Capacity;
  boot: Capacity & { name?: string };
  liveLimit: Capacity;
  power: "running" | "stopped" | "unknown";
  rootDiskGiB?: number;
  sizes: readonly ListSizesOutput["items"][number][];
  ifMatch: string;
  pending?: boolean;
  failure?: string;
  returnFocus: RefObject<HTMLElement | null>;
  /** Omit when resize is unavailable. Stop and restart modes require owner review. */
  onResize?: (request: OrbResizeRequest, mode: ResizeMode) => void;
  onCancel: (target: Target) => void;
};

function formatRam(mib: number) {
  return mib % 1024 === 0 ? `${mib / 1024} GiB` : `${mib} MiB`;
}

const modeLabel: Record<ResizeMode | "current" | "unknown", string> = {
  live: "Live", restart: "Restart required", stop_required: "Stop first", stopped: "While stopped",
  current: "Current", unknown: "Power unknown",
};

export function OrbResize(props: OrbResizeProps) {
  return <ResizeDrawer key={JSON.stringify([props.project, props.orb.id])} {...props} />;
}

function ResizeDrawer({
  project, orb, current, boot, liveLimit, power, rootDiskGiB, sizes, ifMatch, pending, failure,
  returnFocus, onResize, onCancel,
}: OrbResizeProps) {
  const id = useId();
  const choices = sizes.filter(size => size.millivcpu > 0 && size.millivcpu % 1000 === 0);
  const [selection, setSelection] = useState(() => choices.find(size =>
    size.millivcpu === current.millivcpu && size.ram_mib === current.ram_mib)?.id ?? "");
  const [customCpu, setCustomCpu] = useState(String(current.millivcpu / 1000));
  const [customRam, setCustomRam] = useState(String(current.ram_mib));
  const close = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const target = { project, orb: orb.id };
  const editable = !!onResize && !pending && power !== "unknown";
  const custom = selection === "custom";
  const cpu = Number(customCpu);
  const ram = Number(customRam);
  const validCpu = /^[0-9]+$/.test(customCpu) && cpu >= 1 && cpu <= 256;
  const validRam = /^[0-9]+$/.test(customRam) && Number.isSafeInteger(ram) && ram >= 128;
  const catalog = choices.find(size => size.id === selection);
  const selected = custom && validCpu && validRam ? { millivcpu: cpu * 1000, ram_mib: ram } : catalog;

  function mode(size: Capacity) {
    if (size.millivcpu === current.millivcpu && size.ram_mib === current.ram_mib) return "current";
    if (power === "unknown") return "unknown";
    if (power === "stopped") return "stopped";
    if (size.millivcpu < current.millivcpu || size.ram_mib < current.ram_mib) return "stop_required";
    if (size.millivcpu > liveLimit.millivcpu || size.ram_mib > liveLimit.ram_mib) return "restart";
    return "live";
  }
  const selectedMode = selected && mode(selected);
  const actionLabel = selectedMode === "restart" ? "Review restart"
    : selectedMode === "stop_required" ? "Review stop" : "Resize now";

  useEffect(() => {
    const opener = returnFocus.current;
    const frame = requestAnimationFrame(() => {
      const checked = form.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]:enabled');
      const first = form.current?.querySelector<HTMLElement>('[role="radio"]:enabled');
      (checked ?? first ?? close.current)?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      opener?.focus();
    };
  }, [returnFocus]);

  function dismiss() {
    if (!pending) onCancel(target);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editable || !selected || !selectedMode || selectedMode === "current" || selectedMode === "unknown") return;
    const size = catalog ? { size_id: catalog.id } : selected;
    onResize?.({ target, ifMatch, body: { size } }, selectedMode);
  }

  return <>
    <div className="orb-resize-overlay" aria-hidden="true" />
    <DrawerContent className="orb-resize-drawer" aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`} onDismiss={dismiss}>
      <header className="orb-resize-header">
        <div>
          <h2 id={`${id}-title`}>Resize {orb.name}</h2>
          <p id={`${id}-description`}>{boot.name && `${boot.name} · `}{boot.millivcpu / 1000} vCPU · {formatRam(boot.ram_mib)} at boot. Use whole vCPUs only.</p>
        </div>
        <Button ref={close} className="orb-resize-close" aria-label="Close" aria-disabled={pending} onClick={dismiss}>
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <form ref={form} onSubmit={submit} className="orb-resize-form" noValidate>
        <div className="orb-resize-fields">
          {failure && <Alert tone="error">{failure}</Alert>}
          {!onResize && <Alert tone="warning">Resize is unavailable.</Alert>}
          {power === "unknown" && <Alert tone="warning">Confirm the Orb’s power state before resizing.</Alert>}
          <RadioGroup className="orb-resize-sizes" aria-label="Orb size" value={selection}
            onValueChange={setSelection} disabled={!editable}>
            <div className="orb-resize-size-head" aria-hidden="true">
              <span>Size</span><span>vCPU</span><span>RAM</span><span />
            </div>
            {choices.map(size => {
              const availability = mode(size);
              return <Label className="orb-resize-choice" key={size.id}>
                <RadioGroupItem value={size.id}
                  aria-label={`${size.full_name}, ${size.millivcpu / 1000} vCPU, ${formatRam(size.ram_mib)}, ${modeLabel[availability]}`} />
                <span data-current={availability === "current" || undefined}>{size.full_name}</span>
                <span>{size.millivcpu / 1000}</span>
                <span>{formatRam(size.ram_mib)}</span>
                <StatusBadge variant={availability === "live" ? "success" : availability === "current" ? "info" : "neutral"}>
                  {modeLabel[availability]}
                </StatusBadge>
              </Label>;
            })}
            <Label className="orb-resize-choice">
              <RadioGroupItem value="custom" aria-label="Custom size" />
              <span>Custom</span>
              <span>{power === "running" && `≤ ${Math.floor(liveLimit.millivcpu / 1000)}`}</span>
              <span>{power === "running" && `≤ ${formatRam(liveLimit.ram_mib)}`}</span>
              {power === "running" && <StatusBadge variant="success">Live limits</StatusBadge>}
            </Label>
          </RadioGroup>
          {!choices.length && <p className="orb-resize-hint">No catalog sizes for Orbs are available.</p>}
          {custom && <div className="orb-resize-custom">
            <FormField id={`${id}-cpu`} label="vCPU" messages={validCpu ? undefined : ["Enter 1–256 whole vCPUs."]}>
              {control => <Input {...control} inputMode="numeric" value={customCpu} readOnly={!editable}
                onChange={event => setCustomCpu(event.currentTarget.value)} />}
            </FormField>
            <FormField id={`${id}-ram`} label="RAM (MiB)" messages={validRam ? undefined : ["Enter at least 128 whole MiB."]}>
              {control => <Input {...control} inputMode="numeric" value={customRam} readOnly={!editable}
                onChange={event => setCustomRam(event.currentTarget.value)} />}
            </FormField>
          </div>}
          {power === "running" && <Alert>
            <div className="orb-resize-explanation">
              <Info size={14} aria-hidden="true" />
              <span>
                {selectedMode === "live" && <strong>{catalog?.full_name ?? "Custom size"} fits live. </strong>}
                {selectedMode === "stop_required" && <strong>Stop {orb.name} before shrinking. </strong>}
                {selectedMode === "restart" && <strong>{orb.name} needs a restart for this size. </strong>}
                Within boot limits, Orbs can grow live if capacity is available. Larger sizes need a restart. Shrinking needs a stop.
              </span>
            </div>
          </Alert>}
          <div className="orb-resize-disk">
            <FormField id={`${id}-disk`} label="Root disk" hint="Disks only grow.">
              {control => <Input {...control} readOnly value={rootDiskGiB === undefined ? "Unavailable" : `${rootDiskGiB} GiB`} />}
            </FormField>
          </div>
        </div>
        <footer className="orb-resize-footer">
          <Button aria-disabled={pending} onClick={dismiss}>Cancel</Button>
          <Button type="submit" variant="primary" pending={pending ?? false} pendingLabel="Resizing…"
            aria-disabled={!editable || !selectedMode || selectedMode === "current"}>{actionLabel}</Button>
        </footer>
      </form>
    </DrawerContent>
  </>;
}
