// Renders C7, the advanced step of the Create Orb flow, from the owner's draft; the createOrb
// body leaves only through onCreate. C5 owns the name, image, size and root disk size; C6 owns
// network and access. This screen adds placement, clone mode, data volumes, device and recipes.
"use client";

import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { RadioGroup, RadioGroupItem } from "../../../components/ui/radio-group";
import { Select, SelectItem } from "../../../components/ui/select";
import type { Device, QuotaLine, Recipe, Ref } from "../../../data/contract";
import type { CreateOrbRequest } from "./create-orb";
import { CreateOrbLayout, CreateOrbSummary } from "./create-orb-layout";
import "./create-orb-advanced.css";

export type OrbPlacement = "automatic" | "node";

/** One data volume of the draft; the size stays a string while it is being edited. */
export type OrbDataVolume = { id: string; name: string; sizeGiB: string };

/** One catalog recipe and the version the draft would install, if ticked. */
export type OrbRecipePick = { recipeId: string; version: string; enabled: boolean };

export type OrbAdvancedDraft = {
  placement: OrbPlacement;
  nodeId: string;
  fullClone: boolean;
  volumes: readonly OrbDataVolume[];
  deviceId: string;
  recipes: readonly OrbRecipePick[];
};

// The owner's projection of PlacementCheck.candidate_nodes from the placement/quota check
// (checkPlacement). Only nodes with room for the size are listed, so fits is kept for filtering.
export type OrbNodeCandidate = { node: Ref; up: boolean; fits: boolean; reason?: string | null };

// C7 additions to OrbCreate; createOrb merges these over the C5/C6 body.
export type CreateOrbAdvancedBody = CreateOrbRequest["body"] & {
  full_clone: boolean;
  node_id?: string;
  device_id?: string;
  recipes?: readonly { recipe_id: string; version: string }[];
  data_volumes?: readonly { name: string; size_gib: number; delete_with_workload: boolean }[];
};

export type CreateOrbAdvancedProps = {
  project: Ref;
  /** Candidate nodes from the owner's checkPlacement read; only nodes with room are listed. */
  candidates: readonly OrbNodeCandidate[];
  /** Project devices from listProjectDevices; the picker offers them for pinning. */
  devices: readonly Device[];
  /** Catalog recipes from listRecipes, each with the versions Create Orb offers. */
  recipes: readonly Recipe[];
  draft: OrbAdvancedDraft;
  baseBody: CreateOrbRequest["body"];
  /** Resolved values for the fields edited earlier in the flow. */
  summary: {
    image: string;
    size: string;
    network: string;
    publicIp: string;
    sshKeys: string;
    consolePassword: string;
  };
  /** Project usage if this Orb went ahead, from the owner's validate_only read. */
  quotaAfter?: readonly QuotaLine[];
  canCreate: boolean;
  pending?: boolean;
  failure?: readonly string[];
  onBackToProject: (project: string) => void;
  onBackToOrbs: (project: string) => void;
  onDraftChange: (draft: OrbAdvancedDraft) => void;
  onCreate: (request: { target: CreateOrbRequest["target"]; body: CreateOrbAdvancedBody }) => void;
  onCancel: (target: CreateOrbRequest["target"]) => void;
};

const steps = [
  { label: "Name and image", current: false },
  { label: "Size", current: false },
  { label: "Network and access", current: false },
  { label: "Advanced", current: true },
] as const;

const NAME_PATTERN = /^[a-z][a-z0-9-]{0,62}$/;

const placements = {
  automatic: ["Automatic", "Nephos picks the node with the most free RAM."],
  node: ["Pick a node", "Only nodes with room for this size are listed."],
} satisfies Record<OrbPlacement, [string, string]>;

const cloneModes = {
  linked: ["Linked clone", "Fast. Shares the base image."],
  full: ["Full clone", "Slower. A separate copy."],
} as const;

