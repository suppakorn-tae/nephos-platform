// Renders the read-only G3 directory and its recovery states.
"use client";

import { memo, useRef } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../components/feedback/read-state";
import { Button } from "../../components/ui/button";
import { StatusBadge } from "../../components/ui/status-badge";
import { ApiError } from "../../data/client";
import type { Project } from "../../data/contract";
import { matchesProject, sortOptions, useProjects } from "./use-projects";
import { identity, ProjectName, ProjectSwitcher } from "./project-switcher";
import "./projects.css";

const ProjectRow = memo(function ProjectRow({ project, accountId, active }: { project: Project; accountId: string; active: boolean }) {
  return (
    <li id={project.id} aria-current={active || undefined}>
      <div>
        <ProjectName project={project} accountId={accountId} />
        {project.description && <small>{project.description}</small>}
      </div>
      <div><span className="field">Your role</span>
        {project.my_role ? <StatusBadge>{project.my_role}</StatusBadge> : "Role unavailable"}
      </div>
      <div><span className="field">Created by</span>{identity(project, accountId).label}</div>
      <div>
        <span className="field">Created</span>
        <time dateTime={project.created_at}>{new Date(project.created_at).toLocaleDateString(undefined, {
          day: "numeric", month: "short", year: "numeric",
        })}</time>
      </div>
    </li>
  );
});

function readFailure(error: unknown) {
  const status = error instanceof ApiError ? error.status : undefined;
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  if ((error instanceof Error && error.name === "TimeoutError") || status === 408 || status === 504) return {
    title: "The project directory took too long to respond.",
    instruction: "Retry. If the request times out again, contact your administrator.", requestId,
  };
  if (status === 429) return {
    title: "Too many requests.", instruction: "Wait a moment before retrying.", requestId,
  };
  if (status === 401) return { title: "Your session ended.", instruction: "Sign in again, then retry.", requestId };
  if (status === 403) return {
    title: "You don’t have access to these projects.",
    instruction: "Ask your administrator to verify your access, then retry.", requestId,
  };
  if (status === 0) return {
    title: "Nephos returned an invalid project directory response.",
    instruction: "Retry. If the problem persists, contact your administrator.", requestId,
  };
  if (status) return {
    title: status >= 500 ? "The project directory is unavailable." : "Nephos rejected the directory request.",
    instruction: `Nephos returned HTTP ${status}. Retry shortly. If this continues, contact your administrator.`, requestId,
  };
  return {
    title: "Couldn’t reach the project directory.",
    instruction: "Check your connection to Nephos and retry.", requestId,
  };
}

export default function Projects() {
  const { state, navigation, filterLimit, refresh, setFilter, setSort, select, changePage } = useProjects();
  const { filter, selected, number } = navigation;
  const search = useRef<HTMLInputElement>(null);
  const page = state.kind === "ready" ? state.page : undefined;
  const accountId = state.kind === "ready" ? state.accountId : "";
  const active = page?.items.find(project => project.id === selected);
  const items = page?.items.filter(project => matchesProject(project, filter));
  const token = page?.next_page_token;
  const pending = state.kind === "ready" && state.pending;

  function selectProject(project: Project) {
    select(project);
    requestAnimationFrame(() => document.getElementById(project.id)?.scrollIntoView({ block: "nearest" }));
  }

  return (
    <div className="projects">
      <header><img src="/nephos.svg" width="108" height="24" alt="Nephos" />
        {page && page.items.length > 0 && <ProjectSwitcher projects={page.items} accountId={accountId}
          active={active} select={selectProject} pageNumber={page.total_size > page.items.length ? number : undefined} />}
      </header>
      <main>
        <h1>Projects</h1>
        <p>Projects you belong to</p>
        <section aria-label="Your projects">
          <div className="tools">
            <div className="filter">
              <label htmlFor="projects-filter">Filter this page</label>
              <input id="projects-filter" ref={search} type="search" aria-describedby="projects-filter-hint"
                placeholder="Name, creator or role" maxLength={filterLimit} value={filter}
                onChange={event => setFilter(event.target.value)} />
              <span id="projects-filter-hint" className="visually-hidden">Filter by project name, creator or role.</span>
            </div>
            <div className="sort">
              <label htmlFor="projects-sort">Sort by</label>
              <select id="projects-sort" value={navigation.sort} disabled={!page || pending}
                onChange={event => setSort(event.target.value)}>
                {Object.entries(sortOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <Button onClick={refresh} aria-disabled={state.kind === "loading"}
              pendingLabel={pending ? "Updating…" : undefined}>
              {state.kind === "error" ? "Retry" : "Refresh"}
            </Button>
          </div>
          <div className="visually-hidden" role="status">{pending ? "Updating projects…" : ""}</div>
          <div className="visually-hidden" role="status" aria-atomic="true">
            {items?.length && filter.trim() ? `${items.length} of ${page?.items.length} shown on this page.` : ""}
          </div>
          {state.kind === "loading" && <Skeleton label="Loading projects…" />}
          {state.kind === "error" && <>
            <ErrorState {...readFailure(state.error)} />
            {number > 1 && <div className="read-state">
              <Button onClick={() => changePage(1)}>Go to first page</Button>
            </div>}
          </>}
          {page && items && <>
            {items.length ? <>
              <div className="columns" aria-hidden="true">
                <span>Name</span><span>Your role</span><span>Created by</span><span>Created</span>
              </div>
              <ul role="list" aria-label="Projects">{items.map(project =>
                <ProjectRow key={project.id} project={project} accountId={accountId} active={active?.id === project.id} />)}
              </ul>
            </> : <EmptyState message={page.items.length ? "No matches on this page."
              : page.total_size ? "No projects on this page." : "No projects yet."}
              action={filter && page.items.length > 0 ? <Button onClick={() => {
                setFilter("");
                search.current?.focus();
              }}>Clear filter</Button> : undefined} />}
          </>}
          <footer>
            <span role="status">{page ? `${page.total_size} total · Page ${number}` : ""}</span>
            <Button aria-disabled={!page || pending || number === 1}
              onClick={() => page && number > 1 && changePage(number - 1)}>Previous</Button>
            <Button aria-disabled={pending || !token}
              onClick={() => token && changePage(number + 1, token)}>Next</Button>
          </footer>
        </section>
      </main>
    </div>
  );
}
