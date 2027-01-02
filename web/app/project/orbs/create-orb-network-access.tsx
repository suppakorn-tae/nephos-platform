// Renders C6 from the owner's network and access draft and emits the createOrb intent.
"use client";

import { Check, ChevronDown, X } from "lucide-react";
import { useId, type FormEvent } from "react";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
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
import type { AdminIpPool, OrbCreate, OrbSshAccess, QuotaLine, Ref, SshKey } from "../../../data/contract";
import type { CreateOrbRequest } from "./create-orb";
import { CreateOrbLayout, CreateOrbSummary, type CreateOrbSummaryValues } from "./create-orb-layout";
import "./create-orb-network-access.css";

type SshMode = "saved" | "generate" | "paste";

export type OrbNetworkAccessDraft = {
  vpcId: string;
  subnetId: string;
  publicIpEnabled: boolean;
  poolId: string;
  securityGroupIds: readonly string[];
  sshMode: SshMode | null;
  savedKeyIds: readonly string[];
  pastedKeys: string;
  passwordEnabled: boolean;
  /** Keep the SSH password only in the active, in-memory draft. */
  sshPassword: string;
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
  /** The owner discards this in-memory draft when the creation flow ends. */
  draft: OrbNetworkAccessDraft;
  baseBody: Omit<OrbCreate, "network" | "ssh">;
  /** Resolved values for the fields edited elsewhere in the flow. */
  summary: { image: string; size: string; rootDisk: string; node: string };
  quotaAfter?: readonly QuotaLine[];
  canCreate: boolean;
  pending?: boolean;
  failure?: readonly string[];
  onBackToProject: (project: string) => void;
  onBackToOrbs: (project: string) => void;
  onDraftChange: (draft: OrbNetworkAccessDraft) => void;
  onCreate: (request: { target: CreateOrbRequest["target"]; body: OrbCreate }) => void;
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

// Match OrbSshAccess's OpenSSH line syntax and check the encoded key type.
const publicKeyPattern = /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(?:256|384|521)|sk-ssh-ed25519@openssh\.com|sk-ecdsa-sha2-nistp256@openssh\.com)[ \t]+((?=[A-Za-z0-9+/])(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/][AQgw]==|[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=)?)(?:[ \t]+[^\r\n]*)?$/;

function isPublicKey(line: string) {
  const match = publicKeyPattern.exec(line);
  if (!match) return false;
  const [, algorithm, encoded] = match;
  const decoded = atob(encoded);
  const header = String.fromCharCode(0, 0, 0, algorithm.length) + algorithm;
  return decoded.startsWith(header) && decoded.length > header.length;
}

function poolLabel(pool: Pool) {
  const prefix = pool.range_start.slice(0, pool.range_start.lastIndexOf(".") + 1);
  const end = pool.range_end.startsWith(prefix) ? pool.range_end.slice(prefix.length) : pool.range_end;
  const range = pool.range_start === pool.range_end ? pool.range_start : `${pool.range_start}–${end}`;
  return `${pool.name} · ${range}${pool.is_default ? " · default" : ""}`;
}

function toggleId(ids: readonly string[], id: string, checked: boolean) {
  return checked ? [...new Set([...ids, id])] : ids.filter(selected => selected !== id);
}

