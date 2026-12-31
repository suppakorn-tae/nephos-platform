// Renders the G7 catalogue and G8 local search in the project Services popover.
"use client";

import { DashboardPopover } from "../../components/ui/popover.tsx";
import { Input } from "../../components/ui/input.tsx";
import { Label } from "../../components/ui/label.tsx";
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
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

type AccountAction = "theme" | "sign-out";

type FeatureEntry = Omit<ServiceEntry, "group" | "href"> & { group: string; icon: string } & (
  { href: string } | { href: null; accountAction: AccountAction }
);

type SearchResult = (ServiceEntry & { kind: "Services" }) | (FeatureEntry & { kind: "Features" });

const resultLimit = 8;
const historyLimit = 5;

export type ServicesMenuProps = {
  catalogue: readonly ServiceEntry[];
  features?: readonly FeatureEntry[];
  recentIds: readonly string[];
  favoriteIds: readonly string[];
  recentSearches?: readonly string[];
  onOpen: () => void;
  onActivate: (id: string, event?: MouseEvent<HTMLAnchorElement>) => void;
  onToggleFavorite: (id: string) => void;
  onRememberSearch?: (query: string) => void;
  onAccountAction?: (action: AccountAction) => void;
};

function cleanQuery(query: string) {
  return query.trim().replace(/\s+/g, " ");
}

export function searchServices(catalogue: readonly ServiceEntry[], features: readonly FeatureEntry[], query: string) {
  const phrase = cleanQuery(query).toLowerCase();
  if (!phrase) return [];
  const terms = phrase.split(" ");
  const entries: SearchResult[] = [
    ...catalogue.map(entry => ({ ...entry, kind: "Services" as const })),
    ...features.map(entry => ({ ...entry, kind: "Features" as const })),
  ];
  const ranked = entries.flatMap(entry => {
    const { label, description, group } = entry;
    const text = `${label} ${description} ${group}`.toLowerCase();
    if (!terms.every(term => text.includes(term))) return [];
    const name = label.toLowerCase();
    const rank = name.startsWith(phrase) ? 0 : terms.every(term => name.includes(term)) ? 1 : 2;
    return [{ entry, rank }];
  }).sort((a, b) => a.rank - b.rank);

  // Service and feature labels can point at the same page. Keep the best match.
  const seen = new Set<string>();
  return ranked.flatMap(({ entry }) => {
    const destination = entry.href ?? `${entry.kind}:${entry.id}`;
    if (seen.has(destination)) return [];
    seen.add(destination);
    return [entry];
  });
}

function highlight(text: string, pattern?: RegExp) {
  if (!pattern) return text;
  return text.split(pattern).map((part, index) =>
    index % 2 ? <mark key={index}>{part}</mark> : part);
}

function glyph(path: string) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>;
}

const gridIcon = "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z";
const starIcon = "m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z";

function serviceIcon(id: string) {
  return <span className="services-menu-icon" data-service={id} aria-hidden="true" />;
}

function ServiceRow({ entry, favorite, activate, toggleFavorite, terms = [] }: {
  entry: ServiceEntry | FeatureEntry;
  favorite?: boolean;
  activate: (event?: MouseEvent<HTMLAnchorElement>) => void;
  toggleFavorite?: () => void;
  terms?: readonly string[];
}) {
  const pattern = terms.length ? new RegExp(`(${terms.map(term => RegExp.escape(term)).join("|")})`, "iu") : undefined;
  const labelAndDescription = `${entry.label} ${entry.description}`.toLowerCase();
  const folderMatch = terms.some(term => !labelAndDescription.includes(term) && entry.group.toLowerCase().includes(term));
  const context = folderMatch ? `${entry.description} · ${entry.group}` : entry.description;
  const unavailable = !entry.href && !("accountAction" in entry);
  const details = <>
    {serviceIcon("icon" in entry ? entry.icon : entry.id)}
    <span className="services-menu-details">
      <strong>{highlight(entry.label, pattern)}</strong>
      <span className="services-menu-description">
        <span className="services-menu-context">{highlight(context, pattern)}</span>
        {unavailable && <span className="services-menu-unavailable">Unavailable</span>}
      </span>
    </span>
  </>;

  return <li className="services-menu-row">
    {entry.href ? <a href={entry.href} className="services-menu-entry" data-service-entry onClick={activate}
      onAuxClick={event => { if (event.button === 1) activate(event); }}>{details}</a>
      : <Button className="services-menu-entry" data-service-entry aria-disabled={unavailable} onClick={() => activate()}>{details}</Button>}
    {entry.href && toggleFavorite &&
      <Button className="services-menu-star" aria-label={`Favorite ${entry.label}`} aria-pressed={favorite}
        title={favorite ? `Remove ${entry.label} from favorites` : `Add ${entry.label} to favorites`}
        onClick={toggleFavorite}>{glyph(starIcon)}</Button>}
  </li>;
}

