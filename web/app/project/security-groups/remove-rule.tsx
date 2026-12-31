// Reviews N24's selected rule and emits the owner's removal intent.
"use client";

import { Trash2, TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { Ref as ResourceRef } from "../../../data/contract";
import "./remove-rule.css";

/** DELETE removeSecurityRule path identifiers and the current group's If-Match. */
export type RemoveSecurityRuleIntent = {
  projectId: string;
  groupId: string;
  ruleId: string;
  ifMatch: string;
};

/** Display fields from the OpenAPI SecurityRule response. */
export type SecurityRuleSummary = {
  id: string;
  direction: "ingress" | "egress";
  protocol: "tcp" | "udp" | "icmp" | "any";
  port_from?: number | null;
  port_to?: number | null;
  remote_cidr?: string | null;
  remote_group?: ResourceRef | null;
};

type RuleAction = (intent: RemoveSecurityRuleIntent) => void;
type RemovalScope = {
  projectId: string;
  groupId: string;
  etag: string;
  rule: SecurityRuleSummary;
  canRemove: boolean;
};

export function portRange(rule: Pick<SecurityRuleSummary, "port_from" | "port_to">) {
  if (rule.port_from == null) return null;
  return rule.port_to == null || rule.port_to === rule.port_from
    ? String(rule.port_from) : `${rule.port_from}–${rule.port_to}`;
}

function ruleLabel(rule: SecurityRuleSummary) {
  const protocol = rule.protocol === "any" ? "all-protocol" : rule.protocol.toUpperCase();
  const ports = portRange(rule);
  return ports ? `${protocol} ${ports}` : protocol;
}

export function RemoveRuleAction({ rule, canRemove, onReview }: Pick<RemovalScope, "rule" | "canRemove"> & {
  onReview: (ruleId: string, trigger: HTMLButtonElement) => void;
}) {
  if (!canRemove) return null;

  return <Button className="remove-rule-entry" aria-haspopup="dialog"
    aria-label={`Remove rule: ${ruleLabel(rule)}`} onClick={event => onReview(rule.id, event.currentTarget)}>
    <Trash2 size={14} aria-hidden="true" />Remove rule
  </Button>;
}

type Props = RemovalScope & {
  pending?: boolean;
  failure?: { message: string; requestId?: string; onRetry?: RuleAction };
  returnFocusTo: HTMLButtonElement;
  onRemove: RuleAction;
  onCancel: () => void;
};

export function RemoveRule({
  projectId, groupId, etag, rule, canRemove, pending = false, failure,
  returnFocusTo, onRemove, onCancel,
}: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const available = canRemove && Boolean(etag);
  const intent = { projectId, groupId, ruleId: rule.id, ifMatch: etag };
  const retry = failure?.onRetry;
  const peer = rule.remote_group?.name ?? rule.remote_cidr;
  const endpoint = peer
    ? <>{rule.direction === "ingress" ? " from " : " to "}{rule.remote_group ? peer : <code>{peer}</code>}</>
    : null;
  const ports = portRange(rule);
  const portLabel = ports?.includes("–") ? "ports" : "port";
  const traffic = rule.direction === "egress" ? "Outbound traffic" : peer ? "Traffic" : "Inbound traffic";

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    cancel.current?.focus();
    return () => {
      element?.close();
      returnFocusTo.focus();
    };
  }, [returnFocusTo]);

  return <ModalDialog ref={dialog} className="confirm-dialog remove-rule-dialog"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-impact`}
    onCancel={event => {
      event.preventDefault();
      if (!pending) onCancel();
    }}>
    <header className="remove-rule-header">
      <TriangleAlert size={16} aria-hidden="true" />
      <h2 className="confirm-dialog-title" id={`${id}-title`}>Remove the {ruleLabel(rule)} rule?</h2>
      <Button aria-label="Close" aria-disabled={pending} onClick={onCancel}>
        <X size={14} aria-hidden="true" />
      </Button>
    </header>
    <p className="confirm-dialog-description" id={`${id}-impact`}>
      {traffic}{endpoint}{ports && ` ${rule.direction === "ingress" ? "to" : "on"} ${portLabel} ${ports}`}
      {" "}will no longer be allowed by this rule. Check other groups attached to the same Orbs.
    </p>
    {failure && <div className="remove-rule-feedback">
      <ErrorState title="Could not remove rule" instruction={failure.message} requestId={failure.requestId}
        action={retry && <Button aria-disabled={!available} pending={pending} pendingLabel="Retrying…"
          onClick={() => retry(intent)}>Retry</Button>} />
    </div>}
    <footer className="confirm-dialog-actions remove-rule-footer">
      <Button ref={cancel} aria-disabled={pending} onClick={onCancel}>Cancel</Button>
      <Button variant="destructive" aria-disabled={!available || Boolean(failure)}
        pending={pending && !failure} pendingLabel="Removing…" onClick={() => onRemove(intent)}>Remove rule</Button>
    </footer>
  </ModalDialog>;
}
