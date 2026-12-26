// Mounts the A12 drawer from the A11 row action.
import { createPortal } from "react-dom";
import { useToasts } from "../../../../components/feedback/toast.tsx";
import { EditUserView } from "./edit-user-view.tsx";
import { useEditUser } from "./use-edit-user.ts";

export function EditUserPage({ userId, name, onClose, onSaved }: {
  userId: string;
  name: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { show } = useToasts();
  const editor = useEditUser(userId, () => {
    onSaved();
    show({ tone: "success", message: "User updated." });
  });
  return createPortal(<EditUserView
    name={name}
    user={editor.read.kind === "ready" ? editor.read.user : undefined}
    readFailure={editor.read.kind === "error" ? editor.read.failure : undefined}
    defaultLimit={editor.context.defaultLimit}
    sso={editor.context.sso}
    pending={editor.pending}
    saveFailure={editor.saveFailure}
    needsReview={editor.needsReview}
    needsRefresh={editor.needsRefresh}
    onClose={onClose}
    onRetry={editor.retry}
    onSave={editor.save}
    onResetPassword={editor.resetPassword}
  />, document.body);
}
