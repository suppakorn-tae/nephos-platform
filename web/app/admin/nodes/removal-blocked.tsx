"use client";

import { TriangleAlert } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { Node, Problem } from "../../../data/contract";
import "../../project/operations/operations.css";
import "./removal-blocked.css";

export type RemovalBlockedState = {
  node: Pick<Node, "id" | "name">;
  controlStatus?: string;
  problem: Pick<Problem, "title" | "detail" | "request_id">;
};

export function RemovalBlocked({ state, onClose, onBackToNodeDetails }: {
  state: RemovalBlockedState;
  onClose: () => void;
  onBackToNodeDetails?: (nodeId: Node["id"]) => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { node, controlStatus, problem } = state;

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  return <ModalDialog ref={dialog} className="operations-drawer removal-blocked" aria-labelledby={title}
    aria-describedby={`${title}-subtitle`} onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={title} ref={heading} tabIndex={-1}>Removal blocked</h2>
          <p id={`${title}-subtitle`}>Remove node</p>
        </div>
        <Button className="operations-close" aria-label="Close removal blocked" onClick={onClose}>
          <span aria-hidden="true">×</span>
        </Button>
      </header>
      <div className="operations-body">
        <dl className="operation-refusal-metadata">
          <div><dt>Node</dt><dd><strong>{node.name}</strong></dd></div>
          <div><dt>Control status</dt><dd>{controlStatus || "Unknown"}</dd></div>
        </dl>
        <Alert tone="error" className="feedback-alert removal-blocked-notice">
          <strong><TriangleAlert size={16} aria-hidden="true" />{problem.title}</strong>
          {problem.detail && <p>{problem.detail}</p>}
          {problem.request_id && <p>Request ID <code>{problem.request_id}</code></p>}
        </Alert>
      </div>
      <footer className="operations-footer">
        <Button onClick={onClose}>Close</Button>
        {onBackToNodeDetails && <Button variant="primary" onClick={() => onBackToNodeDetails(node.id)}>
          Back to node details
        </Button>}
      </footer>
    </div>
  </ModalDialog>;
}
