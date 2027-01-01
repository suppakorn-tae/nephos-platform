// Renders C5 from the owner's draft; the createOrb body leaves only through onCreate.
"use client";

import { Check, Container, Minus, Plus } from "lucide-react";
import { useId, type FormEvent } from "react";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { RadioGroup, RadioGroupItem } from "../../../components/ui/radio-group";
import { Select, SelectItem } from "../../../components/ui/select";
import type { Image, QuotaLine, QuotaResource, Ref, Size } from "../../../data/contract";
import "./create-orb.css";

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
export type CreateOrbDefaults = {
  network: string;
  publicIp: string;
  sshKeys: string;
  consolePassword: string;
  node: string;
};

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
  onBackToProject: (project: string) => void;
  onBackToOrbs: (project: string) => void;
  onDraftChange: (draft: CreateOrbDraft) => void;
  onCreate: (request: CreateOrbRequest) => void;
  onCancel: (target: { project: string }) => void;
};

const NAME_PATTERN = /^[a-z][a-z0-9-]{0,62}$/;
const CUSTOM = "custom";
const steps = [
  { label: "Name and image", current: true },
  { label: "Size", current: true },
  { label: "Network and access", current: false },
  { label: "Advanced", current: false },
] as const;
const quotaOrder: readonly QuotaResource[] = ["millivcpu", "ram_mib", "public_ip"];
const quotaLabels: Record<QuotaResource, string> = {
  millivcpu: "vCPU", ram_mib: "RAM", disk_gib: "Root disk", public_ip: "Pseudo public IPs",
  orbs: "Orbs", sparks: "Sparks", cubes: "Cubes",
};

const familyOf = (image: Image) => image.family ?? image.name;

function formatRam(mib: number) {
  return mib % 1024 === 0 ? `${mib / 1024} GiB` : `${mib} MiB`;
}

function formatAmount(value: number) {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

function quotaBar(line: QuotaLine) {
  const scale = line.resource === "millivcpu" ? 1000 : line.resource === "ram_mib" ? 1024 : 1;
  const suffix = line.resource === "ram_mib" ? " GiB" : "";
  const used = formatAmount(line.used / scale);
  const cap = line.cap === null ? null : formatAmount(line.cap / scale);
  return {
    resource: line.resource,
    label: quotaLabels[line.resource],
    text: cap === null ? `${used} · no cap${suffix}` : `${used} of ${cap}${suffix}`,
    percent: line.cap !== null && line.cap > 0 ? Math.min(100, (100 * line.used) / line.cap) : null,
  };
}

export function CreateOrb({
  project, images, sizes, fitsOn, draft, defaults, quotaAfter, canCreate, pending, failure,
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

  const fitsText = (entry: Size) => {
    const nodes = fitsOn?.find(fit => fit.sizeId === entry.id)?.nodes ?? [];
    if (!nodes.length) return "None";
    if (nodes.length > 2) return `${nodes.length} nodes`;
    return nodes.map(node => node.name).join(", ");
  };

  const bars = quotaOrder
    .map(resource => quotaAfter?.find(line => line.resource === resource))
    .filter((line): line is QuotaLine => line !== undefined)
    .map(quotaBar);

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

  return <main className="create-orb">
    <nav aria-label="Breadcrumb" className="create-orb-path">
      <Button className="create-orb-link" onClick={() => onBackToProject(project.id)}>{project.name}</Button>
      <span aria-hidden="true">›</span>
      <Button className="create-orb-link" onClick={() => onBackToOrbs(project.id)}>Orbs</Button>
      <span aria-hidden="true">›</span>
      <span aria-current="page">Create Orb</span>
    </nav>
    <h1>Create Orb</h1>
    <p className="create-orb-intro">Most fields have defaults. Change what you need, then create.</p>
    {failure?.length
      ? <div className="create-orb-failure"><ValidationMessage scope="form" messages={failure} /></div>
      : null}
    <div className="create-orb-layout">
      <ol className="create-orb-steps" aria-label="Create Orb steps">
        {steps.map((step, index) => <li key={step.label}
          data-state={step.current ? "current" : "upcoming"}
          aria-current={step.current ? "step" : undefined}>
          <span className="create-orb-step-number" aria-hidden="true">{index + 1}</span>
          {step.label}
        </li>)}
      </ol>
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
          <div className="create-orb-field">
            <div className="create-orb-size-title">
              <Label id={`${id}-sizes-label`} className="create-orb-field-label">Size</Label>
              <span className="create-orb-size-note">Whole vCPUs only · 1 to 256</span>
            </div>
            {sizes.length
              ? <RadioGroup className="create-orb-sizes" aria-labelledby={`${id}-sizes-label`}
                  value={draft.sizeId} onValueChange={next => patch({ sizeId: next })}>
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
                  <FormField id={`${id}-vcpu`} label="vCPU"
                    messages={validVcpu ? [] : ["Enter 1–256 whole vCPUs."]}>
                    {control => <Input {...control} disabled={pending} inputMode="numeric"
                      value={draft.customVcpu}
                      onChange={event => patch({ customVcpu: event.target.value })} />}
                  </FormField>
                  <FormField id={`${id}-ram`} label="RAM (GiB)"
                    messages={validRam ? [] : ["Enter 1–64 whole GiB."]}>
                    {control => <Input {...control} disabled={pending} inputMode="numeric"
                      value={draft.customRamGiB}
                      onChange={event => patch({ customRamGiB: event.target.value })} />}
                  </FormField>
                </div>
              : null}
          </div>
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
      <aside className="create-orb-summary" aria-labelledby={`${id}-summary`}>
        <h2 id={`${id}-summary`}>Summary</h2>
        <dl className="create-orb-summary-lines">
          <div><dt>Name</dt><dd>{draft.name || "Generated on create"}</dd></div>
          <div><dt>Image</dt><dd>{imageSummary}</dd></div>
          <div><dt>Size</dt><dd>{sizeSummary}</dd></div>
          <div><dt>Root disk</dt><dd>{validRoot ? `${rootDisk} GiB · linked clone` : "Unavailable"}</dd></div>
          <div><dt>Network</dt><dd>{defaults.network}</dd></div>
          <div><dt>Pseudo public IP</dt><dd>{defaults.publicIp}</dd></div>
          <div><dt>SSH keys</dt><dd>{defaults.sshKeys}</dd></div>
          <div><dt>Console password</dt><dd>{defaults.consolePassword}</dd></div>
          <div><dt>Node</dt><dd>{defaults.node}</dd></div>
        </dl>
        {bars.length
          ? <section className="create-orb-after" aria-labelledby={`${id}-after`}>
              <h3 id={`${id}-after`}>{project.name} after this Orb</h3>
              {bars.map(bar => <div className="create-orb-bar" key={bar.resource}>
                <span className="create-orb-bar-label">{bar.label}</span>
                <span className="create-orb-bar-value">{bar.text}</span>
                {bar.percent === null
                  ? null
                  : <span className="create-orb-meter" aria-hidden="true">
                      <span style={{ width: `${bar.percent}%` }} />
                    </span>}
              </div>)}
              <p className="create-orb-after-note">Usually ready in under a minute.</p>
            </section>
          : null}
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
      </aside>
    </div>
  </main>;
}
