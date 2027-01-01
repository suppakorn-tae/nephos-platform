// Renders the C23 snapshot list and take-snapshot review for the selected Orb.
"use client";

import { ArrowDown, ArrowUp, Camera, ChevronLeft, ChevronRight, HardDrive, RotateCw, Trash2, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { EmptyState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Select, SelectItem } from "../../../components/ui/select";
import type { Page, Ref } from "../../../data/contract";
import type { GetOrbDetails } from "./orb-details";
import "./orb-snapshots.css";

type Target = { project: string; orb: string };

// The generated binding omits takeOrbSnapshot. The owner manages the Idempotency-Key
// and handles the 202 Operation. The review always sends the disks explicitly chosen.
export type TakeOrbSnapshotRequest = {
  target: Target;
  idempotencyKey: string;
  body: { name: string; volume_ids?: string[] };
};

// Display projection of listSnapshots. The owner scopes the read to this Orb
// and supplies the rows and pagination as displayed, including any disk grouping.
export type OrbSnapshotRow = Ref & {
  disks: readonly Ref[];
  created_at: string;
  takenLabel: string;
  created_by?: Ref | null;
  space_used_bytes?: number | null;
};

type SnapshotPage = Page & { items: readonly OrbSnapshotRow[] };
type NameOrder = "name" | "name desc";
type SnapshotAction = "rollback" | "create-volume" | "delete";
type Review = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  idempotencyKey: string;
  initialName?: string;
  blockedReason?: string;
  pending?: boolean;
  failure?: string;
  onTake: (request: TakeOrbSnapshotRequest) => void;
};
type Orb = Pick<GetOrbDetails, "name" | "home_node" | "state" | "volumes">;

export type OrbSnapshotsProps = {
  target: Target;
  orb: Orb;
  page: SnapshotPage;
  pageSize: number;
  pageNumber: number;
  offset: number;
  previousPageToken?: string;
  nameOrder?: NameOrder;
  onNameOrder?: (order: NameOrder) => void;
  onPage?: (pageToken: string) => void;
  onPageSize?: (pageSize: number) => void;
  actions?: Partial<Record<SnapshotAction, (row: OrbSnapshotRow) => void>>;
  /** Supply only when the owner authorizes taking snapshots. */
  review?: Review;
};

const rowActions = [
  { id: "rollback", label: "Roll back", icon: RotateCw },
  { id: "create-volume", label: "Create volume", icon: HardDrive },
  { id: "delete", label: "Delete", icon: Trash2 },
] as const;
const capacity = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

export function OrbSnapshots(props: OrbSnapshotsProps) {
  return <SnapshotView key={JSON.stringify([props.target.project, props.target.orb])} {...props} />;
}

function SnapshotView({ target, orb, page, pageSize, pageNumber, offset, previousPageToken,
  nameOrder, onNameOrder, onPage, onPageSize, actions, review }: OrbSnapshotsProps) {
  const id = useId();
  const entry = useRef<HTMLButtonElement>(null);
  const nextPageToken = page.next_page_token;
  const count = page.items.length;
  const NameArrow = nameOrder === "name desc" ? ArrowUp : ArrowDown;

  return <section className="orb-snapshots" aria-labelledby={id}>
    <header>
      <h2 id={id}>Snapshots <span>({page.total_size})</span></h2>
      <Button ref={entry} variant="primary" aria-haspopup="dialog" aria-disabled={!review}
        onClick={() => review?.onOpenChange(true)}><Camera size={14} aria-hidden="true" />Take snapshot</Button>
    </header>
    {count ? <div className="orb-snapshots-scroll" role="region" aria-label="Snapshot results" tabIndex={0}>
      <table aria-labelledby={id}>
        <thead><tr>
          <th scope="col" aria-sort={nameOrder && (nameOrder === "name" ? "ascending" : "descending")}>
            {onNameOrder ? <Button className="orb-snapshot-plain orb-snapshot-sort" aria-label="Sort by name"
              onClick={() => onNameOrder(nameOrder === "name" ? "name desc" : "name")}>
              Name {nameOrder && <NameArrow size={12} aria-hidden="true" />}
            </Button> : "Name"}
          </th>
          <th scope="col">Disks</th>
          <th scope="col">Taken</th>
          <th scope="col">By</th>
          <th scope="col" className="orb-snapshot-space">Space used</th>
          <th scope="col"><span className="sr-only">Actions</span></th>
        </tr></thead>
        <tbody>{page.items.map(row => <tr key={row.id}>
          <th scope="row">{row.name}</th>
          <td>{row.disks.map(disk => disk.name).join(", ")}</td>
          <td><time dateTime={row.created_at}>{row.takenLabel}</time></td>
          <td>{row.created_by?.name ?? "—"}</td>
          <td className="orb-snapshot-space">{row.space_used_bytes == null ? "—"
            : `${capacity.format(row.space_used_bytes / 2 ** 30)} GiB`}</td>
          <td><div className="orb-snapshot-actions">{rowActions.map(({ id, label, icon: Icon }) => {
            const action = actions?.[id];
            return <Button key={id} className="orb-snapshot-plain" data-action={id} aria-disabled={!action}
              aria-label={`${label} ${row.name}`} onClick={() => action?.(row)}>
              <Icon size={14} aria-hidden="true" />{label}
            </Button>;
          })}</div></td>
        </tr>)}</tbody>
      </table>
    </div> : <EmptyState message="No snapshots yet." />}
    <footer className="orb-snapshot-pagination">
      <div><Label htmlFor={`${id}-size`}>Rows per page</Label>
        <Select id={`${id}-size`} value={pageSize} disabled={!onPageSize}
          onValueChange={value => onPageSize?.(Number(value))}>
          {[...new Set([25, 50, 100, pageSize])].sort((a, b) => a - b).map(size =>
            <SelectItem key={size} value={size}>{size}</SelectItem>)}
        </Select>
      </div>
      <div role="group" aria-label="Snapshot pages">
        <span>{count ? `${offset + 1}–${offset + count}` : "0"} of {page.total_size}</span>
        <Button className="orb-snapshot-plain" aria-label="Previous page" aria-disabled={!onPage || previousPageToken === undefined}
          onClick={() => { if (previousPageToken !== undefined) onPage?.(previousPageToken); }}>
          <ChevronLeft size={14} aria-hidden="true" />
        </Button>
        <span aria-current="page" aria-label={`Page ${pageNumber}`}>{pageNumber}</span>
        <Button className="orb-snapshot-plain" aria-label="Next page" aria-disabled={!onPage || !nextPageToken}
          onClick={() => { if (nextPageToken) onPage?.(nextPageToken); }}>
          <ChevronRight size={14} aria-hidden="true" />
        </Button>
      </div>
    </footer>
    {review?.open && <TakeSnapshotDialog target={target} orb={orb} review={review}
      returnFocus={entry} />}
  </section>;
}

