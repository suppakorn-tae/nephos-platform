// Renders the selected security group, its preset actions and its optional Add rule drawer.
"use client";

import { ChevronDown, Info, Plus } from "lucide-react";
import { useId, useRef, type Ref } from "react";
import { Alert } from "../../../components/feedback/alert";
import { EmptyState } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import type { Ref as ResourceRef } from "../../../data/contract";
import { AddSecurityRule, type AddSecurityRuleState } from "./add-security-rule";
import {
  portRange, RemoveRuleAction, type RemoveSecurityRuleIntent, type SecurityRuleSummary,
} from "./remove-rule";
import "./security-group-presets.css";

type Direction = SecurityRuleSummary["direction"];
type PresetRule = Pick<SecurityRuleSummary, "port_from" | "port_to"> & {
  direction?: string;
  protocol?: string;
  remote_cidr?: string;
};

/** Display fields from listRulePresets and getSecurityGroup. */
type RulePreset = ResourceRef & { rules: readonly PresetRule[] };
type GroupDetail = ResourceRef & {
  vpc: ResourceRef;
  rules: readonly (SecurityRuleSummary & { description?: string | null })[];
  used_by?: readonly ResourceRef[];
  etag?: string;
};

type Tab = Direction | "orbs";
type Menu = "presets" | "more";
type GroupScope = Omit<RemoveSecurityRuleIntent, "ruleId">;
type Command<Intent> = (intent: Intent, trigger: HTMLButtonElement) => void;

export type SecurityGroupPresetsState = {
  group: GroupDetail;
  presets?: readonly RulePreset[];
  outboundAllOpen?: boolean;
  tab: Tab;
  openMenu?: Menu;
  headingRef?: Ref<HTMLHeadingElement>;
  onTabChange: (tab: Tab) => void;
  onMenuChange: (menu: Menu | undefined) => void;
  onBackToGroups: () => void;
  /** Opens the N23 editor, which owns the updateSecurityGroup patch. */
  onRename?: Command<GroupScope>;
  onAddRule?: Command<{ projectId: string; groupId: string; direction: Direction }>;
  addRuleState?: AddSecurityRuleState;
  /** Opens N24 review for removeSecurityRule. */
  onReviewRemove?: Command<RemoveSecurityRuleIntent>;
  onApplyPreset?: Command<GroupScope & { body: { preset_id: string } }>;
};

const tabs = { ingress: "Inbound rules", egress: "Outbound rules", orbs: "Orbs" } as const;
const tabKeys = Object.keys(tabs) as Tab[];

function presetSummary(rules: readonly PresetRule[]) {
  const groups = new Map<string, { protocol: string; peer: string; ports: string[] }>();
  for (const rule of rules) {
    const protocol = rule.protocol?.toUpperCase() ?? "Protocol unavailable";
    const peer = rule.remote_cidr === "0.0.0.0/0" ? "anywhere" : (rule.remote_cidr ?? "unavailable range");
    const key = JSON.stringify([protocol, peer]);
    const group = groups.get(key) ?? { protocol, peer, ports: [] };
    group.ports.push(portRange(rule) ?? "all ports");
    groups.set(key, group);
  }
  const endpoint = rules[0]?.direction === "egress" ? "to" : "from";
  return [...groups.values()].map(({ protocol, ports, peer }) =>
    `${protocol} ${[...new Set(ports)].join(", ")} ${endpoint} ${peer}`).join(" · ");
}

function PresetMenu({ state, scope, options }: {
  state: SecurityGroupPresetsState;
  scope: GroupScope;
  options?: readonly RulePreset[];
}) {
  const { openMenu, onMenuChange, onApplyPreset } = state;
  const trigger = useRef<HTMLButtonElement>(null);
  return <DropdownMenu modal={false} open={openMenu === "presets"} onOpenChange={open => onMenuChange(open ? "presets" : undefined)}>
    <DropdownMenuTrigger asChild>
      <Button ref={trigger}>Add from preset <ChevronDown size={14} aria-hidden="true" /></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" collisionPadding={12} className="n7-menu">
      <DropdownMenuLabel>Presets</DropdownMenuLabel>
      {options?.length ? options.map(preset => (
        <DropdownMenuItem key={preset.id} onSelect={() => {
          if (trigger.current) onApplyPreset?.({ ...scope, body: { preset_id: preset.id } }, trigger.current);
        }}>
          <span>{preset.name}</span>
          <small>{presetSummary(preset.rules)}</small>
        </DropdownMenuItem>
      )) : <DropdownMenuLabel>{options ? "No presets for these rules." : "Presets unavailable."}</DropdownMenuLabel>}
    </DropdownMenuContent>
  </DropdownMenu>;
}

