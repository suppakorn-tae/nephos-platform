// Renders N5 from the VPC owner's current sharing state and allowed actions.
"use client";

import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { EmptyState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { Ref as ResourceRef } from "../../../data/contract";
import "./vpc-sharing.css";

export type VpcSharingRow = {
  project: ResourceRef;
  workload_count?: number;
  shared_at: string;
  shared_by?: ResourceRef | null;
  /** Supplied when the owner can offer removal for this share. */
  onUnshare?: (projectId: string) => void;
};

type ShareEditor = {
  projects: readonly ResourceRef[];
  projectId: string;
  onProjectChange: (projectId: string) => void;
  /** Receives the draft for shareVpc. Request handling belongs to the owner. */
  onShare?: (draft: { project_id: string }) => void;
  onCancel: () => void;
  pending?: boolean;
  error?: string;
};

export type VpcSharingProps = {
  vpcName: string;
  ownerProjectName: string;
  shares: readonly VpcSharingRow[];
  total?: number;
  onOpenShare?: () => void;
  editor?: ShareEditor;
  unshareError?: string;
};

const sharedDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

function ShareVpcDialog({ vpcName, ownerProjectName, editor }: {
  vpcName: string;
  ownerProjectName: string;
  editor: ShareEditor;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const projectField = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const project = editor.projects.find(project => project.id === editor.projectId);
  const canEdit = !!editor.onShare && editor.projects.length > 0;

  useLayoutEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    if (projectField.current?.disabled) heading.current?.focus();
    else projectField.current?.focus();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return <ModalDialog ref={dialog} className="vpc-share-dialog" aria-labelledby={`${id}-title`}
    aria-describedby={`${id}-impact`} onCancel={event => {
      event.preventDefault();
      editor.onCancel();
    }}>
    <form onSubmit={event => {
      event.preventDefault();
      event.stopPropagation();
      if (project && !editor.pending) editor.onShare?.({ project_id: project.id });
    }}>
      <div className="vpc-share-dialog-body">
        <header>
          <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>Share {vpcName}</h2>
          <Button className="vpc-share-close" aria-label="Close" title="Close" onClick={editor.onCancel}>×</Button>
        </header>
        <FormField id={`${id}-project`} label="Project" hint="Projects where you’re an owner.">
          {control => <Select {...control} ref={projectField} value={project?.id ?? ""}
            disabled={!canEdit || editor.pending}
            onValueChange={next => editor.onProjectChange(next)}>
            <SelectItem value="" disabled>{editor.projects.length ? "Select a project" : "No eligible projects"}</SelectItem>
            {editor.projects.map(candidate => <SelectItem key={candidate.id} value={candidate.id}>
              {candidate.name}
            </SelectItem>)}
          </Select>}
        </FormField>
        <p id={`${id}-impact`} className="vpc-share-impact">
          {project ? `${project.name} can place Orbs in every subnet of ${vpcName}.`
            : "The selected project can place Orbs in every subnet of this VPC."}{" "}
          Only {ownerProjectName} can add subnets, change rules or delete the VPC.
        </p>
        {editor.error && <Alert tone="error">{editor.error}</Alert>}
      </div>
      <footer>
        <Button onClick={editor.onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" aria-disabled={!project || !editor.onShare}
          pending={editor.pending ?? false} pendingLabel="Sharing…">Share</Button>
      </footer>
    </form>
  </ModalDialog>;
}

export function VpcSharing({ vpcName, ownerProjectName, shares, total, onOpenShare, editor,
  unshareError }: VpcSharingProps) {
  const id = useId();

  return <section className="vpc-sharing" aria-labelledby={id}>
    <header>
      <div>
        <h2 id={id}>Shared with <span>({total ?? shares.length})</span></h2>
        <p>The whole VPC is shared. {ownerProjectName} keeps the range, the quota and the right to delete it.</p>
      </div>
      {onOpenShare && <Button variant="primary" onClick={onOpenShare}>
        <span aria-hidden="true">＋ </span>Share with project
      </Button>}
    </header>
    {unshareError && <Alert tone="error">{unshareError}</Alert>}
    {shares.length ? <table role="table" aria-labelledby={id}>
      <thead role="rowgroup"><tr role="row">
        <th scope="col" role="columnheader">Project</th>
        <th scope="col" role="columnheader">Their Orbs here</th>
        <th scope="col" role="columnheader">Shared</th>
        <th scope="col" role="columnheader"><span className="visually-hidden">Actions</span></th>
      </tr></thead>
      <tbody role="rowgroup">{shares.map(share => <tr key={share.project.id} role="row">
        <th scope="row" role="rowheader">{share.project.name}</th>
        <td role="cell"><span className="vpc-share-cell-label" aria-hidden="true">Their Orbs here</span>
          {share.workload_count ?? "Unavailable"}
        </td>
        <td role="cell"><span className="vpc-share-cell-label" aria-hidden="true">Shared</span>
          <time dateTime={share.shared_at}>{sharedDate.format(new Date(share.shared_at))}</time>
          {share.shared_by && ` by ${share.shared_by.name}`}
        </td>
        <td role="cell" className="vpc-share-row-action">{share.onUnshare && <Button
          aria-label={`Remove sharing with ${share.project.name}`}
          onClick={() => share.onUnshare?.(share.project.id)}>Remove sharing</Button>}</td>
      </tr>)}</tbody>
    </table> : <EmptyState message="This VPC hasn’t been shared with any projects." />}
    {editor && <ShareVpcDialog vpcName={vpcName} ownerProjectName={ownerProjectName} editor={editor} />}
  </section>;
}
