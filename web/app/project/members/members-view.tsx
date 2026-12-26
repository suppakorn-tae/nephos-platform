// Renders O10: the read-only project member directory with text filter, role filter, name
// sort, cursor paging and the role legend. Typed props and callbacks only; O11, O12 and O27
// own the member mutations, so this screen never emits one.
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { RouteShell } from "../../../components/route-shell.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { StatusBadge } from "../../../components/ui/status-badge.tsx";
import type { MemberList, Role } from "../../../data/contract.ts";
import "./members.css";

export type MembersRoleFilter = "all" | Role;
export type MembersSort = "name-asc" | "name-desc";
export type MembersNavigation = {
  filter: string;
  role: MembersRoleFilter;
  number: number;
  pageSize: number;
  sort: MembersSort;
};
export type MembersReadFailure = { title: string; instruction: string; requestId?: string };
/** The route resolves the project scope from the query; a missing scope stays an empty state. */
export type MembersSelection = { kind: "selected"; projectId: string } | { kind: "missing" };

export type MembersViewProps = {
  selection: MembersSelection;
  /** Project name for the copy; undefined while the identity read runs or failed. */
  projectName?: string;
  /** The owner's current listMembers page; undefined while the first read runs or failed. */
  page?: MemberList;
  navigation: MembersNavigation;
  loading: boolean;
  failure?: MembersReadFailure | null;
  onFilter: (value: string) => void;
  onRoleChange: (role: MembersRoleFilter) => void;
  onSortChange: (sort: MembersSort) => void;
  onPageSize: (size: number) => void;
  onRefresh: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
};

const roleFilters: readonly { value: MembersRoleFilter; label: string }[] = [
  { value: "all", label: "All roles" },
  { value: "owner", label: "Owner" },
  { value: "member", label: "Member" },
  { value: "viewer", label: "Viewer" },
];
const kindLabels: Record<MemberList["items"][number]["account"]["kind"], string> = {
  local: "Local", sso: "SSO", iam: "IAM",
};
const kindVariants: Record<MemberList["items"][number]["account"]["kind"], "neutral" | "info" | "shared"> = {
  local: "neutral", sso: "info", iam: "shared",
};
const roleLabels: Record<Role, string> = { owner: "Owner", member: "Member", viewer: "Viewer" };
const pageSizes: readonly number[] = [10, 25, 50, 100];
// The design's "Now" label covers a member active within the last few minutes; the frozen
// test clock makes that boundary deterministic.
const nowMinutes = 5;

function sameLocalDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// Mirrors the design copy: "2 Oct 2026" for the Added column.
function addedLabel(value: string) {
  const date = new Date(value);
  const day = new Intl.DateTimeFormat(undefined, { day: "numeric" }).format(date);
  const month = new Intl.DateTimeFormat(undefined, { month: "short" }).format(date);
  return day + " " + month + " " + date.getFullYear();
}

// Mirrors the design copy: "Now", "Today", "Yesterday", "3 days ago", then the plain date.
// "Never" replaces a missing reading.
function lastActiveLabel(value: string | null | undefined, now: Date) {
  if (!value) return "Never";
  const date = new Date(value);
  const minutes = (now.getTime() - date.getTime()) / 60_000;
  if (minutes >= 0 && minutes < nowMinutes) return "Now";
  if (sameLocalDay(date, now)) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameLocalDay(date, yesterday)) return "Yesterday";
  const startOf = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  return days > 0 && days <= 6 ? days + " days ago" : addedLabel(value);
}

// The spec's role cards explain what each role may do inside the project.
function legendEntries(name: string) {
  return [
    { role: "Owner", text: "Everything a member can do, plus people, roles, quotas and deleting " + name + "." },
    { role: "Member", text: "Creates, uses and deletes Orbs, disks and networks in " + name + "." },
    { role: "Viewer", text: "Sees everything in " + name + " and changes nothing." },
  ];
}