export function SecurityGroupPresets({ project, onBackToVpc, state }: {
  project: ResourceRef;
  onBackToVpc?: () => void;
  state: SecurityGroupPresetsState;
}) {
  const title = useId();
  const moreTrigger = useRef<HTMLButtonElement>(null);
  const { group, tab, openMenu, onMenuChange, onRename, onReviewRemove, onAddRule } = state;
  const scope = group.etag ? { projectId: project.id, groupId: group.id, ifMatch: group.etag } : undefined;
  const rules = group.rules.filter(rule => rule.direction === tab);
  const peerLabel = tab === "egress" ? "Destination" : "Source";
  const emptyRules = tab === "ingress" ? "No inbound rules are configured."
    : state.outboundAllOpen ? "All outbound traffic is allowed." : "No explicit outbound rules are configured.";
  // The API copies the entire preset, so offer only presets confined to the active direction.
  const presets = state.presets?.filter(preset => preset.rules.length && preset.rules.every(rule => rule.direction === tab));
  return <RouteShell scope="public" className="n7">
    <nav className="n7-breadcrumb" aria-label="Breadcrumb">
      <span>{project.name}</span><span aria-hidden="true">›</span>
      {onBackToVpc ? <Button onClick={onBackToVpc}>VPC</Button> : <span>VPC</span>}
      <span aria-hidden="true">›</span><Button onClick={state.onBackToGroups}>Security groups</Button>
      <span aria-hidden="true">›</span><span aria-current="page">{group.name}</span>
    </nav>
    <header className="n7-heading">
      <h1 ref={state.headingRef} tabIndex={-1}>{group.name}</h1>
      {scope && onRename && <DropdownMenu modal={false} open={openMenu === "more"}
        onOpenChange={open => onMenuChange(open ? "more" : undefined)}>
        <DropdownMenuTrigger asChild>
          <Button ref={moreTrigger}>More <ChevronDown size={14} aria-hidden="true" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" collisionPadding={12} className="n7-menu">
          <DropdownMenuItem onSelect={() => {
            if (moreTrigger.current) onRename(scope, moreTrigger.current);
          }}>Rename</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>}
    </header>
    <p className="n7-context">
      In {group.vpc.name} · {group.used_by
        ? group.used_by.length ? `used by ${group.used_by.map(orb => orb.name).join(", ")}` : "no Orbs attached"
        : "Orb attachments unavailable"}
    </p>
    <nav className="n7-tabs" aria-label="Security group views">
      {tabKeys.map(key => <Button key={key} aria-current={tab === key ? "page" : undefined}
        onClick={() => state.onTabChange(key)}>{tabs[key]}</Button>)}
    </nav>
    <section className="n7-panel" aria-labelledby={title}>
      <header>
        <h2 id={title}>{tabs[tab]}{tab === "orbs"
          ? group.used_by && <span> ({group.used_by.length})</span>
          : <span> ({rules.length})</span>}</h2>
        {tab !== "orbs" && <div className="n7-actions">
          {scope && state.onApplyPreset && (tab === "ingress" || Boolean(presets?.length)) &&
            <PresetMenu state={state} scope={scope} options={presets} />}
          {onAddRule && <Button variant="primary"
            onClick={event => onAddRule({ projectId: project.id, groupId: group.id, direction: tab }, event.currentTarget)}>
            <Plus size={15} aria-hidden="true" />Add rule
          </Button>}
        </div>}
      </header>
      {tab === "orbs" ? (group.used_by?.length
        ? <ul className="n7-orbs">{group.used_by.map(orb => <li key={orb.id}>{orb.name}</li>)}</ul>
        : <EmptyState message={group.used_by ? "No Orbs are attached to this group." : "Orb attachments unavailable."} />)
        : rules.length ? <table role="table" aria-labelledby={title}>
          <thead role="rowgroup"><tr role="row">
            {["Protocol", "Ports", peerLabel, "Description"].map(heading =>
              <th key={heading} role="columnheader" scope="col">{heading}</th>)}
            <th role="columnheader" scope="col"><span className="visually-hidden">Actions</span></th>
          </tr></thead>
          <tbody role="rowgroup">{rules.map(rule => <tr role="row" key={rule.id}>
            <td role="cell" data-label="Protocol">{rule.protocol === "any" ? "All" : rule.protocol.toUpperCase()}</td>
            <td role="cell" data-label="Ports">{portRange(rule) ?? (rule.protocol === "icmp" ? "—" : "All")}</td>
            <td role="cell" data-label={peerLabel}>{rule.remote_group?.name ??
              (rule.remote_cidr ? <code>{rule.remote_cidr}</code> : "—")}</td>
            <td role="cell" data-label="Description">{rule.description || "—"}</td>
            <td role="cell" className="n7-rule-action">{scope && onReviewRemove &&
              <RemoveRuleAction rule={rule} canRemove
                onReview={(ruleId, trigger) => onReviewRemove({ ...scope, ruleId }, trigger)} />}
            </td>
          </tr>)}</tbody>
        </table> : <EmptyState message={emptyRules} />}
    </section>
    {tab !== "orbs" && <Alert tone="info" className="n7-note">
      <Info size={15} aria-hidden="true" />
      <span><strong>Presets are copied, not linked.</strong>{" "}
        Editing these rules never changes the preset, and a changed preset never changes this group.</span>
    </Alert>}
    {tab !== "orbs" && scope && onAddRule && state.addRuleState &&
      <AddSecurityRule {...scope} direction={tab} groupName={group.name} state={state.addRuleState} />}
  </RouteShell>;
}
