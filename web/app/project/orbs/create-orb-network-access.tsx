// Renders C6 from the owner's network and access draft and emits the createOrb intent.
"use client";

import { Check, ChevronDown, X } from "lucide-react";
import { useId, type FormEvent } from "react";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { RadioGroup, RadioGroupItem } from "../../../components/ui/radio-group";
import { Select, SelectItem } from "../../../components/ui/select";
import { Switch } from "../../../components/ui/switch";
import { Textarea } from "../../../components/ui/textarea";
import type { AdminIpPool, QuotaLine, Ref, SshKey } from "../../../data/contract";
import type { CreateOrbRequest } from "./create-orb";
import { CreateOrbLayout, CreateOrbSummary } from "./create-orb-layout";
import "./create-orb-network-access.css";

type SshMode = "saved" | "generate" | "paste";

export type OrbNetworkAccessDraft = {
  vpcId: string;
  subnetId: string;
  publicIpEnabled: boolean;
  poolId: string;
  securityGroupIds: readonly string[];
  sshMode: SshMode;
  savedKeyIds: readonly string[];
  pastedKeys: string;
  consolePassword: string;
};

// C6 projection of OrbCreate. VPC scopes the picker while subnet_id identifies the attachment.
type NetworkAccessBody = {
  network: {
    subnet_id: string;
    security_group_ids: string[];
    public_ip: { enabled: false } | { enabled: true; pool_id: string };
  };
  ssh: { key_ids: string[] } | { generate: true } | { pasted_keys: string[] };
  console_password?: string;
};

type Pool = Pick<AdminIpPool, "id" | "name" | "range_start" | "range_end" | "is_default">;
type Subnet = Ref & { vpc_id: string; cidr: string };
type SecurityGroup = Ref & { vpc: Ref };
type SavedKey = Pick<SshKey, "id" | "name" | "fingerprint"> & { owner: string };

export type CreateOrbNetworkAccessProps = {
  project: Ref;
  vpcs: readonly Ref[];
  subnets: readonly Subnet[];
  pools: readonly Pool[];
  securityGroups: readonly SecurityGroup[];
  rulePresets: readonly Ref[];
  savedKeys: readonly SavedKey[];
  draft: OrbNetworkAccessDraft;
  baseBody: CreateOrbRequest["body"];
  /** Resolved values for the fields edited elsewhere in the flow. */
  summary: { image: string; size: string; rootDisk: string; node: string };
  quotaAfter?: readonly QuotaLine[];
  canCreate: boolean;
  pending?: boolean;
  failure?: readonly string[];
  onBackToProject: (project: string) => void;
  onBackToOrbs: (project: string) => void;
  onDraftChange: (draft: OrbNetworkAccessDraft) => void;
  onCreate: (request: CreateOrbRequest & { body: NetworkAccessBody }) => void;
  onCancel: (target: CreateOrbRequest["target"]) => void;
};

const steps = [
  { label: "Name and image", current: false },
  { label: "Size", current: false },
  { label: "Network and access", current: true },
  { label: "Advanced", current: false },
] as const;

const sshModes = {
  saved: ["Saved keys", "Yours or a member’s"],
  generate: ["Generate a key", "Shown once"],
  paste: ["Paste a key", "This Orb only"],
} satisfies Record<SshMode, [string, string]>;

function poolLabel(pool: Pool) {
  const prefix = pool.range_start.slice(0, pool.range_start.lastIndexOf(".") + 1);
  const end = pool.range_end.startsWith(prefix) ? pool.range_end.slice(prefix.length) : pool.range_end;
  const range = pool.range_start === pool.range_end ? pool.range_start : `${pool.range_start}–${end}`;
  return `${pool.name} · ${range}${pool.is_default ? " · default" : ""}`;
}

function toggleId(ids: readonly string[], id: string, checked: boolean) {
  return checked ? [...new Set([...ids, id])] : ids.filter(selected => selected !== id);
}

