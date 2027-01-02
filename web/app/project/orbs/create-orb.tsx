// Renders C5 from the owner's draft; the createOrb body leaves only through onCreate.
"use client";

import { Check, Container, Minus, Plus } from "lucide-react";
import { useId, type FormEvent } from "react";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { RadioGroup, RadioGroupItem } from "../../../components/ui/radio-group";
import { Select, SelectItem } from "../../../components/ui/select";
import type { Image, QuotaLine, Ref, Size } from "../../../data/contract";
import { CreateOrbLayout, CreateOrbSummary, ORB_PROBLEM_FIELDS, type CreateOrbSummaryValues, type OrbViolation } from "./create-orb-layout";

/** The fields C5 edits. An empty name leaves generation to the server. */
export type CreateOrbDraft = {
  name: string;
  imageId: string;
  sizeId: string;
  customVcpu: string;
  customRamGiB: string;
  rootDiskGiB: string;
};

/** Per-size node placement for the "Fits on" column, projected from the cluster check. */
export type OrbSizeFit = { sizeId: string; nodes: readonly Ref[] };

/** Defaults for the fields C5 leaves alone; C6–C8 own their edits. */
export type CreateOrbDefaults = Pick<CreateOrbSummaryValues, "network" | "publicIp" | "sshKeys" | "sshPassword" | "node">;

// The generated web binding does not yet include createOrb. This is the C5
// projection of OrbCreate; the owner runs the quota checks and submits the body.
export type OrbCreateBody = {
  name?: string;
  image_id: string;
  size: { size_id: string } | { millivcpu: number; ram_mib: number };
  root_disk_gib: number;
};

export type CreateOrbRequest = {
  target: { project: string };
  body: OrbCreateBody;
};

export type CreateOrbProps = {
  project: Pick<Ref, "id" | "name">;
  /** Enabled image catalog; the picker groups its versions by family. */
  images: readonly Image[];
  /** Orb catalog sizes; Orbs require whole vCPUs. */
  sizes: readonly Size[];
  /** Per-size node placement for the "Fits on" column. */
  fitsOn?: readonly OrbSizeFit[];
  draft: CreateOrbDraft;
  defaults: CreateOrbDefaults;
  /** Project usage if this Orb went ahead, from the owner's validate_only read. */
  quotaAfter?: readonly QuotaLine[];
  canCreate: boolean;
  pending?: boolean;
  failure?: readonly string[];
  /** Server violations still open on this draft, mapped by JSON pointer onto fields. */
  problems?: readonly OrbViolation[];
  onBackToProject: (project: string) => void;
  onBackToOrbs: (project: string) => void;
  onDraftChange: (draft: CreateOrbDraft) => void;
  onCreate: (request: CreateOrbRequest) => void;
  onCancel: (target: { project: string }) => void;
};

const NAME_PATTERN = /^[a-z][a-z0-9-]{0,62}$/;
export const CUSTOM = "custom";
const steps = [
  { label: "Name and image", current: true },
  { label: "Size", current: true },
  { label: "Network and access", current: false },
  { label: "Advanced", current: false },
] as const;
const familyOf = (image: Image) => image.family ?? image.name;

function formatRam(mib: number) {
  return mib % 1024 === 0 ? `${mib / 1024} GiB` : `${mib} MiB`;
}

