// Renders G7 and connects the project chrome to browser-local service shortcuts.
"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "../../components/ui/button.tsx";
import "./services-menu.css";

const serviceGroups = ["Compute", "Storage", "Networking", "Observability", "Management", "Administration"] as const;

export type ServiceEntry = {
  id: string;
  label: string;
  description: string;
  group: typeof serviceGroups[number];
  href: string | null;
};

export const serviceCatalogue: readonly ServiceEntry[] = [
  { id: "orbs", label: "Orbs", description: "VMs, images and devices", group: "Compute", href: "/project/orbs/" },
  { id: "sparks", label: "Sparks", description: "Fast microVMs", group: "Compute", href: null },
  { id: "cubes", label: "Cubes", description: "Containers", group: "Compute", href: null },
  { id: "volumes", label: "Volumes", description: "Disks and snapshots", group: "Storage", href: "/project/volumes/" },
  { id: "backups", label: "Backups", description: "Off-node copies of disks", group: "Storage", href: "/project/backups/" },
  { id: "vpc", label: "VPC", description: "Networks, rules, IPs", group: "Networking", href: "/project/vpcs/" },
  { id: "dns", label: "DNS", description: "Names in your VPCs", group: "Networking", href: "/project/dns/" },
  { id: "peering", label: "Peering", description: "Connect VPCs across projects", group: "Networking", href: null },
  { id: "monitoring", label: "Monitoring", description: "Metrics explorer and alerts", group: "Observability", href: "/project/metrics/" },
  { id: "audit-log", label: "Audit log", description: "Who changed what, when", group: "Observability", href: "/project/activity/" },
  { id: "project", label: "Project", description: "Quotas and settings", group: "Management", href: "/project/quotas/" },
  { id: "identity", label: "Identity", description: "Members and SSH keys", group: "Management", href: "/project/members/" },
  { id: "cluster", label: "Cluster", description: "Nodes, pools, placement", group: "Administration", href: "/admin/overview/" },
  { id: "tailscale", label: "Tailscale", description: "Private access to workloads", group: "Administration", href: null },
  { id: "cloudflare", label: "Cloudflare", description: "Publish services through tunnels", group: "Administration", href: null },
];

export type ServicesMenuProps = {
  catalogue: readonly ServiceEntry[];
  recentIds: readonly string[];
  favoriteIds: readonly string[];
  onOpen: () => void;
  onActivate: (id: string) => void;
  onToggleFavorite: (id: string) => void;
};

export function filterServices(catalogue: readonly ServiceEntry[], query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return catalogue.filter(({ label, description, group }) => {
    const text = `${label} ${description} ${group}`.toLowerCase();
    return terms.every(term => text.includes(term));
  });
}

function glyph(path: string) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>;
}

const gridIcon = "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z";
const starIcon = "m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z";

function serviceIcon({ id }: ServiceEntry) {
  return <span className="services-menu-icon" data-service={id} aria-hidden="true" />;
}

function ServiceRow({ entry, favorite, activate, toggleFavorite }: {
  entry: ServiceEntry;
  favorite: boolean;
  activate: () => void;
  toggleFavorite: () => void;
}) {
  const details = <>
    {serviceIcon(entry)}
    <span className="services-menu-details">
      <strong>{entry.label}</strong>
      <span className="services-menu-description">
        {entry.description}{!entry.href && <span className="services-menu-unavailable">Unavailable</span>}
      </span>
    </span>
  </>;

  return <li className="services-menu-row">
    {entry.href ? <>
      <a href={entry.href} className="services-menu-entry" data-service-entry onClick={activate}
        onAuxClick={event => { if (event.button === 1) activate(); }}>{details}</a>
      <Button className="services-menu-star" aria-label={`Favorite ${entry.label}`} aria-pressed={favorite}
        title={favorite ? `Remove ${entry.label} from favorites` : `Add ${entry.label} to favorites`}
        onClick={toggleFavorite}>{glyph(starIcon)}</Button>
    </> : <Button className="services-menu-entry" data-service-entry aria-disabled="true">{details}</Button>}
  </li>;
}