export function CreateOrbNetworkAccess({
  project, vpcs, subnets, pools, securityGroups, rulePresets, savedKeys, draft, baseBody, summary, quotaAfter,
  canCreate, pending, failure, onBackToProject, onBackToOrbs, onDraftChange, onCreate, onCancel,
}: CreateOrbNetworkAccessProps) {
  const id = useId();
  const patch = (next: Partial<OrbNetworkAccessDraft>) => onDraftChange({ ...draft, ...next });
  const vpc = vpcs.find(entry => entry.id === draft.vpcId);
  const scopedSubnets = subnets.filter(entry => entry.vpc_id === vpc?.id);
  const subnet = scopedSubnets.find(entry => entry.id === draft.subnetId);
  const pool = pools.find(entry => entry.id === draft.poolId);
  const groups = securityGroups.filter(entry => entry.vpc.id === vpc?.id);
  const selectedGroups = groups.filter(entry => draft.securityGroupIds.includes(entry.id));
  const selectedKeys = savedKeys.filter(entry => draft.savedKeyIds.includes(entry.id));
  const pastedKeys = draft.pastedKeys.split(/\r?\n/).map(key => key.trim()).filter(Boolean);
  const shortPassword = !!draft.consolePassword && Array.from(draft.consolePassword).length < 8;
  const ipCap = quotaAfter?.find(line => line.resource === "public_ip")?.cap;
  const presets = new Intl.ListFormat("en").format(rulePresets.map(preset => preset.name));
  const blockReason = !canCreate ? "Requires a project member or owner."
    : !subnet ? "Choose a VPC and subnet first."
    : draft.publicIpEnabled && !pool ? "Choose a pool first."
    : selectedGroups.length !== draft.securityGroupIds.length ? "Review unavailable security groups."
    : draft.sshMode === "saved" && selectedKeys.length !== draft.savedKeyIds.length ? "Review unavailable saved keys."
    : draft.sshMode === "paste" && !pastedKeys.length ? "Paste a public key first."
    : shortPassword ? "Fix the console password field first."
    : undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || blockReason || !subnet) return;
    const publicIp: NetworkAccessBody["network"]["public_ip"] = pool && draft.publicIpEnabled
      ? { enabled: true, pool_id: pool.id } : { enabled: false };
    const ssh: NetworkAccessBody["ssh"] = draft.sshMode === "generate" ? { generate: true }
      : draft.sshMode === "paste" ? { pasted_keys: pastedKeys } : { key_ids: [...draft.savedKeyIds] };
    onCreate({
      target: { project: project.id },
      body: {
        ...baseBody,
        network: { subnet_id: subnet.id, security_group_ids: [...draft.securityGroupIds], public_ip: publicIp },
        ssh,
        ...(draft.consolePassword ? { console_password: draft.consolePassword } : {}),
      },
    });
  }

  return <CreateOrbLayout project={project} steps={steps} failure={failure} className="create-orb-network-access"
    onBackToProject={onBackToProject} onBackToOrbs={onBackToOrbs}>
    <section className="create-orb-panel" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Network and access</h2>
      <form id={`${id}-form`} className="create-orb-form" onSubmit={submit} noValidate>
        <div className="orb-access-network">
          <div className="orb-access-network-fields">
            <FormField id={`${id}-vpc`} label="VPC">
              {control => <Select {...control} value={vpc?.id ?? ""} disabled={pending || !vpcs.length}
                onValueChange={vpcId => patch({ vpcId, subnetId: "", securityGroupIds: [] })}>
                {!vpc && <SelectItem value="" disabled>{vpcs.length ? "Choose a VPC" : "No VPCs available"}</SelectItem>}
                {vpcs.map(entry => <SelectItem key={entry.id} value={entry.id}>{entry.name}</SelectItem>)}
              </Select>}
            </FormField>
            <FormField id={`${id}-subnet`} label="Subnet">
              {control => <Select {...control} value={subnet?.id ?? ""} disabled={pending || !scopedSubnets.length}
                aria-describedby={`${id}-vnic`} onValueChange={subnetId => patch({ subnetId })}>
                {!subnet && <SelectItem value="" disabled>
                  {scopedSubnets.length ? "Choose a subnet" : "No subnets available"}
                </SelectItem>}
                {scopedSubnets.map(entry => <SelectItem key={entry.id} value={entry.id}>{entry.name} · {entry.cidr}</SelectItem>)}
              </Select>}
            </FormField>
          </div>
          <p className="create-orb-hint" id={`${id}-vnic`}>
            Nephos creates one virtual network interface (vNIC) for this Orb and connects it to the selected subnet.
          </p>
        </div>

        <div className="orb-access-public-ip">
          <Switch id={`${id}-public-ip`} checked={draft.publicIpEnabled} disabled={pending}
            aria-describedby={draft.publicIpEnabled ? `${id}-ip-hint` : undefined}
            onCheckedChange={publicIpEnabled => patch({ publicIpEnabled })} />
          <Label htmlFor={`${id}-public-ip`}>Pseudo public IP</Label>
          {draft.publicIpEnabled && <div className="orb-access-pool">
            <p className="create-orb-hint" id={`${id}-ip-hint`}>{ipCap == null
              ? "Takes 1 pseudo public IP."
              : `Takes 1 of ${project.name}’s ${ipCap} pseudo public IPs.`}</p>
            <FormField id={`${id}-pool`} label="Pool" hint="The Orb goes only on a node that can serve this pool.">
              {control => <Select {...control} value={pool?.id ?? ""} disabled={pending || !pools.length}
                onValueChange={poolId => patch({ poolId })}>
                {!pool && <SelectItem value="" disabled>{pools.length ? "Choose a pool" : "No pools available"}</SelectItem>}
                {pools.map(entry => <SelectItem key={entry.id} value={entry.id}>{poolLabel(entry)}</SelectItem>)}
              </Select>}
            </FormField>
          </div>}
        </div>

        <FormField id={`${id}-groups`} label="Security groups" hint={presets
          ? `Presets ${presets} are copied into a new group, not linked.` : undefined}>
          {control => <div className="orb-access-group-picker">
            {draft.securityGroupIds.map(groupId => {
              const name = groups.find(group => group.id === groupId)?.name ?? "Unavailable group";
              return <Button className="orb-access-chip" key={groupId} disabled={pending}
                aria-label={`Remove ${name}`}
                onClick={() => patch({ securityGroupIds: toggleId(draft.securityGroupIds, groupId, false) })}>
                {name} <X size={12} aria-hidden="true" />
              </Button>;
            })}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button {...control} className="orb-access-groups-trigger" aria-label="Security groups"
                  disabled={pending || !groups.length}>
                  {!draft.securityGroupIds.length && (groups.length ? "Choose groups" : "No groups available")}
                  <ChevronDown size={16} aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {groups.map(group => <DropdownMenuCheckboxItem key={group.id}
                  checked={draft.securityGroupIds.includes(group.id)} onSelect={event => event.preventDefault()}
                  onCheckedChange={checked => patch({ securityGroupIds: toggleId(draft.securityGroupIds, group.id, checked) })}>
                  {group.name}
                </DropdownMenuCheckboxItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>}
        </FormField>

        <div className="orb-access-ssh">
          <span id={`${id}-ssh`} className="form-field-label">SSH access</span>
          <RadioGroup className="orb-access-modes" value={draft.sshMode} disabled={pending}
            aria-labelledby={`${id}-ssh`} onValueChange={mode => patch({ sshMode: mode as SshMode })}>
            {(Object.keys(sshModes) as SshMode[]).map(mode => {
              const [label, hint] = sshModes[mode];
              return <Label key={mode} className="create-orb-image orb-access-mode"
                data-state={mode === draft.sshMode ? "checked" : "unchecked"}>
                <RadioGroupItem value={mode} aria-label={label} aria-describedby={`${id}-${mode}-hint`} />
                <span className="create-orb-image-name">{label}</span>
                <span id={`${id}-${mode}-hint`} className="create-orb-hint">{hint}</span>
                {mode === draft.sshMode &&
                  <span className="create-orb-image-check" aria-hidden="true"><Check size={12} /></span>}
              </Label>;
            })}
          </RadioGroup>
          {draft.sshMode === "saved" && <div className="orb-access-saved">
            {savedKeys.length ? <table aria-label="Saved SSH keys">
              <thead><tr><th scope="col"><span className="sr-only">Selection</span></th>
                <th scope="col">Key</th><th scope="col">Owner</th><th scope="col">Fingerprint</th></tr></thead>
              <tbody>
                {savedKeys.map(key => <tr key={key.id}>
                  <td><Label className="orb-access-key-select">
                    <Checkbox aria-label={key.name} checked={draft.savedKeyIds.includes(key.id)} disabled={pending}
                      onCheckedChange={checked => patch({ savedKeyIds: toggleId(draft.savedKeyIds, key.id, checked === true) })} />
                  </Label></td>
                  <th scope="row">{key.name}</th><td>{key.owner}</td><td><code>{key.fingerprint}</code></td>
                </tr>)}
              </tbody>
            </table> : <p className="create-orb-hint">No saved SSH keys are available.</p>}
            {draft.savedKeyIds.filter(keyId => !selectedKeys.some(key => key.id === keyId)).map(keyId =>
              <Button key={keyId} disabled={pending} onClick={() => patch({ savedKeyIds: toggleId(draft.savedKeyIds, keyId, false) })}>
                Remove unavailable key
              </Button>)}
          </div>}
          {draft.sshMode === "paste" && <FormField id={`${id}-paste`} label="Public keys" hint="Enter one public key per line.">
            {control => <Textarea {...control} rows={3} disabled={pending} value={draft.pastedKeys}
              onChange={event => patch({ pastedKeys: event.target.value })} />}
          </FormField>}
        </div>

        <FormField id={`${id}-password`}
          label={<>Console password <span className="orb-access-optional">optional</span></>}
          hint="Only for the serial console. Nephos sends cloud-init a hash, never the password."
          messages={shortPassword ? ["Use at least 8 characters."] : []}>
          {control => <Input {...control} type="password" autoComplete="new-password" disabled={pending}
            placeholder="Leave empty for SSH keys only" value={draft.consolePassword}
            onChange={event => patch({ consolePassword: event.target.value })} />}
        </FormField>
      </form>
    </section>

    <CreateOrbSummary projectName={project.name} quotaAfter={quotaAfter} values={{
      ...summary,
      name: baseBody.name || "Generated on create",
      network: vpc && subnet ? `${vpc.name} / ${subnet.name}` : "Choose a network",
      publicIp: draft.publicIpEnabled ? `On · ${pool?.name ?? "Choose a pool"}` : "Off",
      sshKeys: draft.sshMode === "generate" ? "Generate a key" : draft.sshMode === "paste"
        ? (pastedKeys.length ? `${pastedKeys.length} pasted` : "None pasted")
        : selectedKeys.map(key => key.name).join(", ") || "None selected",
      consolePassword: draft.consolePassword ? "Set" : "Not set",
    }}>
      <footer className="create-orb-actions">
        <Button className="create-orb-create" type="submit" form={`${id}-form`} variant="primary"
          pending={pending ?? false} pendingLabel="Creating…" aria-disabled={!!blockReason}
          aria-description={blockReason}>Create Orb</Button>
        <Button onClick={() => onCancel({ project: project.id })}>Cancel</Button>
      </footer>
    </CreateOrbSummary>
  </CreateOrbLayout>;
}