export function ServicesMenu({
  catalogue, features = [], recentIds, favoriteIds, recentSearches = [],
  onOpen, onActivate, onToggleFavorite, onRememberSearch, onAccountAction,
}: ServicesMenuProps) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const pendingSection = useRef<string>(null);
  const pendingAccountAction = useRef<AccountAction>(null);
  const phrase = cleanQuery(query);
  const terms = phrase ? phrase.toLowerCase().split(" ").sort((a, b) => b.length - a.length) : [];
  const results = searchServices(catalogue, features, phrase);
  const shownResults = results.slice(0, resultLimit);
  const linkedServices = new Map(catalogue.filter(entry => entry.href).map(entry => [entry.id, entry]));
  const shortcuts = [
    { heading: "Recently visited", ids: recentIds, icon: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" },
    { heading: "Favorites", ids: favoriteIds, icon: starIcon },
  ].map(({ ids, ...group }) => ({
    ...group, entries: ids.flatMap(id => linkedServices.get(id) ?? []),
  })).filter(group => group.entries.length);
  const groups = serviceGroups.map(heading => ({
    heading, entries: catalogue.filter(entry => entry.group === heading),
  })).filter(group => group.entries.length);

  function rememberSearch() {
    if (results.length) onRememberSearch?.(phrase);
  }

  function clearSearch() {
    rememberSearch();
    setQuery("");
    search.current?.focus();
  }

  function activate(entry: ServiceEntry | SearchResult, event?: MouseEvent<HTMLAnchorElement>) {
    if (!("kind" in entry) || entry.kind === "Services") onActivate(entry.id, event);
    if ("accountAction" in entry) pendingAccountAction.current = entry.accountAction;
    setOpen(false);
  }

  function onPanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || (event.defaultPrevented && event.key !== "Escape")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (query) clearSearch();
      else setOpen(false);
      return;
    }
    if (event.key === "Enter" && event.target === search.current) {
      rememberSearch();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    if (event.target === search.current && (event.key === "Home" || event.key === "End")) return;
    const selector = phrase ? '[data-service-entry]:not([aria-disabled="true"])' : "[data-service-entry]";
    const entries = Array.from(panel.current?.querySelectorAll<HTMLElement>(selector) ?? []);
    if (!entries.length) return;
    event.preventDefault();
    const row = (event.target as HTMLElement).closest(".services-menu-row");
    const current = entries.indexOf(row?.querySelector("[data-service-entry]") ?? (event.target as HTMLElement));
    const next = event.key === "ArrowDown" ? (current + 1) % entries.length
      : event.key === "ArrowUp" ? (current <= 0 ? entries.length - 1 : current - 1)
      : event.key === "Home" ? 0 : entries.length - 1;
    entries[next].focus();
  }

  function focusSection(section: string) {
    const sections = panel.current?.querySelectorAll<HTMLElement>("[data-services-section]");
    const target = Array.from(sections ?? []).find(element => element.dataset.servicesSection === section);
    (target?.querySelector<HTMLElement>("[data-service-entry]") ?? search.current)?.focus();
  }

  useLayoutEffect(() => {
    if (!phrase && pendingSection.current) {
      focusSection(pendingSection.current);
      pendingSection.current = null;
    }
  }, [phrase]);

  function jumpTo(section: string) {
    if (!phrase) focusSection(section);
    else {
      pendingSection.current = section;
      clearSearch();
    }
  }

  return <div className="services-menu">
    <DashboardPopover preserveEscape={!!query} open={open} onOpenChange={setOpen} trigger={
      <Button ref={trigger} className="services-menu-trigger" title="Services" aria-expanded={open}
        aria-controls={panelId} onKeyDown={event => {
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          if (!open) setOpen(true);
          else search.current?.focus();
        }}>
        {glyph(gridIcon)}<span className="services-menu-trigger-label">Services</span>
      </Button>
    } id={panelId} ref={panel} className="services-menu-panel" role="group" aria-label="Services menu"
      onKeyDown={onPanelKeyDown} onVisibility={(opened, element) => {
        if (opened) {
          const rect = trigger.current?.getBoundingClientRect();
          if (rect) element.style.setProperty("--services-anchor", `${rect.left}px`);
          onOpen();
          search.current?.focus();
        } else {
          rememberSearch();
          setQuery("");
          trigger.current?.focus();
          const action = pendingAccountAction.current;
          pendingAccountAction.current = null;
          if (action) onAccountAction?.(action);
        }
      }}>
      <Label className="services-menu-search">
        {glyph("M15.5 15.5 21 21m-3-10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z")}
        <span className="visually-hidden">Search services and features</span>
        <Input ref={search} type="search" placeholder="Search services and features" value={query} autoComplete="off"
          onChange={event => { if (event.target.value) setQuery(event.target.value); else clearSearch(); }} />
      </Label>
      <nav className="services-menu-index" aria-label="Service sections">
        {shortcuts.map(({ heading, icon }) => <Button key={heading} onClick={() => jumpTo(heading)}>
          {glyph(icon)}{heading}
        </Button>)}
        <Button className={phrase ? undefined : "services-menu-index-all"} onClick={() => jumpTo("All services")}>
          {glyph(gridIcon)}All services
        </Button>
        <div className="services-menu-index-groups">
          {groups.map(({ heading }) => <Button key={heading} onClick={() => jumpTo(heading)}>{heading}</Button>)}
        </div>
      </nav>
      <div className="services-menu-content">
        <p className={phrase ? "services-menu-count" : "visually-hidden"} role="status">
          {phrase && `${results.length} ${results.length === 1 ? "result" : "results"} for ${phrase}`}
        </p>
        {phrase ? <>
          {results.length ? <>
            {(["Services", "Features"] as const).map(heading => {
              const entries = shownResults.filter(entry => entry.kind === heading);
              return entries.length > 0 && <section key={heading} aria-label={heading} className="services-menu-results">
                <h2>{heading}</h2>
                <ul>{entries.map(entry => <ServiceRow key={entry.id} entry={entry} terms={terms}
                  favorite={favoriteIds.includes(entry.id)} activate={event => activate(entry, event)}
                  toggleFavorite={entry.kind === "Services" ? () => onToggleFavorite(entry.id) : undefined} />)}</ul>
              </section>;
            })}
            {results.length > resultLimit && <p className="services-menu-more">+{results.length - resultLimit} more</p>}
          </> : <div className="services-menu-empty">
            <p>No services or features match</p>
            <Button data-service-entry onClick={clearSearch}>Search all services</Button>
          </div>}
        </> : <>
          {recentSearches.length > 0 && <section aria-label="Recent searches">
            <h2>Recent searches</h2>
            <ul className="services-menu-shortcuts services-menu-recent-searches">
              {recentSearches.map(value => <li key={value}>
                <Button data-service-entry onClick={() => { setQuery(value); search.current?.focus(); }}>{value}</Button>
              </li>)}
            </ul>
          </section>}
          {shortcuts.map(({ heading, entries }) => <section key={heading} aria-label={heading} data-services-section={heading}>
            <h2>{heading}</h2>
            <ul className="services-menu-shortcuts">
              {entries.map(entry => <li key={entry.id}>
                <a href={entry.href ?? undefined} data-service-entry onClick={event => activate(entry, event)}
                  onAuxClick={event => { if (event.button === 1) activate(entry, event); }}>
                  {serviceIcon(entry.id)}{entry.label}
                </a>
              </li>)}
            </ul>
          </section>)}
          <section className="services-menu-all" aria-label="All services" data-services-section="All services">
            <h2>All services</h2>
            <div className="services-menu-groups">
              {groups.map(({ heading, entries }) => <section key={heading} aria-label={heading} data-services-section={heading}>
                <h3>{heading}</h3>
                <ul>
                  {entries.map(entry => <ServiceRow key={entry.id} entry={entry} favorite={favoriteIds.includes(entry.id)}
                    activate={event => activate(entry, event)} toggleFavorite={() => onToggleFavorite(entry.id)} />)}
                </ul>
              </section>)}
            </div>
          </section>
        </>}
      </div>
    </DashboardPopover>
  </div>;
}

