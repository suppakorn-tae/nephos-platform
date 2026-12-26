// Presents the G3 project directory from the owner's authorized reads and callbacks, and mounts
// the G22 create-project drawer over it when the owner opens one.
import { useRef } from "react";
import { Alert } from "../../components/feedback/alert";
import { EmptyState, ErrorState, Skeleton } from "../../components/feedback/read-state";
import { FormField } from "../../components/forms/form-field";
import { RouteShell } from "../../components/route-shell";
import { Button } from "../../components/ui/button";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Me, Project, ProjectList } from "../../data/contract";
import {
  CreateProjectView, type CreateProjectFailure, type CreateProjectSubmit,
} from "./create-project-view";
import { identity, ProjectName, ProjectSwitcher } from "./project-switcher";

/** G22 drawer state owned by the route; undefined while the directory read is not ready. */
export type ProjectsCreateState = {
  open: boolean;
  pending: boolean;
  failure: CreateProjectFailure;
  createdProjects: number;
  maxProjects?: number | null;
  existingNames: readonly string[];
};

type Props = {
  page?: ProjectList;
  items: readonly Project[];
  accountId?: string;
  isAdmin?: boolean;
  policy?: Pick<Me, "project_limit" | "can_create_projects">;
  navigation: { filter: string; selected: string; number: number; sort: string; pageSize: number };
  filterLimit: number;
  sortOptions: Record<string, string>;
  pageSizes: readonly number[];
  loading: boolean;
  pending?: boolean;
  failure?: { title: string; instruction: string; requestId?: string };
  create?: ProjectsCreateState;
  administrationHref: string;
  onRefresh: () => void;
  onFilter: (value: string) => void;
  onSort: (value: string) => void;
  onPageSize: (value: number) => void;
  onSelect: (project: Project) => void;
  onCreate: () => void;
  onCreateCancel: () => void;
  onCreateSubmit: (draft: CreateProjectSubmit) => void;
  onPrevious: () => void;
  onNext: () => void;
  onFirstPage: () => void;
};

function ProjectRow({ project, accountId, active, onSelect }: {
  project: Project; accountId: string; active: boolean; onSelect: (project: Project) => void;
}) {
  return (
    <li id={project.id} aria-current={active || undefined}>
      <div>
        <Button className="project-row-name" aria-labelledby={`name-${project.id}`}
          aria-describedby={`creator-${project.id} role-${project.id}`}
          onClick={() => onSelect(project)}>
          <span id={`name-${project.id}`}><ProjectName project={project} accountId={accountId} /></span>
          {project.description && <small>{project.description}</small>}
        </Button>
      </div>
      <div><span className="field">Your role</span>
        <span id={`role-${project.id}`}>
          {project.my_role ? <StatusBadge variant={project.my_role === "viewer" ? "neutral" : "info"}>{project.my_role}</StatusBadge>
            : "Role unavailable"}
        </span>
      </div>
      <div><span className="field">Created by</span><span id={`creator-${project.id}`}>{identity(project, accountId).label}</span></div>
      <div>
        <span className="field">Created</span>
        <time dateTime={project.created_at}>{new Date(project.created_at).toLocaleDateString(undefined, {
          day: "numeric", month: "short", year: "numeric",
        })}</time>
      </div>
    </li>
  );
}