export function MembersView({
  selection, projectName, page, navigation, loading, failure = null,
  onFilter, onRoleChange, onSortChange, onPageSize, onRefresh, onPreviousPage, onNextPage,
}: MembersViewProps) {
  const now = new Date();
  const name = projectName ?? "this project";
  const items = page?.items ?? [];
  const first = (navigation.number - 1) * navigation.pageSize + 1;
  const last = page ? Math.min(navigation.number * navigation.pageSize, page.total_size) : first - 1;
  const filtered = navigation.filter !== "" || navigation.role !== "all";

  return <RouteShell className="members-main">
    <header className="members-header">
      <nav aria-label="Breadcrumb" className="members-crumbs">
        <a href="/projects/">{projectName ?? "Project"}</a>
        <span aria-hidden="true">›</span>
        <span>Identity</span>
        <span aria-hidden="true">›</span>
        <span>Members</span>
      </nav>
      <h1>Members</h1>
    </header>
    <p>People in {name} and their roles. Only owners add people or change roles.</p>
    {failure && <ErrorState {...failure} action={<Button onClick={onRefresh}>Retry</Button>} />}
    {selection.kind === "missing" ? (
      <EmptyState message="Select a project to open its members."
        action={<a className="members-link" href="/projects/">Projects</a>} />
    ) : <>
      <section aria-label="Members">
        <div className="panel-heading">
          <h2>Members{page && <span> ({page.total_size})</span>}</h2>
          {/* O11 owns the add-member flow and addMember; MVP 1 keeps the entry visible but unavailable. */}
          <Button variant="primary" aria-disabled="true"><span aria-hidden="true">+ </span>Add member</Button>
        </div>
        <div className="tools">
          <div className="filter">
            <FormField id="members-filter" label="Filter members">
              {control => <input {...control} type="search" placeholder="Filter members"
                maxLength={128} value={navigation.filter}
                onChange={event => onFilter(event.target.value)} />}
            </FormField>
          </div>
          <div className="role">
            <FormField id="members-role" label="Role">
              {control => <select {...control} value={navigation.role} disabled={!page || loading}
                onChange={event => onRoleChange(event.target.value as MembersRoleFilter)}>
                {roleFilters.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>}
            </FormField>
          </div>
        </div>
        <div className="visually-hidden" role="status">
          {loading ? "Loading members…" : failure ? "The member list failed to load."
            : items.length + " of " + (page?.total_size ?? 0) + " members shown."}
        </div>
        {!failure && loading && <Skeleton label="Loading members…" />}
        {!failure && !loading && page && (items.length ? <>
          <div className="columns">
            <span>
              <Button className="members-sort"
                onClick={() => onSortChange(navigation.sort === "name-asc" ? "name-desc" : "name-asc")}
                aria-label={navigation.sort === "name-asc" ? "Sort by name, ascending" : "Sort by name, descending"}>
                Name<span aria-hidden="true">{navigation.sort === "name-asc" ? "↑" : "↓"}</span>
              </Button>
            </span>
            <span>Account</span><span>Role</span><span>Added</span><span>Last active</span>
          </div>
          <ul role="list" aria-label="Members">
            {items.map(member => <li key={member.account.id}>
              {/* G15 keeps narrow rows readable: each cell carries its column label. */}
              <div><span className="members-label" aria-hidden="true">Name</span>
                <span className="members-name">{member.account.display_name}
                  <small>{member.account.username}</small></span></div>
              <div><span className="members-label" aria-hidden="true">Account</span>
                <StatusBadge variant={kindVariants[member.account.kind]}>{kindLabels[member.account.kind]}</StatusBadge></div>
              <div><span className="members-label" aria-hidden="true">Role</span>{roleLabels[member.role]}</div>
              <div><span className="members-label" aria-hidden="true">Added</span>
                <time dateTime={member.added_at}>{addedLabel(member.added_at)}</time></div>
              <div><span className="members-label" aria-hidden="true">Last active</span>
                <time dateTime={member.last_active_at ?? undefined}>{lastActiveLabel(member.last_active_at, now)}</time></div>
            </li>)}
          </ul>
        </> : <EmptyState
          message={filtered ? "No members match this filter." : "No members yet."}
          action={filtered ? <Button onClick={() => { onFilter(""); onRoleChange("all"); }}>Clear filters</Button> : undefined} />)}
        <footer>
          <FormField id="members-page-size" label="Rows per page">
            {control => <select {...control} value={navigation.pageSize} disabled={!page || loading}
              onChange={event => onPageSize(Number(event.target.value))}>
              {pageSizes.map(size => <option key={size}>{size}</option>)}
            </select>}
          </FormField>
          <span role="status">
            {page ? first + "–" + last + " of " + page.total_size + " · Page " + navigation.number : ""}
          </span>
          <Button aria-disabled={!page || loading || navigation.number === 1} onClick={onPreviousPage}>Previous</Button>
          <Button aria-disabled={loading || !page?.next_page_token} onClick={onNextPage}>Next</Button>
        </footer>
      </section>
      <section className="members-legend" aria-label="Roles">
        {legendEntries(name).map(entry => <div className="members-legend-card" key={entry.role}>
          <h2>{entry.role}</h2>
          <p>{entry.text}</p>
        </div>)}
        <p className="members-legend-note">SSO users get their role here too. Nephos never reads roles from SSO groups.</p>
      </section>
    </>}
  </RouteShell>;
}
