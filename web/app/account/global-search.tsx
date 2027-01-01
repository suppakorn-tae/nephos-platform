// Renders the G10 shell search and reports search and navigation intents to its owner.
"use client";

import { FileSearch, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../components/feedback/read-state";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Listbox } from "../../components/ui/listbox";
import { DashboardPopover } from "../../components/ui/popover";
import type { Problem, Ref } from "../../data/contract";
import "./services-menu.css";
import "./global-search.css";

type SearchResult = {
  /** Stable owner-defined key, including for commands and hits without a resource ID. */
  key: string;
  type: string;
  name: string;
  project?: Ref | null;
  subtitle?: string | null;
  canOpen: boolean;
};

type SearchRead =
  | { kind: "idle" | "loading" }
  | { kind: "ready"; results: readonly SearchResult[] }
  | { kind: "error" | "denied"; requestId?: Problem["request_id"] };

export type GlobalSearchProps = {
  project?: Ref | null;
  query: string;
  /** The current query and scope only. The owner discards obsolete reads. */
  read: SearchRead;
  onQueryChange: (query: string) => void;
  onOpenResult: (key: string) => void;
  onSearchAll?: (query: string) => void;
  onRetry?: () => void;
};

const searchLabel = "Search resources, services and docs";
const serviceIcons = new Map([
  ["orb", "orbs"], ["volume", "volumes"], ["backup", "backups"],
  ["vpc", "vpc"], ["project", "project"], ["chart", "monitoring"],
]);

function resultGroups(project: GlobalSearchProps["project"], results: readonly SearchResult[]) {
  const local = { id: "resources", label: project ? `Resources in ${project.name}` : "Resources", results: [] as SearchResult[] };
  const charts = { id: "charts", label: "Charts", results: [] as SearchResult[] };
  const other = { id: "other", label: "In other projects", results: [] as SearchResult[] };
  const commands = { id: "commands", label: "Services and docs", results: [] as SearchResult[] };
  for (const result of results) {
    if (!result.canOpen) continue;
    if (project && result.project && result.project.id !== project.id) other.results.push(result);
    else if (result.type === "chart") charts.results.push(result);
    else if (result.type === "service" || result.type === "doc") commands.results.push(result);
    else local.results.push(result);
  }
  return [local, charts, other, commands].filter(group => group.results.length);
}

export function GlobalSearch({
  project, query, read, onQueryChange, onOpenResult, onSearchAll, onRetry,
}: GlobalSearchProps) {
  const id = useId();
  const listId = `${id}-results`;
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [activeKey, setActiveKey] = useState<string>();
  const hasQuery = !!query.trim();
  const groups = hasQuery && read.kind === "ready" ? resultGroups(project, read.results) : [];
  const results = groups.flatMap(group => group.results);
  const activeIndex = Math.max(0, results.findIndex(result => result.key === activeKey));
  const active = results[activeIndex];
  const optionId = (key: string) => `${listId}-${encodeURIComponent(key)}`;
  const searchAll = hasQuery && read.kind === "ready" ? onSearchAll : undefined;

  useEffect(() => {
    if (open) return;
    function shortcut(event: globalThis.KeyboardEvent) {
      if (event.key !== "/" || event.defaultPrevented || event.isComposing || event.repeat ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest(
        'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]',
      )) return;
      if (document.querySelector('dialog[open], [role="dialog"][data-state="open"], :popover-open')) return;
      event.preventDefault();
      setOpen(true);
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [open]);

  function openResult(result: SearchResult) {
    setOpen(false);
    onOpenResult(result.key);
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (!active || event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      openResult(active);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const offset = event.key === "ArrowDown" ? 1 : -1;
      const next = results[(activeIndex + offset + results.length) % results.length];
      setActiveKey(next.key);
      document.getElementById(optionId(next.key))?.scrollIntoView({ block: "nearest" });
    }
  }

  return <div className="global-search">
    <DashboardPopover id={`${id}-panel`} open={open} onOpenChange={setOpen}
      className="global-search-panel" role="group" aria-label="Search" trigger={
        <Button ref={trigger} className="global-search-trigger" aria-label={searchLabel} aria-keyshortcuts="/">
          <Search size={16} aria-hidden="true" />
          <span className="global-search-trigger-label">{searchLabel}</span>
          <kbd aria-hidden="true">/</kbd>
        </Button>
      } onVisibility={opened => {
        if (opened) input.current?.focus();
        else {
          setActiveKey(undefined);
          trigger.current?.focus({ preventScroll: true });
        }
      }}>
      <div className="global-search-field">
        <Search size={16} aria-hidden="true" />
        <Input ref={input} className="form-field-control" aria-label={searchLabel} role="combobox"
          aria-expanded={!!active} aria-controls={active ? listId : undefined}
          aria-autocomplete="list" aria-activedescendant={active && optionId(active.key)}
          autoComplete="off" maxLength={128} placeholder={searchLabel}
          value={query} onKeyDown={navigate} onChange={event => {
            setActiveKey(undefined);
            onQueryChange(event.currentTarget.value);
          }} />
      </div>
      <div className="global-search-suggestions">
        <div className="global-search-scroll">
          {active ? <Listbox id={listId} label="Search results">
            {groups.map(group => <div role="group" key={group.id} aria-labelledby={`${id}-${group.id}`}>
              <div className="global-search-group-label" id={`${id}-${group.id}`}>{group.label}</div>
              {group.results.map(result => {
                const icon = serviceIcons.get(result.type);
                const selected = active.key === result.key;
                return <Button key={result.key} id={optionId(result.key)}
                  className="global-search-result" role="option" tabIndex={-1} aria-selected={selected}
                  onMouseDown={event => event.preventDefault()} onClick={() => openResult(result)}>
                  {icon ? <span className="services-menu-icon" data-service={icon} aria-hidden="true" />
                    : <FileSearch size={16} aria-hidden="true" />}
                  <span className="global-search-result-text">
                    <strong>{result.name}</strong>
                    {(result.subtitle || result.project) && <small>
                      {result.subtitle || result.project?.name}
                    </small>}
                  </span>
                  {selected && <kbd aria-hidden="true">Enter</kbd>}
                </Button>;
              })}
            </div>)}
          </Listbox> : !hasQuery || read.kind === "idle" ? <p role="status">Enter a search term.</p>
            : read.kind === "loading" ? <Skeleton layout="status" label="Searching…" />
            : read.kind === "ready" ? <EmptyState message="No results. Try a different search term." />
            : <ErrorState title={read.kind === "denied" ? "Search access unavailable" : "Couldn't search"}
              instruction={read.kind === "denied" ? "Check your access to the selected project." : "Try again."}
              requestId={"requestId" in read ? read.requestId : undefined}
              action={read.kind === "error" && onRetry && <Button onClick={() => {
                input.current?.focus();
                onRetry();
              }}>Retry</Button>} />}
        </div>
        <div className="global-search-footer">
          <span aria-hidden="true">{active && <><kbd>↑</kbd> <kbd>↓</kbd> move <kbd>Enter</kbd> open </>}<kbd>Esc</kbd> close</span>
          {searchAll && <Button onClick={() => {
            setOpen(false);
            searchAll(query.trim());
          }}>Search all results for “{query.trim()}”</Button>}
        </div>
      </div>
    </DashboardPopover>
  </div>;
}
