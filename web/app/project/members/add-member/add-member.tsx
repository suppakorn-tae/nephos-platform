// Connects the O10 entry and refresh callback to the O11 drawer owner.
import { useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "../../../../components/ui/button.tsx";
import { AddMemberView } from "./add-member-view.tsx";
import { useAddMember, useAddMemberPermission } from "./use-add-member.ts";

export function AddMemberEntry({ project, projectName, onRefresh }: {
  project: string;
  projectName: string;
  onRefresh: () => void;
}) {
  const { canAdd, revoke } = useAddMemberPermission(project);
  const [open, setOpen] = useState(false);

  return <>
    <Button variant="primary" aria-haspopup={canAdd ? "dialog" : undefined} aria-disabled={!canAdd}
      title={!canAdd ? "Only project owners can add members." : undefined}
      onClick={() => setOpen(true)}>
      <span aria-hidden="true">+ </span>Add member
    </Button>
    {open && createPortal(<AddMember project={project} projectName={projectName} canAdd={canAdd}
      onCancel={() => setOpen(false)} onDenied={revoke}
      onAdded={() => { setOpen(false); onRefresh(); }} />, document.body)}
  </>;
}

function AddMember({ project, projectName, canAdd, onCancel, onDenied, onAdded }: {
  project: string;
  projectName: string;
  canAdd: boolean;
  onCancel: () => void;
  onDenied: () => void;
  onAdded: () => void;
}) {
  const owner = useAddMember(project, canAdd, onAdded, onDenied);
  return <AddMemberView {...owner} projectName={projectName} canEdit={canAdd && !owner.pending} onCancel={onCancel} />;
}
