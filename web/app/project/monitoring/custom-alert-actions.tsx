// O20 offers the commands the owner permits for one custom alert policy row.
"use client";

import { EllipsisVertical, Eye, Pencil, Trash2 } from "lucide-react";
import { useRef } from "react";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import "./custom-alert-actions.css";

// The inline commands on a custom row. The PNG keeps deletion in the overflow menu.
const commands = [
  { command: "updateAlertPolicy", label: "Edit", Icon: Pencil },
  { command: "previewAlertPolicy", label: "Preview", Icon: Eye },
] as const;

export type CustomAlertCommand = (typeof commands)[number]["command"] | "deleteAlertPolicy";

// Local route projection of the API's AlertPolicy. Replace with the generated type when the web bindings include it.
export type AlertPolicyRow = {
  id: string;
  name: string;
  enabled: boolean;
  built_in: "node_down" | "pool_warn" | "pool_block" | "workload_crashed" | "range_reserved" | "backup_failed" | "quota_near_cap" | null;
};

// updateAlertPolicy and deleteAlertPolicy take the project and policy parameters plus If-Match; the owner holds the etag.
export type CustomAlertIntent = { command: CustomAlertCommand; projectId: string; policyId: string };

type Props = {
  projectId: string;
  policy: AlertPolicyRow;
  /** The owner's permitted commands for this row. Unlisted commands stay hidden. */
  allowedCommands: readonly CustomAlertCommand[];
  onCommand: (intent: CustomAlertIntent) => void;
};

export function CustomAlertActions({ projectId, policy, allowedCommands, onCommand }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const chosen = useRef<CustomAlertCommand | null>(null);
  // Built-in policies are protected: only O21's Turn off command may act on them.
  if (policy.built_in !== null) return null;
  const visible = commands.filter(({ command }) => allowedCommands.includes(command));
  const canDelete = allowedCommands.includes("deleteAlertPolicy");
  if (!visible.length && !canDelete) return null;
  const emit = (command: CustomAlertCommand) => onCommand({ command, projectId, policyId: policy.id });

  return <div className="custom-alert-actions">
    {visible.map(({ command, label, Icon }) =>
      <Button key={command} data-command={command} aria-label={`${label} ${policy.name}`}
        onClick={() => emit(command)}>
        <Icon size={14} aria-hidden="true" />{label}
      </Button>)}
    {canDelete && <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={trigger} className="custom-alert-more" aria-label={`More actions for ${policy.name}`}>
          <EllipsisVertical size={15} aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" collisionPadding={8} className="custom-alert-menu"
        onCloseAutoFocus={event => {
          const command = chosen.current;
          chosen.current = null;
          const opener = trigger.current;
          if (opener?.isConnected) {
            event.preventDefault();
            opener.focus();
          }
          // The owner opens O22, O23 or O24 only after focus returns to the row.
          if (command) emit(command);
        }}>
        <DropdownMenuItem variant="destructive" onSelect={() => { chosen.current = "deleteAlertPolicy"; }}>
          <Trash2 size={14} aria-hidden="true" />Delete policy
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>}
  </div>;
}
