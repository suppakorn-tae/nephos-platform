// Mounts A14 with the admin projects owner; the view renders inside the route shell.
"use client";

import { ProjectsAdminView } from "./projects-view";
import { useAdminProjects } from "./use-admin-projects";

export default function AdminProjects() {
  const projects = useAdminProjects();
  return <ProjectsAdminView
    page={projects.page}
    navigation={projects.navigation}
    settings={projects.settings}
    quotaDefaults={projects.quotaDefaults}
    isAdmin={projects.isAdmin}
    loading={projects.loading}
    failure={projects.failure}
    pending={projects.pending}
    mutationFailure={projects.mutationFailure}
    reviewNotice={projects.reviewNotice}
    onSave={projects.save}
    onFilter={projects.setFilter}
    onSortChange={projects.setSort}
    onPageSize={projects.setPageSize}
    onRefresh={projects.refresh}
    onPreviousPage={projects.previousPage}
    onNextPage={projects.nextPage}
    onDismissReview={projects.dismissReview}
  />;
}
