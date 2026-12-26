// Owns O11 authorization, scoped account reads and the explicit membership write.
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useToasts } from "../../../../components/feedback/toast.tsx";
import { createSubmitGuard } from "../../../../components/forms/submit-guard.ts";
import { mapProblem } from "../../../../components/forms/validation.ts";
import { ApiError, createClient } from "../../../../data/client.ts";
import type { AccountSummary, AccountSummaryList, MemberCreate, Role } from "../../../../data/contract";

const api = createClient();
const deadline = 20_000;

type Search = {
  page?: AccountSummaryList;
  loading: boolean;
  error?: { requestId?: string };
};

type Failure = {
  person?: readonly string[];
  role?: readonly string[];
  form?: readonly string[];
  requestId?: string;
  duplicate?: boolean;
};

export function useAddMemberPermission(project: string) {
  const scope = useSearchParams().get("project");
  const [owner, setOwner] = useState(false);

  useEffect(() => {
    if (scope !== project) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(deadline)]);
    void api.getProjectSummary({ project }, signal).then(({ project: summary }) => {
      if (!signal.aborted) setOwner(summary.id === project && summary.my_role === "owner");
    }, () => {
      if (!controller.signal.aborted) setOwner(false);
    });
    return () => controller.abort();
  }, [project, scope]);

  return { canAdd: scope === project && owner, revoke: () => setOwner(false) };
}

export function useAddMember(project: string, canAdd: boolean, onAdded: () => void, onDenied: () => void) {
  const { show } = useToasts();
  const [query, setQuery] = useState("");
  const [account, setAccount] = useState<AccountSummary>();
  const [role, setRole] = useState<Role>("member");
  const [search, setSearch] = useState<Search>({ loading: false });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const [submitOnce] = useState(() => createSubmitGuard(setPending));
  const read = useRef<AbortController | null>(null);
  const write = useRef<AbortController | null>(null);
  const keys = useRef(new Map<string, string>());

  useEffect(() => () => { read.current?.abort(); write.current?.abort(); }, []);

  async function find(term: string, previous?: AccountSummaryList) {
    read.current?.abort();
    const q = term.trim();
    if (!canAdd || !q) {
      setSearch({ loading: false });
      return;
    }
    const controller = new AbortController();
    read.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(deadline)]);
    setSearch({ page: previous, loading: true });
    try {
      const result = await api.searchAccounts({ q, page_token: previous?.next_page_token ?? undefined }, signal);
      signal.throwIfAborted();
      const items = previous
        ? [...new Map([...previous.items, ...result.items].map(item => [item.id, item])).values()]
        : result.items;
      setSearch({ page: { ...result, items }, loading: false });
    } catch (error) {
      if (!controller.signal.aborted) {
        setSearch({ page: previous, loading: false,
          error: { requestId: error instanceof ApiError ? error.requestId : undefined } });
      }
    }
  }

  function changeQuery(value: string) {
    setQuery(value);
    setAccount(undefined);
    setFailure(undefined);
    void find(value);
  }

  function selectAccount(value: AccountSummary) {
    if (account?.id !== value.id) setFailure(undefined);
    setAccount(value);
  }

  function changeRole(value: Role) {
    setRole(value);
    setFailure(previous => previous?.duplicate ? previous : undefined);
  }

  function submit() {
    if (!canAdd || !account || failure?.duplicate) return;
    const draft: MemberCreate = { account_id: account.id, role };
    void submitOnce(async () => {
      setFailure(undefined);
      const draftKey = JSON.stringify(draft);
      // Reuse the key for this draft if the server committed but the reply was lost.
      const key = keys.current.get(draftKey) ?? crypto.randomUUID();
      keys.current.set(draftKey, key);
      const controller = new AbortController();
      write.current = controller;
      try {
        const saved = await api.addMember({ project, ...draft, idempotency_key: key },
          AbortSignal.any([controller.signal, AbortSignal.timeout(deadline)]));
        if (controller.signal.aborted) return;
        show({ tone: "success", message: `${saved.account.display_name} was added to the project.` });
        onAdded();
      } catch (error) {
        if (controller.signal.aborted) return;
        const status = error instanceof ApiError ? error.status : undefined;
        const requestId = error instanceof ApiError ? error.requestId : undefined;
        if (status === 409) {
          setFailure({ duplicate: true, person: ["This account is already a member of the project."], requestId });
          return;
        }
        if (status === 403) onDenied();
        const fallback = status === 403 ? "Only project owners can add members."
          : status === 401 ? "Your session ended. Sign in again, then retry."
          : "Couldn’t add the member. Try again shortly.";
        const { fieldErrors, formErrors } = mapProblem(error, ["/account_id", "/role"], fallback);
        setFailure({ person: fieldErrors.get("/account_id"), role: fieldErrors.get("/role"),
          form: formErrors, requestId });
      }
    });
  }

  return {
    query, account, role, search, pending, failure,
    canSubmit: canAdd && !!account && !failure?.duplicate,
    changeQuery, selectAccount, changeRole, submit,
    loadMore: () => void find(query, search.page),
  };
}
