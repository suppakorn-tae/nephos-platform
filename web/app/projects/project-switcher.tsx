// Project identity is independent of the current membership role.
import { DashboardPopover } from "../../components/ui/popover.tsx";
import { Input } from "../../components/ui/input.tsx";
import { Label } from "../../components/ui/label.tsx";
import { Check, ChevronDown, Search } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Project } from "../../data/contract";

const headings = { own: "Your projects", shared: "Shared with you", unknown: "Creator unavailable" };

export function identity(project: Project, accountId: string): { group: keyof typeof headings; label: string } {
  const creator = project.created_by;
  if (!creator) return { group: "unknown", label: headings.unknown };
  if (creator.id === accountId) return { group: "own", label: "You" };
  return { group: "shared", label: creator.name };
}

export function ProjectName({ project, accountId }: { project: Project; accountId: string }) {
  const { group } = identity(project, accountId);
  return <span className="project-name">
    <strong>{project.name}</strong>
    {group === "shared" && <StatusBadge variant="shared">Shared</StatusBadge>}
  </span>;
}

type Props = {
  projects: Project[];
  accountId: string;
  active?: Project;
  select: (project: Project) => void;
  pageNumber?: number;
};

export function ProjectSwitcher({ projects, accountId, active, select, pageNumber }: Props) {
  const current = active && identity(active, accountId);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState("");
  const [canCreate, setCanCreate] = useState(false);
  const matches = projects.filter(project => [project.name, project.created_by?.name, project.description]
    .some(value => value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  const createButton = () => document.querySelector<HTMLButtonElement>(".projects .panel-actions > button:last-child[data-variant=primary]");
  return <div className="switcher">
    <DashboardPopover open={open} onOpenChange={setOpen} trigger={
      <Button ref={trigger} type="button" aria-disabled={!projects.length} aria-label={active && current
        ? `Switch project, ${active.name}, ${headings[current.group]}, ${current.label}`
        : "Switch project"}>
        {active ? <>
          <span className="project-initial" aria-hidden="true">{active.name[0]}</span>
          <strong className="picked-name">{active.name}</strong>
          {current?.group === "shared" && <>
            <StatusBadge variant="shared">Shared</StatusBadge>
            <span className="picked-creator">· {current.label}</span>
          </>}
        </> : <span className="picked-name">Select a project</span>}
        <ChevronDown size={14} aria-hidden="true" />
      </Button>
    } id="project-picker" onVisibility={(opened, element) => {
      if (!opened) return;
      const create = createButton();
      setCanCreate(!!create && create.getAttribute("aria-disabled") !== "true");
      const picker = element;
      (picker.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? picker.querySelector("button"))?.focus();
    }}>
      <Label className="switcher-search">
        <Search size={14} aria-hidden="true" />
        <span className="switcher-visually-hidden">Find a project</span>
        <Input className="form-field-control" type="text" placeholder="Find a project" value={query} onChange={event => setQuery(event.target.value)} />
      </Label>
      <span className="switcher-visually-hidden" role="status" aria-live="polite">
        {`${matches.length} ${matches.length === 1 ? "project" : "projects"} found on this page`}
      </span>
      {pageNumber && <p>Projects on page {pageNumber}</p>}
      {!matches.length && <p>No projects match your search.</p>}
      {Object.entries(headings).map(([group, heading]) => {
        const entries = matches.filter(p => identity(p, accountId).group === group);
        if (!entries.length) return null;
        return <div key={group} role="group" aria-label={heading}>
          <h2>{heading}</h2>
          {entries.map(p => <Button key={p.id} type="button" aria-pressed={active?.id === p.id}
            aria-label={[p.name, group === "shared" && p.created_by?.name, p.my_role, p.description].filter(Boolean).join(" ")}
            onClick={() => {
              setOpen(false);
              select(p);
              trigger.current?.focus();
            }}>
            {active?.id === p.id && <Check size={13} aria-hidden="true" />}
            <span>{p.name}{group === "shared" && <> · {p.created_by?.name}</>}</span>
            <small>{p.description}{p.description && p.my_role && " · "}{p.my_role && <span>{p.my_role}</span>}</small>
          </Button>)}
        </div>;
      })}
      <footer className="switcher-footer">
        <a href="/projects/" onClick={() => {
          setOpen(false);
        }}>All projects</a>
        <Button aria-disabled={!canCreate} onClick={() => {
          setOpen(false);
          createButton()?.click();
        }}>Create project</Button>
      </footer>
    </DashboardPopover>
  </div>;
}
