// Connects the static Projects route to directory reads, navigation and the G22 create flow.
"use client";

import { ApiError } from "../../data/client";
import type { Project } from "../../data/contract";
import { ProjectsView } from "./projects-view";
import { useCreateProject } from "./use-create-project";
import { matchesProject, pageSizes, sortOptions, useProjects } from "./use-projects";
import "./projects.css";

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
  const { state, navigation, filterLimit, refresh, setFilter, setSort, setPageSize, select, changePage } = useProjects();
  const ready = state.kind === "ready" ? state : undefined;
  const page = ready?.page;
  const token = page?.next_page_token;
  // The route owns the createProject mutation; the drawer only reports what it collected.
  const create = useCreateProject(() => refresh());

  function selectProject(project: Project) {
    select(project);
    requestAnimationFrame(() => document.getElementById(project.id)?.scrollIntoView({ block: "nearest" }));
  }

  function openCreate() {
    if (ready?.pending) return;
    if (ready?.policy?.can_create_projects) create.openCreate();
  }

  return <ProjectsView
    page={page}
    items={page?.items.filter(project => matchesProject(project, navigation.filter)) ?? []}
    accountId={ready?.accountId}
    isAdmin={ready?.isAdmin}
    policy={ready?.policy}
    navigation={navigation}
    filterLimit={filterLimit}
    sortOptions={sortOptions}
    pageSizes={pageSizes}
    loading={state.kind === "loading"}
    pending={ready?.pending}
    failure={state.kind === "error" ? readFailure(state.error) : undefined}
    create={ready ? {
      open: create.open,
      pending: create.pending,
      failure: create.failure,
      createdProjects: ready.policy?.project_limit.created_projects ?? 0,
      maxProjects: ready.policy?.project_limit.max_projects,
      existingNames: page?.items.map(project => project.name) ?? [],
    } : undefined}
    onRefresh={refresh}
    onFilter={setFilter}
    onSort={setSort}
    onPageSize={setPageSize}
    onSelect={selectProject}
    onCreate={openCreate}
    onCreateCancel={create.cancel}
    onCreateSubmit={create.create}
    administrationHref="/admin/overview/"
    onPrevious={() => changePage(navigation.number - 1)}
    onNext={() => token && changePage(navigation.number + 1, token)}
    onFirstPage={() => changePage(1)}
  />;
}