function TakeSnapshotDialog({ target, orb, review, returnFocus }: {
  target: Target; orb: Orb; review: Review; returnFocus: RefObject<HTMLButtonElement | null>;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(review.initialName ?? "");
  const [selected, setSelected] = useState(() => new Set(orb.volumes.map(volume => volume.id)));
  const volumeIds = orb.volumes.filter(volume => selected.has(volume.id)).map(volume => volume.id);
  const snapshotName = name.trim();
  const canTake = snapshotName.length > 0 && snapshotName.length <= 63 && volumeIds.length > 0 && !review.blockedReason;

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = returnFocus.current;
    element?.showModal();
    input.current?.focus();
    return () => {
      element?.close();
      opener?.focus();
    };
  }, [returnFocus]);

  function dismiss() {
    if (review.pending) return;
    dialog.current?.close();
    review.onOpenChange(false);
  }

  return <ModalDialog ref={dialog} className="take-snapshot-dialog" aria-labelledby={id}
    aria-describedby={`${id}-hint`} onCancel={event => { event.preventDefault(); dismiss(); }}>
    <form onSubmit={event => {
      event.preventDefault();
      if (canTake && !review.pending) review.onTake({ target, idempotencyKey: review.idempotencyKey,
        body: { name: snapshotName, volume_ids: volumeIds } });
    }}>
      <div className="take-snapshot-body">
        <header>
          <h2 id={id}>Take a snapshot of {orb.name}</h2>
          <Button className="orb-snapshot-plain" aria-label="Close take snapshot" aria-disabled={review.pending}
            onClick={dismiss}><X size={14} aria-hidden="true" /></Button>
        </header>
        <FormField id={`${id}-name`} label="Name">
          {control => <Input {...control} ref={input} value={name} required maxLength={63}
            readOnly={review.pending} onChange={event => setName(event.target.value)} />}
        </FormField>
        <fieldset>
          <legend>Disks</legend>
          <div className="take-snapshot-disks">
            {orb.volumes.map((volume, index) => {
              const controlId = `${id}-disk-${index}`;
              return <Label key={volume.id} htmlFor={controlId}>
                <Checkbox id={controlId} checked={selected.has(volume.id)} disabled={review.pending}
                  onCheckedChange={checked => setSelected(current => {
                    const next = new Set(current);
                    if (checked) next.add(volume.id);
                    else next.delete(volume.id);
                    return next;
                  })} />
                <span>{volume.name} ({capacity.format(volume.size_gib)} GiB)</span>
              </Label>;
            })}
          </div>
          {orb.volumes.length === 0 && <p>No disks are available to snapshot.</p>}
          {orb.volumes.length > 0 && volumeIds.length === 0 && <p role="status">Select at least one disk.</p>}
        </fieldset>
        <p id={`${id}-hint`} className="take-snapshot-hint">
          {orb.state === "running" && `${orb.name} keeps running. `}
          A snapshot stays on {orb.home_node.name}; use backups for an off-node copy.
        </p>
        {review.blockedReason && <Alert tone="warning">{review.blockedReason}</Alert>}
        {review.failure && <Alert tone="error">{review.failure}</Alert>}
      </div>
      <footer>
        <Button aria-disabled={review.pending} onClick={dismiss}>Cancel</Button>
        <Button variant="primary" type="submit" aria-disabled={!canTake}
          pending={review.pending ?? false} pendingLabel="Taking…">Take snapshot</Button>
      </footer>
    </form>
  </ModalDialog>;
}