export function ProjectsView({
  page, items, accountId = "", isAdmin, policy, navigation, filterLimit, sortOptions, pageSizes,
  loading, pending, failure, create, administrationHref, onRefresh, onFilter, onSort, onPageSize,
  onSelect, onCreate, onCreateCancel, onCreateSubmit, onPrevious, onNext, onFirstPage,
}: Props) {
  const { filter, selected, number, sort, pageSize } = navigation;
  const search = useRef<HTMLInputElement>(null);
  const active = page?.items.find(project => project.id === selected);
  const limit = policy?.project_limit;
  const maxProjects = limit?.max_projects;
  const createDisabled = !policy?.can_create_projects || pending;

  return (
    <>
      <div className="projects">
        <header className="projects-header">
        <img src="/nephos.svg" width="88" height="20" alt="Nephos" />
        <ProjectSwitcher projects={page?.items ?? []} accountId={accountId}
          active={active} select={onSelect} pageNumber={page && page.total_size > page.items.length ? number : undefined} />
        {isAdmin && <a className="administration" href={administrationHref}>Administration</a>}
      </header>
      <div className="projects-rail" aria-hidden="true">
        <span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path d="M3 6h7l2 2h9v12H3z" />
        </svg></span>
      </div>
      <RouteShell scope="public" className="projects-main">
        <h1>Projects</h1>
        <p>Projects you belong to.{maxProjects != null && <> You can create up to {maxProjects}.</>}</p>
        {limit?.over_limit && <Alert tone="warning">
          You’re over your project limit ({limit.created_projects}{maxProjects != null && <> of {maxProjects}</>}).
          You keep your projects. To create another, delete a project you created or ask an administrator to raise your limit.
        </Alert>}
        <section aria-label="Your projects">
          <div className="panel-heading">
            <h2>Projects{page && <span> ({page.total_size})</span>}</h2>
            <div className="panel-actions">
              <Button onClick={onRefresh} aria-disabled={loading} pendingLabel={pending ? "Updating…" : undefined}>
                {failure ? "Retry" : "Refresh"}
              </Button>
              {page && <Button variant="primary" aria-disabled={createDisabled}
                aria-describedby={createDisabled && !pending ? "project-create-policy" : undefined} onClick={onCreate}>
                <span aria-hidden="true">+ </span>Create project
              </Button>}
            </div>
          </div>
          {page && !policy && <Alert className="read-state">
            <span id="project-create-policy">Project creation permissions are unavailable. Refresh to check again.</span>
          </Alert>}
          {policy && !policy.can_create_projects && <p id="project-create-policy" className="visually-hidden">
            Your account cannot create projects under the current policy.
          </p>}
          <div className="tools">
            <div className="filter">
              <FormField id="projects-filter" label="Filter this page" hint="Filter by project name, creator or role.">
                {control => <input {...control} ref={search} type="search" placeholder="Filter by name, creator or role"
                  maxLength={filterLimit} value={filter} onChange={event => onFilter(event.target.value)} />}
              </FormField>
            </div>
            <div className="sort">
              <FormField id="projects-sort" label="Sort by">
                {control => <select {...control} value={sort} disabled={!page || pending}
                  onChange={event => onSort(event.target.value)}>
                  {Object.entries(sortOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>}
              </FormField>
            </div>
          </div>
          <div className="visually-hidden" role="status">{pending ? "Updating projects…" : ""}</div>
          <div className="visually-hidden" role="status" aria-atomic="true">
            {items.length > 0 && filter.trim() ? `${items.length} of ${page?.items.length} shown on this page.` : ""}
          </div>
          {loading && <Skeleton label="Loading projects…" />}
          {failure && <>
            <ErrorState {...failure} />
            {number > 1 && <div className="read-state"><Button onClick={onFirstPage}>Go to first page</Button></div>}
          </>}
          {page && (items.length ? <>
            <div className="columns" aria-hidden="true">
              <span>Name</span><span>Your role</span><span>Created by</span><span>Created</span>
            </div>
            <ul role="list" aria-label="Projects">{items.map(project =>
              <ProjectRow key={project.id} project={project} accountId={accountId}
                active={active?.id === project.id} onSelect={onSelect} />)}
            </ul>
          </> : <EmptyState message={page.items.length ? "No matches on this page."
            : page.total_size ? "No projects on this page." : "No projects yet."}
            action={filter && page.items.length > 0 ? <Button onClick={() => {
              onFilter("");
              search.current?.focus();
            }}>Clear filter</Button> : undefined} />)}
          <footer>
            <FormField id="projects-page-size" label="Rows per page">
              {control => <select {...control} value={pageSize} disabled={!page || pending}
                onChange={event => onPageSize(Number(event.target.value))}>
                {pageSizes.map(size => <option key={size}>{size}</option>)}
              </select>}
            </FormField>
            <span role="status">{page ? `${page.total_size} total · Page ${number}` : ""}</span>
            <Button aria-disabled={!page || pending || number === 1} onClick={onPrevious}>Previous</Button>
            <Button aria-disabled={pending || !page?.next_page_token} onClick={onNext}>Next</Button>
          </footer>
        </section>
      </RouteShell>
      </div>
      {/* G22 opens over the directory, outside the .projects wrapper so the G3 footer rules
          cannot reach the drawer. The underlying list keeps its state and scroll. */}
      {create?.open && <CreateProjectView
        createdProjects={create.createdProjects}
        maxProjects={create.maxProjects}
        existingNames={create.existingNames}
        pending={create.pending}
        failure={create.failure}
        onCancel={onCreateCancel}
        onSubmit={onCreateSubmit} />}
    </>
  );
}
