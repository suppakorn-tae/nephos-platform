// Owns the G22 create-project drawer: the open state, the createProject write and the mapping
// of its rejection. The view stays typed props and callbacks only; the route decides the next
// action through onCreated after a committed project.
import { useCallback, useState } from "react";
import { useToasts } from "../../components/feedback/toast";
import { createSubmitGuard } from "../../components/forms/submit-guard";
import { mapProblem } from "../../components/forms/validation";
import { ApiError, createClient } from "../../data/client";
import type { Project } from "../../data/contract";
import type { CreateProjectFailure, CreateProjectSubmit } from "./create-project-view";

const api = createClient();
// Problem violations name fields as JSON pointers into the request body.
const namePointer = "/name";

type State = { open: boolean; pending: boolean; failure: CreateProjectFailure };

// Mirrors the directory copy: refusals and outages each get their own retry guidance.
function submitFallback(error: unknown, name: string) {
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 409) return `You already have a project named ${name}. Choose a different name.`;
  if (status === 401) return "Your session ended. Sign in again, then retry.";
  if (status === 403) {
    return "Project creation is unavailable for your account. Ask an administrator to check the policy.";
  }
  if (status === 422) {
    return "You have reached your project limit. Delete a project you created or ask an "
      + "administrator to raise your limit.";
  }
  if (status === 429) return "Too many attempts. Wait a moment and try again.";
  if (status === 503) return "Project creation is temporarily unavailable. Try again shortly.";
  if (status !== undefined && status !== 400) {
    return `Couldn't create the project. Nephos returned HTTP ${status}. Try again shortly.`;
  }
  return "Nephos rejected the project. Try again.";
}

function failureOf(error: unknown, name: string): Exclude<CreateProjectFailure, null> {
  const { fieldErrors, formErrors } = mapProblem(error, [namePointer], submitFallback(error, name));
  const nameMessages = [...(fieldErrors.get(namePointer) ?? [])];
  const messages = [...formErrors];
  // A 409 conflict is about the name even when the Problem carries no field violation; keep the
  // copy beside the field it explains instead of in the form alert.
  if (error instanceof ApiError && error.status === 409 && !nameMessages.length) {
    nameMessages.push(...messages.splice(0, messages.length));
  }
  return {
    messages: messages.length ? messages : undefined,
    name: nameMessages.length ? nameMessages : undefined,
  };
}

export function useCreateProject(onCreated: (project: Project) => void) {
  const { show } = useToasts();
  const [state, setState] = useState<State>({ open: false, pending: false, failure: null });
  const [submit] = useState(() => createSubmitGuard(() => {}));

  const open = useCallback(() => setState({ open: true, pending: false, failure: null }), []);
  // A cancelled drawer sends no write and keeps the directory as it was.
  const cancel = useCallback(() => setState(previous => previous.pending
    ? previous
    : { open: false, pending: false, failure: null }), []);

  const create = useCallback((draft: CreateProjectSubmit) => {
    void submit(async () => {
      setState(previous => previous.open ? { ...previous, pending: true, failure: null } : previous);
      try {
        const project = await api.createProject({
          idempotency_key: crypto.randomUUID(),
          name: draft.name,
          description: draft.description,
        });
        setState({ open: false, pending: false, failure: null });
        show({ tone: "success", message: `Project ${project.name} created.` });
        onCreated(project);
      } catch (error) {
        setState(previous => previous.open
          ? { ...previous, pending: false, failure: failureOf(error, draft.name) }
          : previous);
      }
    });
  }, [onCreated, show, submit]);

  return {
    open: state.open,
    pending: state.pending,
    failure: state.failure,
    openCreate: open,
    cancel,
    create,
  };
}