export function ServicesMenu({ catalogue, recentIds, favoriteIds, onOpen, onActivate, onToggleFavorite }: ServicesMenuProps) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const matches = filterServices(catalogue, query);
  const linkedMatches = new Map(matches.filter(entry => entry.href).map(entry => [entry.id, entry]));
  const shortcuts = [
    { heading: "Recently visited", ids: recentIds, icon: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" },
    { heading: "Favorites", ids: favoriteIds, icon: starIcon },
  ].map(({ ids, ...group }) => ({
    ...group, entries: ids.flatMap(id => linkedMatches.get(id) ?? []),
  })).filter(group => group.entries.length);
  const groups = serviceGroups.map(heading => ({
    heading, entries: matches.filter(entry => entry.group === heading),
  })).filter(group => group.entries.length);

  function activate(id: string) {
    onActivate(id);
    panel.current?.hidePopover();
  }

  function onPanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      panel.current?.hidePopover();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    if (event.target === search.current && (event.key === "Home" || event.key === "End")) return;
    const entries = Array.from(panel.current?.querySelectorAll<HTMLElement>("[data-service-entry]") ?? []);
    if (!entries.length) return;
    event.preventDefault();
    const row = (event.target as HTMLElement).closest(".services-menu-row");
    const current = entries.indexOf(row?.querySelector("[data-service-entry]") ?? (event.target as HTMLElement));
    const next = event.key === "ArrowDown" ? (current + 1) % entries.length
      : event.key === "ArrowUp" ? (current <= 0 ? entries.length - 1 : current - 1)
      : event.key === "Home" ? 0 : entries.length - 1;
    entries[next].focus();
  }

  function jumpTo(section: string) {
    const sections = panel.current?.querySelectorAll<HTMLElement>("[data-services-section]");
    const target = Array.from(sections ?? []).find(element => element.dataset.servicesSection === section);
    (target?.querySelector<HTMLElement>("[data-service-entry]") ?? search.current)?.focus();
  }

  return <div className="services-menu">
    <Button ref={trigger} className="services-menu-trigger" title="Services" aria-expanded={open}
      aria-controls={panelId} popoverTarget={panelId} onKeyDown={event => {
        if (event.key !== "ArrowDown") return;
        event.preventDefault();
        if (!open) panel.current?.showPopover();
        else search.current?.focus();
      }}>
      {glyph(gridIcon)}<span className="services-menu-trigger-label">Services</span>
    </Button>
    <div id={panelId} ref={panel} className="services-menu-panel" role="group" aria-label="Services menu"
      popover="auto" onKeyDown={onPanelKeyDown} onToggle={event => {
        const opened = event.newState === "open";
        setOpen(opened);
        if (opened) {
          const rect = trigger.current?.getBoundingClientRect();
          if (rect) event.currentTarget.style.setProperty("--services-anchor", `${rect.left}px`);
          onOpen();
          search.current?.focus();
        } else {
          setQuery("");
          trigger.current?.focus();
        }
      }}>
      <label className="services-menu-search">
        {glyph("M15.5 15.5 21 21m-3-10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z")}
        <span className="visually-hidden">Search services and features</span>
        <input ref={search} type="search" placeholder="Search services and features" value={query}
          onChange={event => setQuery(event.target.value)} />
      </label>
      <nav className="services-menu-index" aria-label="Service sections">
        {shortcuts.map(({ heading, icon }) => <Button key={heading} onClick={() => jumpTo(heading)}>
          {glyph(icon)}{heading}
        </Button>)}
        <Button className="services-menu-index-all" onClick={() => jumpTo("All services")}>
          {glyph(gridIcon)}All services
        </Button>
        <div className="services-menu-index-groups">
          {groups.map(({ heading }) => <Button key={heading} onClick={() => jumpTo(heading)}>{heading}</Button>)}
        </div>
      </nav>
      <div className="services-menu-content">
        {shortcuts.map(({ heading, entries }) => <section key={heading} aria-label={heading} data-services-section={heading}>
          <h2>{heading}</h2>
          <ul className="services-menu-shortcuts">
            {entries.map(entry => <li key={entry.id}>
              <a href={entry.href ?? undefined} data-service-entry onClick={() => activate(entry.id)}
                onAuxClick={event => { if (event.button === 1) activate(entry.id); }}>
                {serviceIcon(entry)}{entry.label}
              </a>
            </li>)}
          </ul>
        </section>)}
        <section className="services-menu-all" aria-label="All services" data-services-section="All services">
          <h2>All services</h2>
          <p className={matches.length ? "visually-hidden" : "services-menu-empty"} role="status">
            {matches.length ? "" : "No services match"}
          </p>
          <div className="services-menu-groups">
            {groups.map(({ heading, entries }) => <section key={heading} aria-label={heading} data-services-section={heading}>
              <h3>{heading}</h3>
              <ul>
                {entries.map(entry => <ServiceRow key={entry.id} entry={entry} favorite={favoriteIds.includes(entry.id)}
                  activate={() => activate(entry.id)} toggleFavorite={() => onToggleFavorite(entry.id)} />)}
              </ul>
            </section>)}
          </div>
        </section>
      </div>
    </div>
  </div>;
}

