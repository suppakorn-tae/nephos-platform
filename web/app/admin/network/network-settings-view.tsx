import { useEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Skeleton } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { ipv4CidrsOverlap } from "../../../lib/ipv4-cidr";
import { AddIpPool, type ServingInterfaceEditor } from "./add-ip-pool";
import { AddReservedRange } from "./add-reserved-range";
import { IpPoolActions } from "./ip-pool-actions";
import { NetworkEditor, type NetworkEditorState } from "./network-editor";
import { RangeConflict, type RangeConflictState } from "./range-conflict";
import { RemoveReservation } from "./remove-reservation";
import { writeBlock, type Target, type useNetworkSettings } from "./use-network-settings";
import "./network-settings.css";

type Props = Omit<ReturnType<typeof useNetworkSettings>, "editor"> & {
  editor: NetworkEditorState | undefined;
  servingInterface?: ServingInterfaceEditor;
};

// Maps the owner's review-range editor onto the A65 drawer states. The owner
// keeps API calls, access checks and focus return outside this component.
function conflictState(editor: NonNullable<Props["editor"]>, lists: Props["lists"]): RangeConflictState {
  const { detail, problem, target } = editor;
  if (target.kind !== "review-range") return { kind: "loading", name: "the reserved range" };
  if (detail?.kind === "review-range") return { kind: "ready", range: detail.range };
  if (problem) return { kind: "error", message: problem };
  const name = lists?.ranges.find(range => range.id === target.id)?.cidr ?? "the reserved range";
  return { kind: "loading", name };
}
const poolHeaders = ["Name", "Subnet", "Range", "Nodes that can serve it", "In use", "Default", "Actions"];