const projectFeatures = [
  { id: "snapshots", label: "Snapshots", description: "Volumes › Snapshots", group: "Storage", icon: "volumes", href: "/project/snapshots/" },
  { id: "quotas", label: "Quotas", description: "Project › Resource usage and limits", group: "Management", icon: "project", href: "/project/quotas/" },
  { id: "members", label: "Members", description: "Identity › Project members and roles", group: "Management", icon: "identity", href: "/project/members/" },
] satisfies readonly FeatureEntry[];

const adminFeatures = [
  { id: "placement", label: "Placement", description: "Cluster › Workload placement policy", group: "Administration", icon: "cluster", href: "/admin/placement/" },
  { id: "reset-password", label: "Reset password", description: "Cluster › Users · Choose a user to reset their password", group: "Administration", icon: "identity", href: "/admin/users/" },
] satisfies readonly FeatureEntry[];

const accountFeatures = [
  { id: "theme", label: "Theme", description: "Account › Choose light, dark or auto", group: "Account", icon: "identity", href: null, accountAction: "theme" },
  { id: "sign-out", label: "Sign out", description: "Account › Open the sign-out control", group: "Account", icon: "identity", href: null, accountAction: "sign-out" },
] satisfies readonly FeatureEntry[];

function accountInvoker() {
  return document.querySelector<HTMLButtonElement>('button[aria-controls="account-menu-panel"]');
}