export function CreateOrb({
  project, images, sizes, fitsOn, draft, defaults, quotaAfter, canCreate, pending, failure, problems,
  onBackToProject, onBackToOrbs, onDraftChange, onCreate, onCancel,
}: CreateOrbProps) {
  const id = useId();

  const patch = (next: Partial<CreateOrbDraft>) => onDraftChange({ ...draft, ...next });
  const image = images.find(entry => entry.id === draft.imageId) ?? images[0];
  const family = image && familyOf(image);
  const families = [...new Set(images.map(familyOf))];
  const familyImages = family ? images.filter(entry => familyOf(entry) === family) : [];
  const size = sizes.find(entry => entry.id === draft.sizeId);
  const custom = draft.sizeId === CUSTOM;
  const customVcpu = Number(draft.customVcpu);
  const validVcpu = /^[0-9]+$/.test(draft.customVcpu) && customVcpu >= 1 && customVcpu <= 256;
  const customRam = Number(draft.customRamGiB);
  const validRam = /^[0-9]+$/.test(draft.customRamGiB) && customRam >= 1 && customRam <= 64;
  const rootDisk = Number(draft.rootDiskGiB);
  const validRoot = /^[0-9]+$/.test(draft.rootDiskGiB) && rootDisk >= 1 && Number.isSafeInteger(rootDisk);
  const nameValid = draft.name === "" || NAME_PATTERN.test(draft.name);
  const sizeChoice: OrbCreateBody["size"] | undefined = custom
    ? validVcpu && validRam ? { millivcpu: customVcpu * 1000, ram_mib: customRam * 1024 } : undefined
    : size ? { size_id: size.id } : undefined;
  const canSubmit = canCreate && !pending && nameValid && !!image && !!sizeChoice && validRoot;
  const diskValue = validRoot ? rootDisk : 0;

  const imageSummary = image
    ? `${familyOf(image)}${image.version ? ` ${image.version}` : ""}`
    : "No enabled image";
  const sizeSummary = custom
    ? validVcpu && validRam ? `${customVcpu} vCPU · ${customRam} GiB` : "Choose custom amounts"
    : size ? `${size.full_name} · ${size.millivcpu / 1000} vCPU · ${formatRam(size.ram_mib)}` : "Choose a size";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || !image || !sizeChoice) return;
    onCreate({
      target: { project: project.id },
      body: {
        ...(draft.name ? { name: draft.name } : {}),
        image_id: image.id,
        size: sizeChoice,
        root_disk_gib: rootDisk,
      },
    });
  }

  return (
    <CreateOrbLayout project={project} steps={steps} failure={failure} problems={problems}
      onBackToProject={onBackToProject} onBackToOrbs={onBackToOrbs}>
      <section className="create-orb-panel" aria-labelledby={`${id}-title`}>
        <h2 id={`${id}-title`}>Name and image</h2>
        <form id={`${id}-form`} className="create-orb-form" onSubmit={submit} noValidate>
          <FormField id={`${id}-name`} label="Name"
            hint="Sets the initial hostname. Renaming later keeps it unchanged."
            messages={nameValid
              ? []
              : ["Start with a lowercase letter, then use lowercase letters, digits and hyphens (63 characters max)."]}>
            {control => <Input {...control} disabled={pending} value={draft.name}
              onChange={event => patch({ name: event.target.value })} />}
          </FormField>
          <div className="create-orb-field">
            <Label id={`${id}-images-label`} className="create-orb-field-label">Image</Label>
            {image
              ? <RadioGroup className="create-orb-images" aria-labelledby={`${id}-images-label`}
                  value={family}
                  onValueChange={chosen => {
                    const first = images.find(entry => familyOf(entry) === chosen);
                    if (first) patch({ imageId: first.id });
                  }}>
                  {families.map(entry => <Label key={entry} className="create-orb-image"
                    data-family={entry} data-state={entry === family ? "checked" : "unchecked"}>
                    <RadioGroupItem value={entry} aria-label={entry} />
                    <Container size={18} aria-hidden="true" className="create-orb-image-icon" />
                    <span className="create-orb-image-name">{entry}</span>
                    {entry === family
                      ? <span className="create-orb-image-check" aria-hidden="true"><Check size={12} /></span>
                      : null}
                  </Label>)}
                </RadioGroup>
              : <p className="create-orb-hint">No enabled images are available.</p>}
          </div>
          <FormField id={`${id}-version`} label="Version">
            {control => <Select {...control} disabled={pending || !familyImages.length}
              value={image?.id ?? ""} onValueChange={next => patch({ imageId: next })}>
              {familyImages.map(entry => <SelectItem key={entry.id} value={entry.id}>
                {entry.version || entry.name}
              </SelectItem>)}
            </Select>}
          </FormField>
          <CreateOrbSizeSection sizes={sizes} fitsOn={fitsOn} draft={draft} pending={pending}
            problems={problems} onDraftChange={next => patch(next)} />
          <FormField id={`${id}-disk`} label="Root disk" hint="Disks can grow later, never shrink."
            messages={validRoot ? [] : ["Enter at least 1 whole GiB."]}>
            {control => <div className="create-orb-disk">
              <Input {...control} className="create-orb-disk-input" disabled={pending} inputMode="numeric"
                value={draft.rootDiskGiB} onChange={event => patch({ rootDiskGiB: event.target.value })} />
              <span className="create-orb-disk-unit">GiB</span>
              <Button className="create-orb-disk-step" aria-label="Decrease root disk"
                aria-disabled={pending || diskValue <= 1}
                onClick={() => patch({ rootDiskGiB: String(Math.max(1, diskValue - 1)) })}>
                <Minus size={14} aria-hidden="true" />
              </Button>
              <Button className="create-orb-disk-step" aria-label="Increase root disk"
                aria-disabled={pending}
                onClick={() => patch({ rootDiskGiB: String(diskValue + 1) })}>
                <Plus size={14} aria-hidden="true" />
              </Button>
            </div>}
          </FormField>
        </form>
      </section>
      <CreateOrbSummary projectName={project.name} quotaAfter={quotaAfter} values={{
        name: draft.name || "Generated on create",
        image: imageSummary,
        size: sizeSummary,
        rootDisk: validRoot ? `${rootDisk} GiB · linked clone` : "Unavailable",
        ...defaults,
      }}>
        <footer className="create-orb-actions">
          <Button className="create-orb-create" type="submit" form={`${id}-form`} variant="primary"
            pending={pending ?? false} pendingLabel="Creating…" aria-disabled={!canSubmit}
            aria-description={!canCreate ? "Requires a project member or owner."
              : !nameValid ? "Fix the name field first."
              : !image ? "Enable an image first."
              : !sizeChoice ? "Choose a valid size first."
              : !validRoot ? "Enter at least 1 whole GiB for the root disk."
              : undefined}>Create Orb</Button>
          <Button onClick={() => onCancel({ project: project.id })}>Cancel</Button>
        </footer>
      </CreateOrbSummary>
    </CreateOrbLayout>
  );
}