const storageKeys = { recent: "nephos.services.recent", favorites: "nephos.services.favorites" };
const emptyShortcuts = { recent: [] as string[], favorites: [] as string[] };

function parseServiceIds(value: string | null) {
  try {
    const ids: unknown = JSON.parse(value ?? "null");
    return Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === "string"))] : [];
  } catch {
    return [];
  }
}

function readShortcuts(storage: Storage) {
  return {
    recent: parseServiceIds(storage.getItem(storageKeys.recent)).slice(0, 5),
    favorites: parseServiceIds(storage.getItem(storageKeys.favorites)),
  };
}

export function ProjectServicesMenu({ projectId, isAdmin }: { projectId: string | null; isAdmin: boolean }) {
  const [shortcuts, setShortcuts] = useState(emptyShortcuts);
  const storageFailed = useRef(false);
  const catalogue = serviceCatalogue.map(entry => {
    if (entry.id === "cluster" && !isAdmin) return { ...entry, href: null };
    if (projectId && entry.href?.startsWith("/project/")) {
      return { ...entry, href: `${entry.href}?${new URLSearchParams({ project: projectId })}` };
    }
    return entry;
  });

  function withShortcuts(update?: (storage: Storage, current: typeof emptyShortcuts) => typeof emptyShortcuts) {
    if (storageFailed.current) return;
    try {
      const storage = window.localStorage;
      const current = readShortcuts(storage);
      setShortcuts(update ? update(storage, current) : current);
    } catch {
      storageFailed.current = true;
      setShortcuts(emptyShortcuts);
    }
  }

  function updateShortcuts(kind: keyof typeof storageKeys, update: (ids: string[]) => string[]) {
    withShortcuts((storage, current) => {
      const ids = update(current[kind]);
      storage.setItem(storageKeys[kind], JSON.stringify(ids));
      return { ...current, [kind]: ids };
    });
  }

  return <ServicesMenu catalogue={catalogue} recentIds={shortcuts.recent} favoriteIds={shortcuts.favorites}
    onOpen={() => withShortcuts()}
    onActivate={id => updateShortcuts("recent", ids => [id, ...ids.filter(value => value !== id)].slice(0, 5))}
    onToggleFavorite={id => updateShortcuts("favorites", ids => ids.includes(id)
      ? ids.filter(value => value !== id) : [...ids, id])} />;
}
