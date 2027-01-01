// C38 renders the retry-placement draft and delegates the retryOrb request to its owner.
"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { DrawerContent } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Select, SelectItem } from "../../../components/ui/select";
import type { Ref, Size } from "../../../data/contract";
import "./retry-placement.css";

type Target = { project: string; orb: string };
type Capacity = Pick<Size, "millivcpu" | "ram_mib">;

// The generated web binding does not yet include retryOrb. These are the C38
// projections of RetryRequest and OrbSizeChoice from api/nephos-api.yaml. The
// owner handles the API call, the idempotency key and the 412 review.
export type OrbRetryRequest = {
  target: Target;
  ifMatch: string;
  idempotencyKey: string;
  body: { size?: { size_id: string } | Capacity };
};

export type RetryPlacementProps = {
  project: string;
  orb: Pick<Ref, "id" | "name">;
  /** Catalog sizes from listSizes. Orbs retry with whole vCPUs only (OrbSizeChoice). */
  sizes: readonly Size[];
  /** Capacity the failed request asked for; drives the helper copy. */
  previous: Capacity;
  ifMatch: string;
  idempotencyKey: string;
  /** The owner's draft: the catalog size the drawer starts from. */
  initialSizeId?: string;
  pending?: boolean;
  failure?: string;
  returnFocus: RefObject<HTMLElement | null>;
  /** Omit when retryOrb is not allowed for the current role. */
  onRetry?: (request: OrbRetryRequest) => void;
  onCancel: (target: Target) => void;
};

function formatRam(mib: number) {
  return mib % 1024 === 0 ? `${mib / 1024} GiB` : `${mib} MiB`;
}

export function RetryPlacement(props: RetryPlacementProps) {
  return <RetryDrawer key={JSON.stringify([props.project, props.orb.id])} {...props} />;
}

function RetryDrawer({
  project, orb, sizes, previous, ifMatch, idempotencyKey, initialSizeId, pending, failure,
  returnFocus, onRetry, onCancel,
}: RetryPlacementProps) {
  const id = useId();
  const choices = sizes.filter(size => size.millivcpu > 0 && size.millivcpu % 1000 === 0);
  const [sizeId, setSizeId] = useState(() =>
    choices.find(size => size.id === initialSizeId)?.id ?? choices[0]?.id ?? "");
  const close = useRef<HTMLButtonElement>(null);
  const sizeSelect = useRef<HTMLButtonElement>(null);
  const target = { project, orb: orb.id };
  const editable = !!onRetry && !pending;
  const selected = choices.find(size => size.id === sizeId);

  useEffect(() => {
    const opener = returnFocus.current;
    const frame = requestAnimationFrame(() => {
      (editable ? sizeSelect.current : close.current)?.focus();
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
    if (!editable || !selected) return;
    onRetry?.({ target, ifMatch, idempotencyKey, body: { size: { size_id: selected.id } } });
  }

  return <>
    <div className="retry-placement-overlay" aria-hidden="true" />
    <DrawerContent className="retry-placement-drawer" aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`} onDismiss={dismiss}>
      <header className="retry-placement-header">
        <div>
          <h2 id={`${id}-title`}>Retry placement</h2>
          <p id={`${id}-description`}>Orbs / Retry</p>
        </div>
        <Button ref={close} className="retry-placement-close" aria-label="Close retry placement"
          title="Close" aria-disabled={pending} onClick={dismiss}>
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <form onSubmit={submit} className="retry-placement-form" noValidate>
        <div className="retry-placement-fields">
          {failure && <Alert tone="error">{failure}</Alert>}
          {!onRetry && <Alert tone="warning">Retry is unavailable.</Alert>}
          <FormField id={`${id}-orb`} label="Orb">
            {control => <Input {...control} readOnly value={orb.name} />}
          </FormField>
          <FormField id={`${id}-size`} label="Size · whole vCPUs only">
            {control => <Select {...control} ref={sizeSelect} value={sizeId} required disabled={!editable}
              onValueChange={setSizeId}>
              {!choices.length && <SelectItem value="" disabled>No catalog sizes</SelectItem>}
              {choices.map(size => <SelectItem key={size.id} value={size.id}>
                {`${size.full_name} · ${size.millivcpu / 1000} vCPU · ${formatRam(size.ram_mib)}`}
              </SelectItem>)}
            </Select>}
          </FormField>
          <FormField id={`${id}-node`} label="Node">
            {control => <Select {...control} value="automatic" disabled onValueChange={() => {}}>
              <SelectItem value="automatic">Automatic</SelectItem>
            </Select>}
          </FormField>
          <p className="retry-placement-note">
            The last request needed {formatRam(previous.ram_mib)} of RAM. Nephos checks capacity again when you retry.
          </p>
        </div>
        <footer className="retry-placement-footer">
          <Button aria-disabled={pending} onClick={dismiss}>Cancel</Button>
          <Button type="submit" variant="primary" pending={pending ?? false} pendingLabel="Retrying…"
            aria-disabled={!editable || !selected}>Retry</Button>
        </footer>
      </form>
    </DrawerContent>
  </>;
}
