// Mounts the A11 Users screen with synthetic rows and records owner callbacks.
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { UsersView } from "../../app/admin/users/users-view";
import type {
  UserCreateDraft, UserEditDraft, UsersKindFilter, UsersMutationFailure, UsersNavigation,
  UsersPending, UsersReadFailure, UsersSort,
} from "../../app/admin/users/users-view";
import type { AdminUser } from "../../data/contract";

type RecordedEvent =
  | { event: "create"; draft: UserCreateDraft }
  | { event: "edit"; userId: string; draft: UserEditDraft }
  | { event: "reset"; userId: string; password: string }
  | { event: "disable"; userId: string; disabled: boolean }
  | { event: "delete"; userId: string }
  | { event: "filter"; value: string }
  | { event: "kind"; kind: UsersKindFilter }
  | { event: "sort"; sort: UsersSort }
  | { event: "pageSize"; size: number }
  | { event: "refresh" }
  | { event: "previous" }
  | { event: "next" };

declare global {
  interface Window {
    usersFixture: { users: AdminUser[]; isAdmin: boolean; navigation?: Partial<UsersNavigation> };
    usersEvents: RecordedEvent[];
    usersControl: {
      setMutation: (state: { pending?: UsersPending; failure?: UsersMutationFailure }) => void;
      setRead: (state: { loading?: boolean; failure?: UsersReadFailure | null }) => void;
    };
  }
}

// The harness plays the owner: it derives the visible page from the recorded filter state.
function Users() {
  const initial = window.usersFixture;
  const [nav, setNav] = useState<UsersNavigation>({
    filter: "", kind: "all", number: 1, pageSize: 25, sort: "name-asc", ...initial.navigation,
  });
  const [read, setRead] = useState<{ loading: boolean; failure: UsersReadFailure | null }>({
    loading: false, failure: null,
  });
  const [mutation, setMutation] = useState<{ pending: UsersPending; failure: UsersMutationFailure }>({
    pending: null, failure: null,
  });
  window.usersControl = {
    setMutation: state => setMutation(previous => ({ ...previous, ...state })),
    setRead: state => setRead(previous => ({ ...previous, ...state })),
  };

  const page = useMemo(() => {
    const filtered = initial.users
      .filter(user => !nav.filter
        || user.display_name.toLowerCase().includes(nav.filter.toLowerCase())
        || user.username.toLowerCase().includes(nav.filter.toLowerCase()))
      .filter(user => nav.kind === "all" || user.kind === nav.kind)
      .sort((a, b) => nav.sort === "name-asc"
        ? a.display_name.localeCompare(b.display_name)
        : b.display_name.localeCompare(a.display_name));
    const start = (nav.number - 1) * nav.pageSize;
    const items = filtered.slice(start, start + nav.pageSize);
    return {
      items,
      total_size: filtered.length,
      next_page_token: start + items.length < filtered.length ? "page-" + (nav.number + 1) : null,
    };
  }, [initial.users, nav]);

  const record = (event: RecordedEvent) => { window.usersEvents.push(event); };

  return <UsersView
    page={page}
    navigation={nav}
    isAdmin={initial.isAdmin}
    loading={read.loading}
    failure={read.failure}
    pending={mutation.pending}
    mutationFailure={mutation.failure}
    onCreate={draft => record({ event: "create", draft })}
    onEdit={(user, draft) => record({ event: "edit", userId: user.id, draft })}
    onResetPassword={(user, password) => record({ event: "reset", userId: user.id, password })}
    onSetDisabled={(user, disabled) => record({ event: "disable", userId: user.id, disabled })}
    onDelete={user => record({ event: "delete", userId: user.id })}
    onFilter={value => { setNav(previous => ({ ...previous, filter: value, number: 1 })); record({ event: "filter", value }); }}
    onKindChange={kind => { setNav(previous => ({ ...previous, kind, number: 1 })); record({ event: "kind", kind }); }}
    onSortChange={sort => { setNav(previous => ({ ...previous, sort })); record({ event: "sort", sort }); }}
    onPageSize={size => { setNav(previous => ({ ...previous, pageSize: size, number: 1 })); record({ event: "pageSize", size }); }}
    onRefresh={() => record({ event: "refresh" })}
    onPreviousPage={() => { setNav(previous => ({ ...previous, number: Math.max(1, previous.number - 1) })); record({ event: "previous" }); }}
    onNextPage={() => { setNav(previous => ({ ...previous, number: previous.number + 1 })); record({ event: "next" }); }}
  />;
}

window.usersEvents = window.usersEvents ?? [];
createRoot(document.getElementById("fixture")!).render(<Users />);