function volumeIssue(name: string, size: string) {
  if (!NAME_PATTERN.test(name)) return "Use lowercase letters, digits and hyphens (63 characters max).";
  if (!/^[0-9]+$/.test(size) || Number(size) < 1) return "Enter at least 1 whole GiB.";
  return undefined;
}

let volumeSeq = 0;

export function CreateOrbAdvanced({
  project, candidates, devices, recipes, draft, baseBody, summary, quotaAfter,
  canCreate, pending, failure, onBackToProject, onBackToOrbs, onDraftChange, onCreate, onCancel,
}: CreateOrbAdvancedProps) {
  const id = useId();
  const patch = (next: Partial<OrbAdvancedDraft>) => onDraftChange({ ...draft, ...next });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBuffer, setEditBuffer] = useState({ name: "", sizeGiB: "" });
  const [adding, setAdding] = useState(false);
  const [addBuffer, setAddBuffer] = useState({ name: "", sizeGiB: "" });
  // The Name column sorts ascending by default, the ↓ state of the design; names run top to bottom.
  const [sortDescending, setSortDescending] = useState(false);

  const fitting = candidates.filter(candidate => candidate.fits);
  const node = fitting.find(candidate => candidate.node.id === draft.nodeId);
  const device = devices.find(entry => entry.id === draft.deviceId);
  const recipesById = new Map(recipes.map(recipe => [recipe.id, recipe]));
  const picks = draft.recipes.filter(pick => pick.enabled && recipesById.has(pick.recipeId));
  const volumes = [...draft.volumes].sort((first, second) => sortDescending
    ? second.name.localeCompare(first.name) : first.name.localeCompare(second.name));
  const nodeText = node ? node.node.name : "same as Orb";

  const offered = (recipe: Recipe) => recipe.offered_versions?.length ? recipe.offered_versions : recipe.versions;
  const pickVersion = (pick: OrbRecipePick) => {
    const recipe = recipesById.get(pick.recipeId);
    const versions = recipe ? offered(recipe) : [];
    return versions.includes(pick.version) ? pick.version : versions[0] ?? pick.version;
  };

  const setRecipe = (recipeId: string, next: Partial<OrbRecipePick>) => {
    const recipe = recipesById.get(recipeId);
    if (!recipe) return;
    const existing = draft.recipes.find(pick => pick.recipeId === recipeId);
    patch({
      recipes: existing
        ? draft.recipes.map(pick => pick.recipeId === recipeId ? { ...pick, ...next } : pick)
        : [...draft.recipes, { recipeId, version: offered(recipe)[0] ?? "", enabled: false, ...next }],
    });
  };

  // D-110: picking a device from a recipe's PCI vendor ticks that recipe for the user.
  const changeDevice = (deviceId: string) => {
    const next = devices.find(entry => entry.id === deviceId);
    patch({
      deviceId,
      recipes: next ? draft.recipes.map(pick => {
        const recipe = recipesById.get(pick.recipeId);
        return recipe?.suggest_pci_vendor && recipe.suggest_pci_vendor === next.vendor_id
          ? { ...pick, enabled: true } : pick;
      }) : draft.recipes,
    });
  };

  const activeBuffer = adding ? addBuffer : editingId ? editBuffer : null;
  const activeIssue = activeBuffer && (activeBuffer.name || activeBuffer.sizeGiB)
    ? volumeIssue(activeBuffer.name, activeBuffer.sizeGiB) : undefined;

  const startEdit = (volume: OrbDataVolume) => {
    setEditingId(volume.id);
    setEditBuffer({ name: volume.name, sizeGiB: volume.sizeGiB });
    setAdding(false);
  };
  const saveEdit = () => {
    if (!editingId || volumeIssue(editBuffer.name, editBuffer.sizeGiB)) return;
    patch({ volumes: draft.volumes.map(volume => volume.id === editingId
      ? { ...volume, name: editBuffer.name, sizeGiB: editBuffer.sizeGiB } : volume) });
    setEditingId(null);
  };
  const startAdd = () => {
    setAdding(true);
    setEditingId(null);
    setAddBuffer({ name: "", sizeGiB: "" });
  };
  const saveAdd = () => {
    if (volumeIssue(addBuffer.name, addBuffer.sizeGiB)) return;
    patch({ volumes: [...draft.volumes, { id: `vol-${++volumeSeq}`, name: addBuffer.name, sizeGiB: addBuffer.sizeGiB }] });
    setAdding(false);
  };

  const blockReason = !canCreate ? "Requires a project member or owner."
    : draft.placement === "node" && !fitting.length ? "No nodes have room for this size."
    : draft.placement === "node" && !node ? "Choose a node with room for this size first."
    : draft.deviceId && !device ? "Review the unavailable device."
    : undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || blockReason) return;
    onCreate({
      target: { project: project.id },
      body: {
        ...baseBody,
        full_clone: draft.fullClone,
        ...(node ? { node_id: node.node.id } : {}),
        ...(device ? { device_id: device.id } : {}),
        ...(picks.length
          ? { recipes: picks.map(pick => ({ recipe_id: pick.recipeId, version: pickVersion(pick) })) }
          : {}),
        ...(draft.volumes.length ? {
          data_volumes: draft.volumes.map(volume => ({
            name: volume.name, size_gib: Number(volume.sizeGiB), delete_with_workload: true,
          })),
        } : {}),
      },
    });
  }

  return (
    <CreateOrbLayout project={project} steps={steps} failure={failure} className="create-orb-advanced"
      onBackToProject={onBackToProject} onBackToOrbs={onBackToOrbs}>
      <section className="create-orb-panel" aria-labelledby={`${id}-title`}>
        <h2 id={`${id}-title`}>Advanced
          <span className="create-orb-adv-note">Defaults suit most Orbs.</span>
        </h2>
        <form id={`${id}-form`} className="create-orb-form" onSubmit={submit} noValidate>
          <div className="orb-adv-group">
            <span id={`${id}-placement`} className="create-orb-field-label">Placement</span>
            <RadioGroup className="orb-adv-radios" aria-labelledby={`${id}-placement`}
              value={draft.placement} disabled={pending}
              onValueChange={next => patch({ placement: next as OrbPlacement })}>
              {(Object.keys(placements) as OrbPlacement[]).map(mode => {
                const [label, hint] = placements[mode];
                return <Label key={mode} className="orb-adv-radio">
                  <RadioGroupItem value={mode} aria-label={label} aria-describedby={`${id}-${mode}-hint`} />
                  <span className="orb-adv-radio-name">{label}</span>
                  <span id={`${id}-${mode}-hint`} className="create-orb-hint">{hint}</span>
                </Label>;
              })}
            </RadioGroup>
            {draft.placement === "node" &&
              <FormField id={`${id}-node`} label="Node" hint="Only nodes with room for this size are listed.">
                {control => <Select {...control} value={node?.node.id ?? ""} disabled={pending || !fitting.length}
                  onValueChange={nodeId => patch({ nodeId })}>
                  {!node && <SelectItem value="" disabled>
                    {fitting.length ? "Choose a node" : "No nodes have room"}
                  </SelectItem>}
                  {fitting.map(candidate => <SelectItem key={candidate.node.id} value={candidate.node.id}>
                    {candidate.node.name}{candidate.up ? "" : " · down"}
                  </SelectItem>)}
                </Select>}
              </FormField>}
          </div>

          <div className="orb-adv-group">
            <span id={`${id}-clone`} className="create-orb-field-label">Root disk</span>
            <RadioGroup className="orb-adv-radios" aria-labelledby={`${id}-clone`}
              value={draft.fullClone ? "full" : "linked"} disabled={pending}
              onValueChange={next => patch({ fullClone: next === "full" })}>
              {(Object.keys(cloneModes) as (keyof typeof cloneModes)[]).map(mode => {
                const [label, hint] = cloneModes[mode];
                return <Label key={mode} className="orb-adv-radio">
                  <RadioGroupItem value={mode} aria-label={label} aria-describedby={`${id}-${mode}-hint`} />
                  <span className="orb-adv-radio-name">{label}</span>
                  <span id={`${id}-${mode}-hint`} className="create-orb-hint">{hint}</span>
                </Label>;
              })}
            </RadioGroup>
          </div>

          <div className="orb-adv-group">
            <span id={`${id}-volumes`} className="create-orb-field-label">
              Data volumes <span className="create-orb-optional">optional</span>
            </span>
            <div className="orb-adv-volumes">
              <table aria-labelledby={`${id}-volumes`}>
                <thead>
                  <tr>
                    <th scope="col" aria-sort={sortDescending ? "descending" : "ascending"}>
                      <Button className="orb-adv-sort" aria-label="Sort volumes by name"
                        onClick={() => setSortDescending(descending => !descending)}>
                        Name {sortDescending
                          ? <ArrowUp size={12} aria-hidden="true" />
                          : <ArrowDown size={12} aria-hidden="true" />}
                      </Button>
                    </th>
                    <th scope="col">Size</th>
                    <th scope="col">Node</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {volumes.map(volume => editingId === volume.id ? (
                    <tr key={volume.id}>
                      <td>
                        <Input aria-label="Volume name" className="orb-adv-edit" disabled={pending}
                          value={editBuffer.name} onChange={event => setEditBuffer({ ...editBuffer, name: event.target.value })} />
                      </td>
                      <td>
                        <Input aria-label="Volume size (GiB)" className="orb-adv-edit" disabled={pending} inputMode="numeric"
                          value={editBuffer.sizeGiB} onChange={event => setEditBuffer({ ...editBuffer, sizeGiB: event.target.value })} />
                      </td>
                      <td aria-hidden="true" />
                      <td className="orb-adv-row-actions">
                        <Button className="orb-adv-row-action" aria-label="Save volume" aria-disabled={!!volumeIssue(editBuffer.name, editBuffer.sizeGiB)}
                          aria-description={volumeIssue(editBuffer.name, editBuffer.sizeGiB)} disabled={pending} onClick={saveEdit}>
                          <Check size={14} aria-hidden="true" />
                        </Button>
                        <Button className="orb-adv-row-action" aria-label="Discard volume edits" disabled={pending}
                          onClick={() => setEditingId(null)}>
                          <X size={14} aria-hidden="true" />
                        </Button>
                      </td>
                    </tr>
                  ) : (
                    <tr key={volume.id}>
                      <th scope="row" className="orb-adv-volume-name">{volume.name}</th>
                      <td>{volume.sizeGiB} GiB</td>
                      <td>{nodeText}</td>
                      <td className="orb-adv-row-actions">
                        <Button className="orb-adv-row-action" aria-label={`Edit ${volume.name}`} disabled={pending}
                          onClick={() => startEdit(volume)}>
                          <Pencil size={14} aria-hidden="true" />
                        </Button>
                        <Button className="orb-adv-row-action orb-adv-remove" aria-label={`Remove ${volume.name}`} disabled={pending}
                          onClick={() => patch({ volumes: draft.volumes.filter(entry => entry.id !== volume.id) })}>
                          <Trash2 size={14} aria-hidden="true" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {adding && (
                    <tr>
                      <td>
                        <Input aria-label="New volume name" className="orb-adv-edit" disabled={pending}
                          value={addBuffer.name} onChange={event => setAddBuffer({ ...addBuffer, name: event.target.value })} />
                      </td>
                      <td>
                        <Input aria-label="New volume size (GiB)" className="orb-adv-edit" disabled={pending} inputMode="numeric"
                          value={addBuffer.sizeGiB} onChange={event => setAddBuffer({ ...addBuffer, sizeGiB: event.target.value })} />
                      </td>
                      <td aria-hidden="true" />
                      <td className="orb-adv-row-actions">
                        <Button className="orb-adv-row-action" aria-label="Save volume" aria-disabled={!!volumeIssue(addBuffer.name, addBuffer.sizeGiB)}
                          aria-description={volumeIssue(addBuffer.name, addBuffer.sizeGiB)} disabled={pending} onClick={saveAdd}>
                          <Check size={14} aria-hidden="true" />
                        </Button>
                        <Button className="orb-adv-row-action" aria-label="Discard new volume" disabled={pending}
                          onClick={() => setAdding(false)}>
                          <X size={14} aria-hidden="true" />
                        </Button>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {activeIssue ? <ValidationMessage messages={[activeIssue]} /> : null}
            <Button className="orb-adv-add" disabled={pending || adding} onClick={startAdd}>
              <Plus size={14} aria-hidden="true" /> Add volume
            </Button>
          </div>

          <FormField id={`${id}-device`} label={<>Device <span className="create-orb-optional">optional</span></>}
            hint="An Orb with a device stays on that device's node.">
            {control => <Select {...control} aria-label="Device" value={draft.deviceId} disabled={pending} onValueChange={changeDevice}>
              <SelectItem value="">None</SelectItem>
              {devices.map(entry => <SelectItem key={entry.id} value={entry.id}>
                {entry.description} · {entry.node.name}{entry.node_up === false ? " · down" : ""}
              </SelectItem>)}
            </Select>}
          </FormField>

          <div className="orb-adv-group">
            <span className="create-orb-field-label">Recipes <span className="create-orb-optional">optional</span></span>
            <div className="orb-adv-recipes">
              {recipes.map(recipe => {
                const pick = draft.recipes.find(entry => entry.recipeId === recipe.id);
                const versions = offered(recipe);
                return <div className="orb-adv-recipe" key={recipe.id}>
                  <Checkbox id={`${id}-recipe-${recipe.id}`} checked={pick?.enabled ?? false} disabled={pending}
                    onCheckedChange={checked => setRecipe(recipe.id, { enabled: checked === true })} />
                  <Label htmlFor={`${id}-recipe-${recipe.id}`} className="orb-adv-recipe-name">{recipe.title}</Label>
                  <Select aria-label={`${recipe.title} version`} value={pick ? pickVersion(pick) : versions[0] ?? ""}
                    disabled={pending || !versions.length}
                    onValueChange={version => setRecipe(recipe.id, { version })}>
                    {versions.map(entry => <SelectItem key={entry} value={entry}>{entry}</SelectItem>)}
                  </Select>
                </div>;
              })}
            </div>
            <p className="create-orb-hint">CUDA is ticked for you when you pick an NVIDIA GPU as the device.</p>
          </div>
        </form>
      </section>

      <CreateOrbSummary projectName={project.name} quotaAfter={quotaAfter} values={{
        name: baseBody.name || "Generated on create",
        image: summary.image,
        size: summary.size,
        rootDisk: `${baseBody.root_disk_gib} GiB · ${draft.fullClone ? "full clone" : "linked clone"}`,
        network: summary.network,
        publicIp: summary.publicIp,
        sshKeys: summary.sshKeys,
        consolePassword: summary.consolePassword,
        node: draft.placement === "automatic" ? "Automatic" : node ? node.node.name : "Choose a node",
      }}>
        <footer className="create-orb-actions">
          <Button className="create-orb-create" type="submit" form={`${id}-form`} variant="primary"
            pending={pending ?? false} pendingLabel="Creating…" aria-disabled={!!blockReason}
            aria-description={blockReason}>Create Orb</Button>
          <Button onClick={() => onCancel({ project: project.id })}>Cancel</Button>
        </footer>
      </CreateOrbSummary>
    </CreateOrbLayout>
  );
}
