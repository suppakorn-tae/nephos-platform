"use client";

import { Copy, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { Content, Overlay, Portal, Root, Title } from "../../../components/ui/dialog";
import { Label } from "../../../components/ui/label";
import type { CreateResult } from "../../../data/contract";
import "./private-key-once.css";

type Props = {
  orbName: string;
  result: Pick<CreateResult, "operation" | "generated_private_key">;
  onCopy?: (privateKey: string) => void;
  onDownload?: (privateKey: string, filename: string) => void;
  /** Clear the transient response, unmount the dialog, and open progress for this operation. */
  onContinue: (operationId: CreateResult["operation"]["id"]) => void;
};

/** Mount for a single accepted create that requested a generated key. */
export function PrivateKeyOnce({ orbName, result, onCopy, onDownload, onContinue }: Props) {
  const [saved, setSaved] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const descriptionId = useId();
  const savedId = useId();
  const privateKey = result.generated_private_key;
  const filename = `${orbName}.pem`;
  const leave = () => onContinue(result.operation.id);

  return <Root open onOpenChange={open => { if (!open) leave(); }}>
    <Portal>
      <Overlay className="confirm-overlay" />
      <Content className="confirm-dialog orb-private-key" aria-describedby={descriptionId}
        onInteractOutside={event => event.preventDefault()}
        onOpenAutoFocus={event => {
          event.preventDefault();
          title.current?.focus();
        }}>
        <header className="orb-private-key-header">
          <Title ref={title} tabIndex={-1} className="confirm-dialog-title">
            {privateKey ? "Save your private key" : "Private key unavailable"}
          </Title>
          <Button className="orb-private-key-icon" aria-label="Close" onClick={leave}>
            <X size={16} aria-hidden="true" />
          </Button>
        </header>
        <p id={descriptionId} className="confirm-dialog-description">
          {privateKey
            ? <>Nephos put the public key on {orbName} and doesn’t keep the private key. Save it now. It won’t be shown again.</>
            : <>The private key for {orbName} is only shown in the first response and can’t be recovered here.</>}
        </p>
        {privateKey && <>
          <div className="orb-private-key-preview">
            <pre aria-label="Private key">{privateKey}</pre>
            {onCopy && <Button className="orb-private-key-icon" aria-label="Copy private key"
              onClick={() => onCopy(privateKey)}><Copy size={16} aria-hidden="true" /></Button>}
          </div>
          <div className="orb-private-key-acknowledgement">
            <Checkbox id={savedId} checked={saved} onCheckedChange={checked => setSaved(checked === true)} />
            <Label htmlFor={savedId}>I saved the key somewhere safe</Label>
          </div>
        </>}
        <footer className="confirm-dialog-actions orb-private-key-actions">
          {privateKey && onDownload && <Button onClick={() => onDownload(privateKey, filename)}>
            Download {filename}
          </Button>}
          <Button variant="primary" aria-disabled={!!privateKey && !saved} onClick={leave}>
            {privateKey ? "I’ve saved it" : "Continue"}
          </Button>
        </footer>
      </Content>
    </Portal>
  </Root>;
}
