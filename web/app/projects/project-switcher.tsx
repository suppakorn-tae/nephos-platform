// Project identity is independent of the current membership role.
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
    {group === "shared" && <span className="shared">Shared</span>}
  </span>;
}

type Props = {
  projects: Project[];
  accountId: string;
  active?: Project;
  select: (id: string) => void;
  pageNumber?: number;
};

export function ProjectSwitcher({ projects, accountId, active, select, pageNumber }: Props) {
  const current = active && identity(active, accountId);
  return <div className="switcher">
    <button type="button" popoverTarget="project-picker" aria-label={active && current
      ? `Switch project, ${active.name}, ${headings[current.group]}, ${current.label}`
      : "Switch project"}>
      {active ? <>
        <ProjectName project={active} accountId={accountId} />
        <span>· {current?.label}</span>
      </> : "Select a project"}
      <span aria-hidden="true">▾</span>
    </button>
    <div id="project-picker" popover="auto">
      {pageNumber && <p>Projects on page {pageNumber}</p>}
      {Object.entries(headings).map(([group, heading]) => {
        const entries = projects.filter(p => identity(p, accountId).group === group);
        if (!entries.length) return null;
        return <div key={group} role="group" aria-label={heading}>
          <h2>{heading}</h2>
          {entries.map(p => <button key={p.id} type="button" aria-pressed={active?.id === p.id}
            popoverTarget="project-picker" popoverTargetAction="hide" onClick={() => select(p.id)}>
            <span><strong>{p.name}</strong>{group === "shared" && <> · {p.created_by?.name}</>}</span>
            {p.my_role && <span className="role">{p.my_role}</span>}
          </button>)}
        </div>;
      })}
    </div>
  </div>;
}
