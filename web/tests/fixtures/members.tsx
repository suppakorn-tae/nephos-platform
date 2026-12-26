// Mounts the O10 Members screen with synthetic rows and records owner callbacks.
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { ToastProvider } from "../../components/feedback/toast";
import { MembersView } from "../../app/project/members/members-view";
import type {
  MembersNavigation, MembersReadFailure, MembersRoleFilter, MembersSort,
} from "../../app/project/members/members-view";
import type { MemberList } from "../../data/contract";

type RecordedEvent =
  | { event: "filter"; value: string }
  | { event: "role"; role: MembersRoleFilter }
  | { event: "sort"; sort: MembersSort }
  | { event: "pageSize"; size: number }
  | { event: "refresh" }
  | { event: "previous" }
  | { event: "next" };

declare global {
  interface Window {
    membersFixture: {
      members: MemberList["items"];
      projectName?: string;
      navigation?: Partial<MembersNavigation>;
    };
    membersEvents: RecordedEvent[];
    membersControl: {
      setRead: (state: { loading?: boolean; failure?: MembersReadFailure | null }) => void;
    };
  }
}

// The harness plays the owner: it derives the visible page from the recorded filter state.
function Members() {
  const initial = window.membersFixture;
  const [nav, setNav] = useState<MembersNavigation>({
    filter: "", role: "all", number: 1, pageSize: 25, sort: "name-asc", ...initial.navigation,
  });
  const [read, setRead] = useState<{ loading: boolean; failure: MembersReadFailure | null }>({
    loading: false, failure: null,
  });
  window.membersControl = {
    setRead: state => setRead(previous => ({ ...previous, ...state })),
  };

  const page = useMemo(() => {
    const filtered = initial.members
      .filter(member => !nav.filter
        || member.account.display_name.toLowerCase().includes(nav.filter.toLowerCase())
        || member.account.username.toLowerCase().includes(nav.filter.toLowerCase()))
      .filter(member => nav.role === "all" || member.role === nav.role)
      .sort((a, b) => nav.sort === "name-asc"
        ? a.account.display_name.localeCompare(b.account.display_name)
        : b.account.display_name.localeCompare(a.account.display_name));
    const start = (nav.number - 1) * nav.pageSize;
    const items = filtered.slice(start, start + nav.pageSize);
    return {
      items,
      total_size: filtered.length,
      next_page_token: start + items.length < filtered.length ? "page-" + (nav.number + 1) : null,
    };
  }, [initial.members, nav]);

  const record = (event: RecordedEvent) => { window.membersEvents.push(event); };

  return <ToastProvider>
    <MembersView
      selection={{ kind: "selected", projectId: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07" }}
      projectName={initial.projectName}
      page={page}
      navigation={nav}
      loading={read.loading}
      failure={read.failure}
      onFilter={value => { setNav(previous => ({ ...previous, filter: value, number: 1 })); record({ event: "filter", value }); }}
      onRoleChange={role => { setNav(previous => ({ ...previous, role, number: 1 })); record({ event: "role", role }); }}
      onSortChange={sort => { setNav(previous => ({ ...previous, sort })); record({ event: "sort", sort }); }}
      onPageSize={size => { setNav(previous => ({ ...previous, pageSize: size, number: 1 })); record({ event: "pageSize", size }); }}
      onRefresh={() => record({ event: "refresh" })}
      onPreviousPage={() => { setNav(previous => ({ ...previous, number: Math.max(1, previous.number - 1) })); record({ event: "previous" }); }}
      onNextPage={() => { setNav(previous => ({ ...previous, number: previous.number + 1 })); record({ event: "next" }); }}
    />
  </ToastProvider>;
}

window.membersEvents = window.membersEvents ?? [];
createRoot(document.getElementById("fixture")!).render(<Members />);