/** Resolve the active SSH selections for validation and summaries across the creation steps. */
export function resolveOrbSshDraft(draft: OrbNetworkAccessDraft, savedKeys: readonly SavedKey[]) {
  const selectedKeys = savedKeys.filter(entry => draft.savedKeyIds.includes(entry.id));
  const [firstPastedKey, ...otherPastedKeys] = draft.sshMode === "paste"
    ? draft.pastedKeys.split(/\r?\n/).map(key => key.trim()).filter(Boolean) : [];
  const [firstSavedKey, ...otherSavedKeys] = draft.savedKeyIds;
  const savedKeyError = draft.sshMode !== "saved" ? undefined
    : !firstSavedKey ? "Select at least one saved key."
    : selectedKeys.length !== draft.savedKeyIds.length ? "Remove unavailable saved keys." : undefined;
  const pastedKeyError = draft.sshMode !== "paste" ? undefined
    : !firstPastedKey ? "Paste at least one public key."
    : ![firstPastedKey, ...otherPastedKeys].every(isPublicKey) ? "Enter a valid OpenSSH public key on each line." : undefined;
  const passwordError = !draft.passwordEnabled ? undefined
    : !draft.sshPassword.trim() ? "Enter an SSH password."
    : Array.from(draft.sshPassword).length < 8 ? "Use at least 8 characters." : undefined;
  const methodError = !draft.sshMode && !draft.passwordEnabled ? "Choose a key, a password or both." : undefined;
  const keyAccess = draft.sshMode === "generate" ? { generate: true } as const
    : draft.sshMode === "saved" && firstSavedKey && !savedKeyError
      ? { key_ids: [firstSavedKey, ...otherSavedKeys] satisfies [string, ...string[]] }
    : firstPastedKey && !pastedKeyError
      ? { pasted_keys: [firstPastedKey, ...otherPastedKeys] satisfies [string, ...string[]] } : undefined;
  const sshSummary: Pick<CreateOrbSummaryValues, "sshKeys" | "sshPassword"> = {
    sshKeys: draft.sshMode === "generate" ? "Generate a key" : draft.sshMode === "paste"
      ? (keyAccess ? `${1 + otherPastedKeys.length} pasted` : "None pasted")
      : draft.sshMode === "saved" ? selectedKeys.map(key => key.name).join(", ") || "None selected"
      : draft.passwordEnabled ? undefined : "None selected",
    sshPassword: draft.passwordEnabled && !passwordError ? "Set" : "Not set",
  };
  return { selectedKeys, savedKeyError, pastedKeyError, passwordError, methodError, keyAccess, sshSummary };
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
  const { selectedKeys, savedKeyError, pastedKeyError, passwordError, methodError, keyAccess, sshSummary } =
    resolveOrbSshDraft(draft, savedKeys);
  const ipCap = quotaAfter?.find(line => line.resource === "public_ip")?.cap;
  const presets = new Intl.ListFormat("en").format(rulePresets.map(preset => preset.name));
  const blockReason = !canCreate ? "Requires a project member or owner."
    : !subnet ? "Choose a VPC and subnet first."
    : draft.publicIpEnabled && !pool ? "Choose a pool first."
    : selectedGroups.length !== draft.securityGroupIds.length ? "Review unavailable security groups."
    : methodError ?? savedKeyError ?? pastedKeyError ?? passwordError;

  function changeKeySource(sshMode: SshMode | null) {
    patch({ sshMode, savedKeyIds: [], pastedKeys: "" });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || blockReason || !subnet) return;
    const passwordAccess = draft.passwordEnabled ? { password: draft.sshPassword } : undefined;
    const ssh: OrbSshAccess | undefined = keyAccess ? { ...keyAccess, ...passwordAccess } : passwordAccess;
    if (!ssh) return;
    const publicIp = pool && draft.publicIpEnabled
      ? { enabled: true, pool_id: pool.id } : { enabled: false };
    onCreate({
      target: { project: project.id },
      body: {
        ...baseBody,
        network: { subnet_id: subnet.id, security_group_ids: [...draft.securityGroupIds], public_ip: publicIp },
        ssh,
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

        <div className="orb-access-ssh" role="group" aria-labelledby={`${id}-ssh`}
          aria-describedby={methodError ? `${id}-ssh-error` : undefined}>
          <span id={`${id}-ssh`} className="form-field-label">SSH access</span>
          <div className="orb-access-methods">
            <Label className="orb-access-method">
              <Checkbox checked={draft.sshMode !== null} disabled={pending}
                onCheckedChange={checked => changeKeySource(checked === true ? "saved" : null)} />
              Key
            </Label>
            <Label className="orb-access-method">
              <Checkbox checked={draft.passwordEnabled} disabled={pending}
                onCheckedChange={checked => patch({ passwordEnabled: checked === true, sshPassword: "" })} />
              Password
            </Label>
          </div>
          <ValidationMessage id={`${id}-ssh-error`} messages={methodError ? [methodError] : []} />
          {draft.sshMode && <RadioGroup className="orb-access-modes" value={draft.sshMode} disabled={pending}
            aria-label="SSH key source" aria-describedby={savedKeyError ? `${id}-saved-error` : undefined}
            onValueChange={mode => changeKeySource(mode as SshMode)}>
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
          </RadioGroup>}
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
          <ValidationMessage id={`${id}-saved-error`} messages={savedKeyError ? [savedKeyError] : []} />
          {draft.sshMode === "paste" && <FormField id={`${id}-paste`} label="Public keys"
            hint="Enter one public key per line." messages={pastedKeyError ? [pastedKeyError] : []}>
            {control => <Textarea {...control} rows={3} disabled={pending} value={draft.pastedKeys} spellCheck={false}
              onChange={event => patch({ pastedKeys: event.target.value })} />}
          </FormField>}
          {draft.passwordEnabled && <FormField id={`${id}-password`} label="SSH password"
            hint="At least 8 characters." messages={passwordError ? [passwordError] : []}>
            {control => <Input {...control} type="password" autoComplete="new-password" disabled={pending}
              value={draft.sshPassword} onChange={event => patch({ sshPassword: event.target.value })} />}
          </FormField>}
          {(keyAccess || draft.passwordEnabled) && <p className="create-orb-hint">
            {keyAccess
              ? "Adding a key gives this account passwordless sudo, even with a password."
              : "With only a password, enter your SSH password for sudo."}
          </p>}
        </div>
      </form>
    </section>

    <CreateOrbSummary projectName={project.name} quotaAfter={quotaAfter} values={{
      ...summary,
      name: baseBody.name || "Generated on create",
      network: vpc && subnet ? `${vpc.name} / ${subnet.name}` : "Choose a network",
      publicIp: draft.publicIpEnabled ? `On · ${pool?.name ?? "Choose a pool"}` : "Off",
      ...sshSummary,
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
