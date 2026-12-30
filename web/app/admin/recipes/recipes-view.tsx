import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../../../components/ui/collapsible.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { Textarea } from "../../../components/ui/textarea.tsx";
import { useState } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { AddRecipe } from "./add-recipe";
import { DeleteRecipe } from "./delete-recipe";
import { recipePermissionMessage, type useRecipes } from "./use-recipes";
import "./recipes.css";

type Owner = ReturnType<typeof useRecipes>;
export function RecipesView({ owner }: { owner: Owner }) {
  const [filter, setFilter] = useState("");
  const rows = owner.page?.items.filter(recipe => `${recipe.name} ${recipe.title}`.toLowerCase().includes(filter.toLowerCase())) ?? [];
  const reason = recipePermissionMessage;
  return <RouteShell scope="public" className="recipes-main">
    <nav aria-label="Breadcrumb"><a href="/admin/overview/">Cluster</a> › Recipes</nav>
    <div className="recipes-title"><h1>Recipes</h1><Button variant="primary" aria-disabled={!owner.admin} title={!owner.admin ? reason : undefined} onClick={() => void owner.open("create")}>Add recipe</Button></div>
    <p>Software users can add when they create an Orb. Nephos ships these six; one file per recipe lists the versions it installs.</p>
    {!owner.admin && !owner.loading && <p>{reason}</p>}
    {owner.loading && <p role="status">Loading recipes…</p>}
    {owner.error && <Alert tone="error">Could not load recipes. {owner.error} <Button onClick={owner.refresh}>Retry</Button></Alert>}
    {owner.page && <section className="recipes-panel" aria-labelledby="recipes-heading">
      <header><h2 id="recipes-heading">Recipes <span>({owner.page.total_size})</span></h2></header>
      <div className="recipes-tools"><Label>Filter recipes <Input placeholder="Filter recipes" value={filter} onChange={e => setFilter(e.target.value)} /></Label><small>Filter applies to this page.</small></div>
      <table><thead><tr>{["Recipe", "Versions", "Works on", "Orbs using it", "Actions"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{rows.map(recipe => <tr key={recipe.id}><th scope="row" data-label="Recipe">{recipe.title}</th><td data-label="Versions">{Array.isArray(recipe.offered_versions) ? recipe.offered_versions.length ? recipe.offered_versions.join(", ") : "None offered" : "Unavailable"}</td><td data-label="Works on">{Array.isArray(recipe.works_on) ? recipe.works_on.length ? recipe.works_on.join(", ") : "None specified" : "Unknown"}</td><td data-label="Orbs using it">Unknown</td><td data-label="Actions"><div className="recipes-actions"><Button aria-label={`Edit ${recipe.title}`} disabled={!owner.admin} title={!owner.admin ? reason : undefined} onClick={() => void owner.open("edit", recipe)}>Edit</Button><Button aria-label={`Delete ${recipe.title}`} aria-disabled={!owner.admin || !recipe.etag} title={!owner.admin ? reason : !recipe.etag ? "This recipe has no version; refresh before deleting." : undefined} onClick={() => void owner.open("delete", recipe)}>Delete</Button></div>{owner.admin && !recipe.etag && <small>Delete unavailable: no version.</small>}</td></tr>)}</tbody></table>
      {!rows.length && <p className="recipes-empty">{filter ? "No recipes match on this page." : "No recipes on this page."}</p>}
      <footer><Label>Rows per page <Select value={owner.nav.size} onValueChange={next => owner.resize(Number(next))}>{[10, 25, 50, 100].map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}</Select></Label><span>Page {owner.nav.number} · {owner.page.total_size} total</span><Button disabled={owner.nav.number === 1} onClick={owner.previous}>Previous</Button><Button disabled={!owner.page.next_page_token} onClick={owner.next}>Next</Button></footer>
    </section>}
    {owner.surface === "create" && <AddRecipe draft={owner.draft} fields={owner.fields} canSubmit={owner.admin}
      pending={owner.pending} notice={owner.notice} onEdit={owner.edit} onClose={owner.close}
      onSubmit={() => void owner.submit()} />}
    {owner.surface === "delete" && owner.selected && <DeleteRecipe target={owner.selected}
      impact="It will no longer be offered when creating an Orb. This does not uninstall software inside existing guests."
      pending={owner.pending} notice={owner.notice} review={owner.deleteReview}
      blockedReason={!owner.admin ? reason : !owner.etag ? owner.notice || "This recipe has no version. Close and refresh before deleting." : undefined}
      onClose={owner.close} onConfirm={() => void owner.submit()} />}
    {owner.surface === "edit" && <section className="recipes-detail" aria-labelledby="recipe-detail-title"><header><div><h2 id="recipe-detail-title">{owner.selected?.name}.recipe</h2><p>Edit the versions this recipe can install.</p></div><Button onClick={owner.close} disabled={owner.pending}>Close</Button></header>
      {owner.notice && <Alert tone="info">{owner.notice}</Alert>}
      <form noValidate onSubmit={e => { e.preventDefault(); void owner.submit(); }}>
        {owner.latest !== undefined && <Collapsible defaultOpen>
          <CollapsibleTrigger asChild><Button>Latest saved file</Button></CollapsibleTrigger>
          <CollapsibleContent><pre>{owner.latest}</pre></CollapsibleContent>
        </Collapsible>}
        <FormField id="recipe-file" label="Recipe file" messages={owner.fields.file}>{props => <Textarea {...props} rows={12} value={owner.draft.file} disabled={owner.pending} onChange={e => owner.edit("file", e.target.value)} />}</FormField>
        <p>Orbs keep the version they were created with.</p>
        <div className="recipes-actions"><Button type="button" disabled={owner.pending} onClick={owner.close}>Cancel</Button><Button type="submit" variant="primary" disabled={!owner.etag} pending={owner.pending} pendingLabel="Saving…">Save</Button></div></form>
    </section>}
  </RouteShell>;
}
