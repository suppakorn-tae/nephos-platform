"use client";

import { ChevronDown, Copy, Download, SquareTerminal } from "lucide-react";
import { useId } from "react";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import "./orb-connect-menu.css";

// Path parameters of getOrbSshConfig. Its plain-text response belongs to the download owner.
export type OrbConnectScope = Readonly<{ project: string; orb: string }>;

export type OrbConnectMenuProps = {
  scope: OrbConnectScope;
  ssh?: {
    command: string;
    addressKind: "pseudo-public" | "private";
    keyNames?: readonly string[];
  };
  onOpen?: (scope: OrbConnectScope) => void;
  onCopyCommand?: (command: string) => void;
  onOpenConsole?: (scope: OrbConnectScope) => void;
  onDownloadSshConfig?: (scope: OrbConnectScope) => void;
};

export function OrbConnectMenu({
  scope, ssh, onOpen, onCopyCommand, onOpenConsole, onDownloadSshConfig,
}: OrbConnectMenuProps) {
  const sshTitle = useId();
  const consoleHint = useId();
  const downloadHint = useId();

  return <DropdownMenu key={JSON.stringify([scope.project, scope.orb])} modal={false}
    onOpenChange={open => { if (open) onOpen?.(scope); }}>
    <DropdownMenuTrigger asChild>
      <Button className="orb-connect-trigger">Connect <ChevronDown size={14} aria-hidden="true" /></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent className="orb-connect-menu" align="end" collisionPadding={12}>
      <div role="group" aria-labelledby={sshTitle} className="orb-connect-ssh">
        <div id={sshTitle} className="orb-connect-title">SSH</div>
        {ssh ? <>
          <div className="orb-connect-command">
            <code>{ssh.command}</code>
            <DropdownMenuItem asChild disabled={!onCopyCommand} textValue="Copy SSH command"
              onSelect={() => onCopyCommand?.(ssh.command)}>
              <Button className="orb-connect-copy" aria-label="Copy SSH command" title="Copy SSH command">
                <Copy size={16} aria-hidden="true" />
              </Button>
            </DropdownMenuItem>
          </div>
          <p className="orb-connect-hint">
            {ssh.addressKind === "pseudo-public" ? "Uses the pseudo public IP." : "Uses the private IP."}
            {ssh.keyNames && (ssh.keyNames.length ? ` Your keys: ${ssh.keyNames.join(", ")}.` : " No SSH keys available.")}
          </p>
        </> : <p className="orb-connect-hint">SSH command unavailable.</p>}
      </div>
      <DropdownMenuItem className="orb-connect-action" disabled={!onOpenConsole}
        aria-label="Serial console" aria-describedby={consoleHint} onSelect={() => onOpenConsole?.(scope)}>
        <SquareTerminal size={16} aria-hidden="true" />
        <div>
          <div className="orb-connect-title">Serial console</div>
          <div id={consoleHint} className="orb-connect-hint">
            {onOpenConsole ? "In the browser." : "Console access unavailable."}
          </div>
        </div>
      </DropdownMenuItem>
      <DropdownMenuItem className="orb-connect-action" disabled={!onDownloadSshConfig}
        aria-label="Download SSH config" aria-describedby={downloadHint} onSelect={() => onDownloadSshConfig?.(scope)}>
        <Download size={16} aria-hidden="true" />
        <div>
          <div className="orb-connect-title">Download SSH config</div>
          <div id={downloadHint} className="orb-connect-hint">
            {onDownloadSshConfig ? "A Host entry for ~/.ssh/config." : "SSH config unavailable."}
          </div>
        </div>
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
