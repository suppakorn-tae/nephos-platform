// A41 presents the certificate read owned by Node details.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Node } from "../../../data/contract";
import "../users/_edit-user/edit-user.css";
import "./node-certificate.css";

export type CertificateState =
  | { kind: "loading"; name: string }
  | { kind: "error" | "denied"; requestId?: string }
  | { kind: "unavailable"; name: string }
  | { kind: "ready"; node: Pick<Node, "name" | "certificate">; checkedAt: number };

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

function CertificateDate({ value }: { value?: string }) {
  return value && Number.isFinite(Date.parse(value))
    ? <time dateTime={value}>{dateFormat.format(new Date(value))}</time>
    : "Unknown";
}

function CertificateDetails({ node, checkedAt }: Pick<Extract<CertificateState, { kind: "ready" }>, "node" | "checkedAt">) {
  const [now, setNow] = useState(checkedAt);
  const expires = Date.parse(node.certificate?.not_after ?? "");
  const expired = expires <= now;

  useEffect(() => {
    if (!Number.isFinite(expires)) return;
    let timeout: number | undefined;
    const checkExpiry = () => {
      window.clearTimeout(timeout);
      const now = Date.now();
      setNow(now);
      const remaining = expires - now;
      if (remaining > 0) timeout = window.setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
    };
    checkExpiry();
    document.addEventListener("visibilitychange", checkExpiry);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", checkExpiry);
    };
  }, [expires]);

  return <>
    <dl className="node-certificate-fields">
      <dt>Node</dt><dd><strong>{node.name}</strong></dd>
      <dt>Issuer</dt><dd>Strata cluster CA</dd>
      <dt>Status</dt><dd>{expired ? <StatusBadge variant="error">Expired</StatusBadge>
        : Number.isFinite(expires) ? "Valid" : "Unknown"}</dd>
      <dt>Renewal</dt><dd><CertificateDate value={node.certificate?.renews_at} /></dd>
    </dl>
    <section className="node-certificate-next">
      <h3>Next step</h3>
      <p>{expired ? <>The certificate expired on <CertificateDate value={node.certificate?.not_after} />. Check the node’s connection to the cluster.</>
        : "Strata renews the certificate automatically. Removing the node revokes its certificate."}</p>
    </section>
  </>;
}

export function NodeCertificate({ state, onClose, onRetry }: {
  state: CertificateState;
  onClose: () => void;
  onRetry: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  const dismiss = () => {
    dialog.current?.close();
    onClose();
  };

  return <ModalDialog ref={dialog} className="edit-user-drawer node-certificate-drawer"
    aria-labelledby={id} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={id} ref={heading} tabIndex={-1}>Node certificate</h2>
        <p id={`${id}-subtitle`}>Cluster security</p>
      </div>
      <Button aria-label="Close node certificate" onClick={dismiss}><span aria-hidden="true">×</span></Button>
    </header>
    <div className="edit-user-body node-certificate-body">
      {state.kind === "loading" && <Skeleton label={`Loading certificate for ${state.name}…`} />}
      {state.kind === "error" && <ErrorState title="Could not load the node certificate."
        instruction="Retry the read or close to return to node details." requestId={state.requestId}
        action={<Button onClick={() => { heading.current?.focus(); onRetry(); }}>Retry</Button>} />}
      {state.kind === "denied" && <ErrorState title="Certificate access unavailable."
        instruction="Only administrators can view node certificates." requestId={state.requestId} />}
      {state.kind === "unavailable" && <EmptyState message={`Certificate details are unavailable for ${state.name}.`} />}
      {state.kind === "ready" && <CertificateDetails node={state.node} checkedAt={state.checkedAt} />}
    </div>
    <footer className="edit-user-footer"><Button onClick={dismiss}>Close</Button></footer>
  </ModalDialog>;
}