function openAccountAction(action: AccountAction) {
  const invoker = accountInvoker();
  const accountPanel = document.getElementById("account-menu-panel");
  if (!accountPanel || !invoker) return;
  // The existing Account popover owns both controls and their side effects.
  invoker.click();
  requestAnimationFrame(() => {
    const selector = action === "theme" ? '[role="group"][aria-label="Theme"] [aria-pressed="true"]'
      : ".account-menu-signout";
    document.getElementById("account-menu-panel")?.querySelector<HTMLElement>(selector)?.focus();
  });
}

const storageKeys = {
  recent: "nephos.services.recent", favorites: "nephos.services.favorites", searches: "nephos.services.searches",
};
const emptyShortcuts = { recent: [] as string[], favorites: [] as string[], searches: [] as string[] };

function parseStoredStrings(value: string | null) {
  try {
    const values: unknown = JSON.parse(value ?? "null");
    return Array.isArray(values) ? [...new Set(values.filter((item): item is string => typeof item === "string"))] : [];
  } catch {
    return [];
  }
}

function readShortcuts(storage: Storage) {
  return {
    recent: parseStoredStrings(storage.getItem(storageKeys.recent)).slice(0, 5),
    favorites: parseStoredStrings(storage.getItem(storageKeys.favorites)),
    searches: parseStoredStrings(storage.getItem(storageKeys.searches)).reduce<string[]>((searches, value) => {
      const query = cleanQuery(value);
      if (query && searches.length < historyLimit && !searches.some(saved => saved.toLowerCase() === query.toLowerCase())) {
        searches.push(query);
      }
      return searches;
    }, []),
  };
}

export function ProjectServicesMenu({ projectId, isAdmin }: { projectId: string | null; isAdmin: boolean }) {
  const [shortcuts, setShortcuts] = useState(emptyShortcuts);
  const [hasAccountMenu, setHasAccountMenu] = useState(false);
  const storageFailed = useRef(false);
  function scopedHref(href: string | null) {
    return projectId && href?.startsWith("/project/") ? `${href}?${new URLSearchParams({ project: projectId })}` : href;
  }
  const catalogue = serviceCatalogue.map(entry => {
    if (entry.id === "cluster" && !isAdmin) return { ...entry, href: null };
    return { ...entry, href: scopedHref(entry.href) };
  });
  const features: FeatureEntry[] = [
    ...projectFeatures.map(entry => ({ ...entry, href: scopedHref(entry.href) ?? entry.href })),
    ...(isAdmin ? adminFeatures : []),
    ...(hasAccountMenu ? accountFeatures : []),
  ];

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

  function updateShortcuts(kind: keyof typeof storageKeys, update: (values: string[]) => string[]) {
    withShortcuts((storage, current) => {
      const values = update(current[kind]);
      storage.setItem(storageKeys[kind], JSON.stringify(values));
      return { ...current, [kind]: values };
    });
  }

  return <ServicesMenu catalogue={catalogue} features={features} recentIds={shortcuts.recent}
    favoriteIds={shortcuts.favorites} recentSearches={shortcuts.searches}
    onOpen={() => { setHasAccountMenu(!!accountInvoker()); withShortcuts(); }}
    onActivate={id => updateShortcuts("recent", ids => [id, ...ids.filter(value => value !== id)].slice(0, 5))}
    onToggleFavorite={id => updateShortcuts("favorites", ids => ids.includes(id)
      ? ids.filter(value => value !== id) : [...ids, id])}
    onRememberSearch={query => updateShortcuts("searches", searches =>
      [query, ...searches.filter(saved => saved.toLowerCase() !== query.toLowerCase())].slice(0, historyLimit))}
    onAccountAction={openAccountAction} />;
}
