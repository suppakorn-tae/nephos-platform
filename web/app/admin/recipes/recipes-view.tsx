import { useState } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import type { Field, useRecipes } from "./use-recipes";
import "./recipes.css";

type Owner = ReturnType<typeof useRecipes>;
export function RecipesView({ owner }: { owner: Owner }) {
  const [filter, setFilter] = useState("");
  const rows = owner.page?.items.filter(recipe => `${recipe.name} ${recipe.title}`.toLowerCase().includes(filter.toLowerCase())) ?? [];
  const reason = "Only administrators can change recipes.";
  return <RouteShell scope="public" className="recipes-main">
    <nav aria-label="Breadcrumb"><a href="/admin/overview/">Cluster</a> › Recipes</nav>
    <div className="recipes-title"><h1>Recipes</h1><Button variant="primary" disabled={!owner.admin} title={!owner.admin ? reason : undefined} onClick={() => void owner.open("create")}>Add recipe</Button></div>
    <p>Software users can add when they create an Orb. Nephos ships these six; one file per recipe lists the versions it installs.</p>
    {!owner.admin && !owner.loading && <p>{reason}</p>}
    {owner.loading && <p role="status">Loading recipes…</p>}
    {owner.error && <Alert tone="error">Could not load recipes. {owner.error} <Button onClick={owner.refresh}>Retry</Button></Alert>}
    {owner.page && <section className="recipes-panel" aria-labelledby="recipes-heading">
      <header><h2 id="recipes-heading">Recipes <span>({owner.page.total_size})</span></h2></header>
      <div className="recipes-tools"><label>Filter recipes <input placeholder="Filter recipes" value={filter} onChange={e => setFilter(e.target.value)} /></label><small>Filter applies to this page.</small></div>
      <table><thead><tr>{["Recipe", "Versions", "Works on", "Orbs using it", "Actions"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{rows.map(recipe => <tr key={recipe.id}><th scope="row" data-label="Recipe">{recipe.title}</th><td data-label="Versions">{Array.isArray(recipe.offered_versions) ? recipe.offered_versions.length ? recipe.offered_versions.join(", ") : "None offered" : "Unavailable"}</td><td data-label="Works on">{Array.isArray(recipe.works_on) ? recipe.works_on.length ? recipe.works_on.join(", ") : "None specified" : "Unknown"}</td><td data-label="Orbs using it">Unknown</td><td data-label="Actions"><div className="recipes-actions"><Button aria-label={`Edit ${recipe.title}`} disabled={!owner.admin} title={!owner.admin ? reason : undefined} onClick={() => void owner.open("edit", recipe)}>Edit</Button><Button aria-label={`Delete ${recipe.title}`} disabled={!owner.admin || !recipe.etag} title={!owner.admin ? reason : !recipe.etag ? "This recipe has no version; refresh before deleting." : undefined} onClick={() => void owner.open("delete", recipe)}>Delete</Button></div>{owner.admin && !recipe.etag && <small>Delete unavailable: no version.</small>}</td></tr>)}</tbody></table>
      {!rows.length && <p className="recipes-empty">{filter ? "No recipes match on this page." : "No recipes on this page."}</p>}
      <footer><label>Rows per page <select value={owner.nav.size} onChange={e => owner.resize(Number(e.target.value))}>{[10, 25, 50, 100].map(n => <option key={n}>{n}</option>)}</select></label><span>Page {owner.nav.number} · {owner.page.total_size} total</span><Button disabled={owner.nav.number === 1} onClick={owner.previous}>Previous</Button><Button disabled={!owner.page.next_page_token} onClick={owner.next}>Next</Button></footer>
    </section>}
    {owner.surface && <section className="recipes-detail" aria-labelledby="recipe-detail-title"><header><div><h2 id="recipe-detail-title">{owner.surface === "create" ? "Add recipe" : owner.surface === "edit" ? `${owner.selected?.name}.recipe` : `Delete ${owner.selected?.title}`}</h2>{owner.surface === "edit" && <p>Edit the versions this recipe can install.</p>}</div><Button onClick={owner.close} disabled={owner.pending}>Close</Button></header>
      {owner.notice && <Alert tone="info">{owner.notice}</Alert>}
      {owner.surface === "delete" ? <><p>Remove this recipe from the catalog?</p><Button variant="destructive" disabled={!owner.etag} pending={owner.pending} pendingLabel="Deleting…" onClick={() => void owner.submit()}>Delete recipe</Button></> : <form noValidate onSubmit={e => { e.preventDefault(); void owner.submit(); }}>
        {owner.surface === "create" && (["name", "title", "vendor"] as Field[]).map(field => <FormField key={field} id={`recipe-${field}`} label={{ name: "Name", title: "Title", vendor: "PCI vendor (optional)", file: "Recipe file" }[field]} messages={owner.fields[field]}>{props => <input {...props} value={owner.draft[field]} onChange={e => owner.edit(field, e.target.value)} />}</FormField>)}
        {owner.latest !== undefined && <details open><summary>Latest saved file</summary><pre>{owner.latest}</pre></details>}
        <FormField id="recipe-file" label="Recipe file" messages={owner.fields.file}>{props => <textarea {...props} rows={12} value={owner.draft.file} disabled={owner.pending} onChange={e => owner.edit("file", e.target.value)} />}</FormField>
        {owner.surface === "edit" && <p>Orbs keep the version they were created with.</p>}
        <div className="recipes-actions"><Button type="button" disabled={owner.pending} onClick={owner.close}>Cancel</Button><Button type="submit" variant="primary" disabled={owner.surface === "edit" && !owner.etag} pending={owner.pending} pendingLabel="Saving…">{owner.surface === "create" ? "Create recipe" : "Save"}</Button></div></form>}
    </section>}
  </RouteShell>;
}
