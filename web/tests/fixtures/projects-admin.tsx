// Mounts the A14 Projects screen with synthetic reads and records owner callbacks.
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { ProjectsAdminView } from "../../app/admin/projects/projects-view";
import type {
  ProjectsAdminDraft, ProjectsMutationFailure, ProjectsNavigation, ProjectsPending,
  ProjectsReadFailure, ProjectsSort,
} from "../../app/admin/projects/projects-view";
import type { AdminProjectList, QuotaDefaults, Settings } from "../../data/contract";

type RecordedEvent =
  | { event: "save"; draft: ProjectsAdminDraft }
  | { event: "filter"; value: string }
  | { event: "sort"; sort: ProjectsSort }
  | { event: "pageSize"; size: number }
  | { event: "refresh" }
  | { event: "previous" }
  | { event: "next" }
  | { event: "dismissReview" };

declare global {
  interface Window {
    projectsFixture: {
      page: AdminProjectList;
      settings: Settings;
      quotaDefaults: QuotaDefaults;
      isAdmin: boolean;
      navigation?: Partial<ProjectsNavigation>;
    };
    projectsEvents: RecordedEvent[];
    projectsControl: {
      setMutation: (state: { pending?: ProjectsPending; failure?: ProjectsMutationFailure }) => void;
      setRead: (state: {
        loading?: boolean; failure?: ProjectsReadFailure | null; reviewNotice?: boolean;
      }) => void;
    };
  }
}

// The harness plays the owner: it derives the visible page from the recorded filter state.
function Projects() {
  const initial = window.projectsFixture;
  const [nav, setNav] = useState<ProjectsNavigation>({
    filter: "", number: 1, pageSize: 25, sort: "name-asc", ...initial.navigation,
  });
  const [read, setRead] = useState<{
    loading: boolean; failure: ProjectsReadFailure | null; reviewNotice: boolean;
  }>({ loading: false, failure: null, reviewNotice: false });
  const [mutation, setMutation] = useState<{
    pending: ProjectsPending; failure: ProjectsMutationFailure;
  }>({ pending: null, failure: null });
  window.projectsControl = {
    setMutation: state => setMutation(previous => ({ ...previous, ...state })),
    setRead: state => setRead(previous => ({ ...previous, ...state })),
  };

  const page = useMemo(() => {
    const filtered = initial.page.items
      .filter(project => !nav.filter || project.name.includes(nav.filter.toLowerCase()))
      .sort((a, b) => nav.sort === "name-asc" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name));
    const start = (nav.number - 1) * nav.pageSize;
    const items = filtered.slice(start, start + nav.pageSize);
    return {
      items,
      total_size: filtered.length,
      next_page_token: start + items.length < filtered.length ? "page-" + (nav.number + 1) : null,
    };
  }, [initial.page.items, nav]);

  const record = (event: RecordedEvent) => { window.projectsEvents.push(event); };

  return <ProjectsAdminView
    page={page}
    navigation={nav}
    settings={initial.settings}
    quotaDefaults={initial.quotaDefaults}
    isAdmin={initial.isAdmin}
    loading={read.loading}
    failure={read.failure}
    pending={mutation.pending}
    mutationFailure={mutation.failure}
    reviewNotice={read.reviewNotice}
    onSave={draft => record({ event: "save", draft })}
    onFilter={value => { setNav(previous => ({ ...previous, filter: value, number: 1 })); record({ event: "filter", value }); }}
    onSortChange={sort => { setNav(previous => ({ ...previous, sort })); record({ event: "sort", sort }); }}
    onPageSize={size => { setNav(previous => ({ ...previous, pageSize: size, number: 1 })); record({ event: "pageSize", size }); }}
    onRefresh={() => record({ event: "refresh" })}
    onPreviousPage={() => { setNav(previous => ({ ...previous, number: Math.max(1, previous.number - 1) })); record({ event: "previous" }); }}
    onNextPage={() => { setNav(previous => ({ ...previous, number: previous.number + 1 })); record({ event: "next" }); }}
    onDismissReview={() => { setRead(previous => ({ ...previous, reviewNotice: false })); record({ event: "dismissReview" }); }}
  />;
}

window.projectsEvents = window.projectsEvents ?? [];
createRoot(document.getElementById("fixture")!).render(<Projects />);