/** The size amounts C5 edits. C9 refuses over these same fields. */
export type CreateOrbSizeDraft = Pick<CreateOrbDraft, "sizeId" | "customVcpu" | "customRamGiB">;

export type CreateOrbSizeSectionProps = {
  sizes: readonly Size[];
  /** Per-size node placement for the "Fits on" column. */
  fitsOn?: readonly OrbSizeFit[];
  draft: CreateOrbSizeDraft;
  pending?: boolean;
  /** Server violations for these fields, keyed by request-body pointer. */
  problems?: readonly OrbViolation[];
  /** Overrides the generated id of the "Size" title so a panel can label itself with it. */
  titleId?: string;
  onDraftChange: (next: CreateOrbSizeDraft) => void;
};

/** The size table and custom amounts, shared by C5 and the C9 refusal view. */
export function CreateOrbSizeSection({
  sizes, fitsOn, draft, pending, problems, titleId, onDraftChange,
}: CreateOrbSizeSectionProps) {
  const id = useId();
  const title = titleId ?? `${id}-sizes-label`;
  const custom = draft.sizeId === CUSTOM;
  const customVcpu = Number(draft.customVcpu);
  const validVcpu = /^[0-9]+$/.test(draft.customVcpu) && customVcpu >= 1 && customVcpu <= 256;
  const vcpuValue = validVcpu ? customVcpu : 1;
  const customRam = Number(draft.customRamGiB);
  const validRam = /^[0-9]+$/.test(draft.customRamGiB) && customRam >= 1 && customRam <= 64;
  const ramValue = validRam ? customRam : 1;
  const server = (pointer: string) =>
    (problems ?? []).filter(problem => problem.field === pointer).map(problem => problem.message);
  const fitsText = (entry: Size) => {
    const nodes = fitsOn?.find(fit => fit.sizeId === entry.id)?.nodes ?? [];
    if (!nodes.length) return "None";
    if (nodes.length > 2) return `${nodes.length} nodes`;
    return nodes.map(node => node.name).join(", ");
  };

  return <div className="create-orb-field">
    <div className="create-orb-size-title">
      <Label id={title} className="create-orb-field-label create-orb-size-label">Size</Label>
      <span className="create-orb-size-note">Whole vCPUs only · 1 to 256</span>
    </div>
    {sizes.length
      ? <RadioGroup className="create-orb-sizes" aria-labelledby={title}
          value={draft.sizeId} onValueChange={next => onDraftChange({ ...draft, sizeId: next })}>
          <div className="create-orb-size-head" aria-hidden="true">
            <span>Size</span><span>vCPU</span><span>RAM</span><span>Fits on</span>
          </div>
          {sizes.map(entry => <Label key={entry.id} className="create-orb-size"
            data-selected={entry.id === draft.sizeId || undefined}>
            <span className="create-orb-size-id">
              <RadioGroupItem value={entry.id}
                aria-label={`${entry.full_name}, ${entry.millivcpu / 1000} vCPU, ${formatRam(entry.ram_mib)}, fits on ${fitsText(entry)}`} />
              <span className="create-orb-size-name">{entry.full_name}</span>
            </span>
            <span>{entry.millivcpu / 1000}</span>
            <span>{formatRam(entry.ram_mib)}</span>
            <span>{fitsText(entry)}</span>
          </Label>)}
          <Label className="create-orb-size" data-selected={custom || undefined}>
            <span className="create-orb-size-id">
              <RadioGroupItem value={CUSTOM}
                aria-label="Custom, 1 to 256 vCPU, 1 to 64 GiB, depends on placement" />
              <span className="create-orb-size-name">Custom</span>
            </span>
            <span>1–256</span>
            <span>1–64 GiB</span>
            <span>depends</span>
          </Label>
        </RadioGroup>
      : <p className="create-orb-hint">No catalog sizes for Orbs are available.</p>}
    {custom
      ? <div className="create-orb-custom">
          <FormField id={`${id}-vcpu`} label="vCPU · whole numbers"
            messages={validVcpu
              ? server(ORB_PROBLEM_FIELDS.vcpu)
              : ["Enter 1–256 whole vCPUs.", ...server(ORB_PROBLEM_FIELDS.vcpu)]}>
            {control => <div className="create-orb-disk">
              <Input {...control} className="create-orb-disk-input" disabled={pending} inputMode="numeric"
                value={draft.customVcpu}
                onChange={event => onDraftChange({ ...draft, customVcpu: event.target.value })} />
              <Button className="create-orb-disk-step" aria-label="Decrease vCPU"
                aria-disabled={pending || vcpuValue <= 1}
                onClick={() => onDraftChange({ ...draft, customVcpu: String(Math.max(1, vcpuValue - 1)) })}>
                <Minus size={14} aria-hidden="true" />
              </Button>
              <Button className="create-orb-disk-step" aria-label="Increase vCPU"
                aria-disabled={pending || vcpuValue >= 256}
                onClick={() => onDraftChange({ ...draft, customVcpu: String(Math.min(256, vcpuValue + 1)) })}>
                <Plus size={14} aria-hidden="true" />
              </Button>
            </div>}
          </FormField>
          <FormField id={`${id}-ram`} label="RAM"
            messages={validRam
              ? server(ORB_PROBLEM_FIELDS.ram)
              : ["Enter 1–64 whole GiB.", ...server(ORB_PROBLEM_FIELDS.ram)]}>
            {control => <div className="create-orb-disk">
              <Input {...control} className="create-orb-disk-input" disabled={pending} inputMode="numeric"
                value={draft.customRamGiB}
                onChange={event => onDraftChange({ ...draft, customRamGiB: event.target.value })} />
              <span className="create-orb-disk-unit">GiB</span>
              <Button className="create-orb-disk-step" aria-label="Decrease RAM"
                aria-disabled={pending || ramValue <= 1}
                onClick={() => onDraftChange({ ...draft, customRamGiB: String(Math.max(1, ramValue - 1)) })}>
                <Minus size={14} aria-hidden="true" />
              </Button>
              <Button className="create-orb-disk-step" aria-label="Increase RAM"
                aria-disabled={pending || ramValue >= 64}
                onClick={() => onDraftChange({ ...draft, customRamGiB: String(Math.min(64, ramValue + 1)) })}>
                <Plus size={14} aria-hidden="true" />
              </Button>
            </div>}
          </FormField>
        </div>
      : null}
  </div>;
}
