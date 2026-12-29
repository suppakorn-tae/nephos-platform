// Renders the A15 size catalog and mounts its action surfaces.
import { useLayoutEffect, useRef, useState } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import { AddSize } from "./add-size";
import { EditSize } from "./edit-size";
import { SizeActions } from "./size-actions";
import type { Field, useSizes } from "./use-sizes";
import "./sizes.css";

type Owner = ReturnType<typeof useSizes>;
export const formatRam = (mib: number) => mib >= 1024 && mib % 1024 === 0 ? `${mib / 1024} GiB` : `${mib} MiB`;
export function SizesView({ owner }: { owner: Owner }) {
  const [filter, setFilter] = useState(""); const [series, setSeries] = useState("");
  const actionTrigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const filterInput = useRef<HTMLInputElement>(null);
  const selectedId = owner.selected?.id;
  useLayoutEffect(() => {
    const trigger = actionTrigger.current;
    if (!trigger) return;
    if (owner.surface) {
      if (owner.surface === "create-series" || owner.surface === "delete") closeButton.current?.focus();
    } else {
      actionTrigger.current = null;
      if (trigger.isConnected && !trigger.disabled) trigger.focus();
      else filterInput.current?.focus();
    }
  }, [owner.surface, selectedId]);

  function openSeries() {
    actionTrigger.current = null;
    owner.open("create-series");
  }

  const rows = owner.page?.items.filter(size => size.full_name.toLowerCase().includes(filter.toLowerCase()) && (!series || size.series === series)) ?? [];
  const seriesOptions = Array.from(new Set(owner.page?.items.map(size => size.series) ?? [])).sort();
  const disabledReason = !owner.admin ? "Only administrators can change sizes." : "This size has no version; refresh before changing it.";
  const editNotice = !owner.admin ? "Only administrators can change sizes. Your draft is preserved." : owner.notice;
  return <RouteShell scope="public" className="sizes-main">
    <nav aria-label="Breadcrumb"><a href="/admin/overview/">Cluster</a> › Sizes</nav>
    <div className="sizes-title">
      <h1>Sizes</h1>
      <div>
        <Button disabled={!owner.admin} title={!owner.admin ? disabledReason : undefined} onClick={openSeries}>Add series</Button>{" "}
        <Button variant="primary" disabled={!owner.admin} title={!owner.admin ? disabledReason : undefined}
          onClick={event => {
            actionTrigger.current = event.currentTarget;
            owner.open("create-size");
          }}>Add size</Button>
      </div>
    </div>
    <p>Orbs use whole vCPUs. Fractional sizes are available only to Sparks and Cubes.</p>
    {!owner.admin && !owner.loading && <p>{disabledReason}</p>}
    {owner.loading && <p role="status">Loading sizes…</p>}
    {owner.error && <Alert tone="error">Could not load sizes. {owner.error} <Button onClick={owner.refresh}>Retry</Button></Alert>}
    {owner.page && <section className="sizes-panel" aria-labelledby="sizes-heading">
      <header><h2 id="sizes-heading">Sizes <span>({owner.page.total_size})</span></h2></header>
      <div className="sizes-tools"><label>Filter sizes <input ref={filterInput} placeholder="Filter sizes" value={filter} onChange={e => setFilter(e.target.value)} /></label>
        <label>Series <select value={series} onChange={e => setSeries(e.target.value)}><option value="">All series</option>{seriesOptions.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
        <Button onClick={() => { setFilter(""); setSeries(""); }}>Clear filters</Button></div>
      <p className="sizes-filter-note">Filters apply to this page.</p>
      <table><thead><tr>{["Size", "vCPU", "RAM", "Orbs using it", "Availability", "Actions"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{rows.map(size => <tr key={size.id}><th scope="row" data-label="Size">{size.full_name}</th><td data-label="vCPU">{size.millivcpu / 1000}</td><td data-label="RAM">{formatRam(size.ram_mib)}</td><td data-label="Orbs using it">{size.workload_count ?? "Unknown"}</td>
          <td data-label="Availability">{size.millivcpu % 1000 !== 0 ? <StatusBadge variant="success">Spark and Cube only</StatusBadge> : size.workload_count != null ? <StatusBadge variant="success">Active</StatusBadge> : "Unknown"}</td>
          <td className="sizes-action-cell" data-label="Actions">
            <SizeActions name={size.full_name} disabledReason={!owner.admin || !size.etag ? disabledReason : undefined}
              onAction={(action, trigger) => {
                actionTrigger.current = trigger;
                owner.open(action, size);
              }} />
          </td></tr>)}</tbody></table>
      {!rows.length && <p className="sizes-empty">No sizes match on this page.</p>}
      <footer><label>Rows per page <select value={owner.nav.size} onChange={e => owner.resize(Number(e.target.value))}>{[10, 25, 50, 100].map(n => <option key={n}>{n}</option>)}</select></label><span>Page {owner.nav.number} · {owner.page.total_size} total</span><Button disabled={owner.nav.number === 1} onClick={owner.previous}>Previous</Button><Button disabled={!owner.page.next_page_token} onClick={owner.next}>Next</Button></footer>
    </section>}
    <p>Editing a size leaves existing allocations unchanged.</p>
    {owner.surface === "create-size" && <AddSize draft={owner.draft} fields={owner.fields}
      pending={owner.pending} canSubmit={owner.admin} checkingPermission={owner.loading} onCheckPermission={owner.refresh}
      notice={owner.admin ? owner.notice : owner.error ? "Could not confirm permission." : disabledReason} onEdit={owner.edit}
      onClose={owner.close} onSubmit={owner.submit} />}
    {owner.surface === "edit" && owner.selected && <EditSize current={owner.selected} draft={owner.draft} fields={owner.fields}
      pending={owner.pending} canSubmit={owner.canEditSize} reviewing={owner.reviewingEdit}
      notice={editNotice || (owner.error ? "Could not confirm permission. Close the editor and refresh the catalog." : "")}
      onEdit={owner.edit} onClose={owner.close} onSubmit={owner.submit} />}
    {(owner.surface === "create-series" || owner.surface === "delete") && <section className="sizes-detail" aria-labelledby="size-detail-title"
      onKeyDown={event => {
        if (event.key === "Escape" && actionTrigger.current && !owner.pending) owner.close();
      }}><header><h2 id="size-detail-title">{owner.surface === "create-series" ? "Add size" : `Delete ${owner.selected?.full_name}`}</h2><Button ref={closeButton} onClick={owner.close} disabled={owner.pending}>Close</Button></header>
      {owner.notice && <Alert tone="info">{owner.notice}</Alert>}
      {owner.surface === "delete" ? <><p>This size will disappear from the catalog. Existing allocations stay unchanged.</p><Button variant="destructive" disabled={!owner.selected?.etag} pending={owner.pending} pendingLabel="Deleting…" onClick={() => void owner.submit()}>Delete size</Button></> : <form noValidate onSubmit={e => { e.preventDefault(); void owner.submit(); }}>
        {(["series", "name", "millivcpu", "ram_mib"] as const satisfies readonly Field[]).map(field => <FormField key={field} id={`size-${field}`} label={{ series: "Series", name: "Name", millivcpu: "CPU (millicpu)", ram_mib: "RAM (MiB)" }[field]} messages={owner.fields[field]}>{props => <input {...props} type={field === "series" || field === "name" ? "text" : "number"} min={field === "millivcpu" || field === "ram_mib" ? 1 : undefined} step={1} value={owner.draft[field]} onChange={e => owner.edit(field, e.target.value)} />}</FormField>)}
        <Button type="submit" variant="primary" pending={owner.pending} pendingLabel="Saving…">Create size</Button></form>}
    </section>}
  </RouteShell>;
}