export function NetworkSettingsView({ lists, editor, busy, error, notice, rangeDraft, setRangeDraft, poolDraft, setPoolDraft,
  open, submit, close, refresh, retryDetail, servingInterface }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  const ranges = useRef<HTMLHeadingElement>(null);
  const pools = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const selectedSection = useRef<HTMLElement | null>(null);
  const visit = useRef(false);
  const ready = !!lists;
  useEffect(() => {
    if (!ready || visit.current) return;
    visit.current = true;
    const tab = new URLSearchParams(window.location.search).get("tab") || window.location.hash.slice(1);
    const section = tab === "reserved-ranges" ? ranges.current : tab === "ip-pools" ? pools.current : null;
    section?.focus();
  }, [ready]);

  useEffect(() => {
    if (!editor && trigger.current) {
      const item = trigger.current;
      trigger.current = null;
      if (item.isConnected) item.focus();
      else (selectedSection.current?.isConnected ? selectedSection.current : title.current)?.focus();
    }
  }, [editor]);

  function begin(button: HTMLButtonElement, target: Target, section: HTMLElement | null) {
    trigger.current = button;
    selectedSection.current = section;
    open(target);
  }

  const conflicts = lists?.ranges.filter(range => range.conflicting_vpcs?.length) ?? [];
  const removal = editor?.target.kind === "remove-range" ? editor : undefined;
  const removalDetail = removal?.detail?.kind === "remove-range" ? removal.detail : undefined;
  const reservationId = removal && "id" in removal.target ? removal.target.id : undefined;
  const reservation = removalDetail?.range ?? lists?.ranges.find(range => range.id === reservationId);
  const remainingReservations = reservation && lists
    ? lists.ranges.filter(range => range.id !== reservation.id && ipv4CidrsOverlap(range.cidr, reservation.cidr))
      .map(range => range.cidr)
    : [];

  return <RouteShell scope="public" className="network-main">
    <nav className="network-crumb" aria-label="Breadcrumb">
      <a href="/admin/overview/">Cluster</a> <span aria-hidden="true">›</span> <span aria-current="page">Network settings</span>
    </nav>
    <div className="network-title">
      <h1 ref={title} tabIndex={-1}>Network settings</h1>
      <Button onClick={refresh} aria-disabled={busy}>Refresh</Button>
    </div>
    <p>Ranges VPCs must avoid, and the pools that pseudo public IPs come from.</p>
    {notice && <Alert>{notice}</Alert>}
    {error && <Alert tone="error">{error}</Alert>}
    {!lists && busy && <Skeleton label="Loading network settings…" />}
    {lists && <>
      <section className="network-panel" aria-labelledby="reserved-ranges">
        <header>
          <h2 ref={ranges} id="reserved-ranges" tabIndex={-1}>Reserved ranges <span>({lists.ranges.length})</span></h2>
          <Button aria-disabled={busy} onClick={event => begin(event.currentTarget, { kind: "add-range" }, ranges.current)}>+ Add range</Button>
        </header>
        {lists.ranges.length ? <table aria-labelledby="reserved-ranges" className="network-ranges" role="table">
          <thead role="rowgroup"><tr role="row">
            {["Range", "Why", "Actions"].map(label => <th role="columnheader" key={label} scope="col">
              <span className={label === "Actions" ? "visually-hidden" : undefined}>{label}</span>
            </th>)}
          </tr></thead>
          <tbody role="rowgroup">{lists.ranges.map(range => <tr key={range.id} role="row">
            <td role="cell" data-label="Range"><code>{range.cidr}</code></td>
            <td role="cell" data-label="Why">{range.label}</td>
            <td role="cell" data-label="Actions" className="network-row-actions">
              <Button className="network-remove" aria-disabled={busy} aria-label={`Remove reservation ${range.cidr}`}
                onClick={event => begin(event.currentTarget, { kind: "remove-range", id: range.id }, ranges.current)}>Remove</Button>
            </td>
          </tr>)}</tbody>
        </table> : <p>No reserved ranges.</p>}
      </section>
      {conflicts.length > 0 && <Alert tone="warning">
        <strong>VPC conflicts</strong> · New VPCs cannot use these ranges. Existing VPCs keep running.
        <ul>{conflicts.map(range => <li key={range.id}>
          <Button className="network-conflict-button" aria-disabled={busy}
            onClick={event => begin(event.currentTarget, { kind: "review-range", id: range.id }, ranges.current)}>
            Review {range.cidr} · {range.conflicting_vpcs?.map(vpc => vpc.name).join(", ")}
          </Button>
        </li>)}</ul>
      </Alert>}
      <section className="network-panel" aria-labelledby="ip-pools">
        <header>
          <h2 ref={pools} id="ip-pools" tabIndex={-1}>Pseudo public IP pools <span>({lists.pools.length})</span></h2>
          <Button aria-disabled={busy} onClick={event => begin(event.currentTarget, { kind: "add-pool" }, pools.current)}>+ Add pool</Button>
        </header>
        {lists.pools.length ? <table aria-labelledby="ip-pools" role="table">
          <thead role="rowgroup"><tr role="row">
            {poolHeaders.map(label => <th role="columnheader" key={label} scope="col">
              <span className={["Actions", "Default"].includes(label) ? "visually-hidden" : undefined}>{label}</span>
            </th>)}
          </tr></thead>
          <tbody role="rowgroup">{lists.pools.map(pool => <tr key={pool.id} role="row">
            <td role="cell" data-label="Name"><strong>{pool.name}</strong></td>
            <td role="cell" data-label="Subnet"><code>{pool.subnet_cidr}</code></td>
            <td role="cell" data-label="Range"><code>{pool.range_start} – {pool.range_end}</code></td>
            <td role="cell" data-label="Nodes that can serve it">{pool.nodes.map(node => node.name).join(", ") || "None"}</td>
            <td role="cell" data-label="In use">
              <span className="network-usage">
                {pool.in_use !== undefined && pool.size !== undefined && pool.size > 0 &&
                  <progress aria-hidden="true" value={pool.in_use} max={pool.size} />}
                {pool.in_use === undefined ? "Unavailable" : pool.size === undefined ? pool.in_use : `${pool.in_use} of ${pool.size}`}
              </span>
            </td>
            <td role="cell" data-label="Default">{pool.is_default && <span className="network-default">Default</span>}</td>
            <td role="cell" data-label="Actions" className="ip-pool-action-cell">
              <IpPoolActions pool={pool} busy={busy} permitted={{
                "edit-pool": (id, button) => begin(button, { kind: "edit-pool", id }, pools.current),
                "default-pool": pool.is_default ? undefined :
                  (id, button) => begin(button, { kind: "default-pool", id }, pools.current),
                "delete-pool": (id, button) => begin(button, { kind: "delete-pool", id }, pools.current),
              }} />
            </td>
          </tr>)}</tbody>
        </table> : <p>No IP pools.</p>}
      </section>
      <p className="network-help">A node can only answer for a pool on a network it is plugged into. New Orbs use the default pool unless they pick another. A pool with addresses in use can’t be deleted.</p>
    </>}
    {editor?.target.kind === "add-range" && <AddReservedRange draft={rangeDraft}
      ready={editor.detail?.kind === "add-range"} busy={busy} problem={editor.problem}
      onChange={setRangeDraft} onSubmit={submit} onClose={close} onRetry={retryDetail} />}
    {editor?.target.kind === "add-pool" && <AddIpPool draft={poolDraft}
      servingInterface={servingInterface}
      nodes={editor.detail?.kind === "add-pool" ? editor.detail.nodes : undefined}
      busy={busy} problem={editor.problem} onChange={setPoolDraft} onSubmit={submit} onClose={close} onRefresh={retryDetail} />}
    {editor?.target.kind === "review-range" &&
      <RangeConflict state={conflictState(editor, lists)} onClose={close} onRetry={retryDetail} />}
    {removal && <RemoveReservation target={reservation} version={removalDetail?.range.etag}
      remainingReservations={remainingReservations} busy={busy} review={removal.review} problem={removal.problem}
      blockedReason={removalDetail && writeBlock(removalDetail)}
      onClose={close} onRetry={retryDetail} onDelete={() => submit({})} />}
    {editor && ["edit-pool", "default-pool", "delete-pool"].includes(editor.target.kind) &&
      <NetworkEditor editor={editor} busy={busy} close={close} submit={submit} retryDetail={retryDetail}
        backToIpPools={() => { trigger.current = pools.current; close(); }} />}
  </RouteShell>;
}
