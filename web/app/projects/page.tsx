// Renders the read-only G3 project directory across phone, tablet and desktop widths.
"use client";

import { useState } from "react";
import type { Project } from "../../data/contract";
import { useProjects } from "./use-projects";
import { identity, ProjectName, ProjectSwitcher } from "./project-switcher";
import "./projects.css";

function ProjectRow({ project, accountId, active }: { project: Project; accountId: string; active: boolean }) {
  return (
    <li id={project.id} aria-current={active || undefined}>
      <div>
        <ProjectName project={project} accountId={accountId} />
        {project.description && <small>{project.description}</small>}
      </div>
      <div><span className="field">Your role</span><span className="role">{project.my_role ?? "—"}</span></div>
      <div><span className="field">Created by</span>{identity(project, accountId).label}</div>
      <div>
        <span className="field">Created</span>
        <time dateTime={project.created_at}>{new Date(project.created_at).toLocaleDateString(undefined, {
          day: "numeric", month: "short", year: "numeric",
        })}</time>
      </div>
    </li>
  );
}

export default function Projects() {
  const { state, number, refresh, previous, next } = useProjects();
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState("");
  const query = filter.trim().toLowerCase();
  const page = state.kind === "ready" ? state.page : undefined;
  const accountId = state.kind === "ready" ? state.accountId : "";
  const active = page?.items.find(p => p.id === selected);
  function select(id: string) {
    setFilter("");
    setSelected(id);
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "nearest" }));
  }
  const items = page?.items.filter(p => p.name.includes(query) || p.my_role?.includes(query)
    || p.created_by?.name.toLowerCase().includes(query));
  const token = page?.next_page_token;
  const message = state.kind === "error" && state.status === 401 ? "Sign in again to view projects."
    : state.kind === "error" && state.status === 403 ? "You don’t have access to these projects."
    : "Couldn’t load projects.";

  return (
    <div className="projects">
      <header><img src="/nephos.svg" width="108" height="24" alt="Nephos" />
        {page && page.items.length > 0 && <ProjectSwitcher projects={page.items} accountId={accountId}
          active={active} select={select} pageNumber={page.total_size > page.items.length ? number : undefined} />}
      </header>
      <main>
        <h1>Projects</h1>
        <p>Projects you belong to</p>
        <section aria-label="Your projects" aria-busy={state.kind === "loading"}>
          <div className="tools">
            <input type="search" aria-label="Filter this page by name, creator or role"
              placeholder="Filter this page by name, creator or role" value={filter}
              onChange={event => setFilter(event.target.value)} />
            <button onClick={refresh} disabled={state.kind === "loading"}>
              {state.kind === "error" ? "Retry" : "Refresh"}
            </button>
          </div>
          {state.kind === "loading" && <p role="status">Loading projects…</p>}
          {state.kind === "error" && <p role="alert">{message}</p>}
          {page && items && <>
            {items.length ? <>
              <div className="columns" aria-hidden="true">
                <span>Name</span><span>Your role</span><span>Created by</span><span>Created</span>
              </div>
              <ul aria-label="Projects">{items.map(p => <ProjectRow key={p.id} project={p} accountId={accountId} active={active?.id === p.id} />)}</ul>
            </> : <p role="status">{page.total_size ? "No matches on this page." : "No projects yet."}</p>}
            <footer>
              <span role="status">{page.total_size} total · Page {number}</span>
              <button disabled={number === 1} onClick={previous}>Previous</button>
              <button disabled={!token} onClick={() => token && next(token)}>Next</button>
            </footer>
          </>}
        </section>
      </main>
    </div>
  );
}
