// Renders grouped, icon-only navigation for the collapsed side menu.
"use client";

import { useEffect, useId, useState, type MouseEvent, type ReactNode } from "react";
import { Button } from "./ui/button.tsx";
import "./nav-rail.css";

export type NavRailItem = {
  id: string;
  label: string;
  href: string | null;
  icon: ReactNode;
  group: string;
  current?: "page" | "location";
};

type NavRailProps = {
  label: string;
  items: readonly NavRailItem[];
  onActivate: (item: NavRailItem & { href: string }, event: MouseEvent<HTMLAnchorElement>) => void;
};

export function NavRail({ label, items, onActivate }: NavRailProps) {
  const tooltipId = useId();
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const [dismissed, setDismissed] = useState<string>();
  const target = hovered ?? focused;
  const visible = target === dismissed ? undefined : target;

  useEffect(() => {
    if (!visible) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") setDismissed(visible);
    }
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [visible]);

  return <nav className="nav-rail" aria-label={label}>
    {[...Map.groupBy(items, item => item.group)].map(([group, entries]) =>
      <ul className="nav-rail-group" aria-label={group} key={group}>
        {entries.map(item => {
          const { id, href, icon, label, current } = item;
          const description = `${tooltipId}-${id}`;
          const glyph = <span className="nav-rail-icon" aria-hidden="true">{icon}</span>;

          return <li className="nav-rail-item" key={id}
            onMouseEnter={() => { setHovered(id); setDismissed(undefined); }}
            onMouseLeave={() => setHovered(undefined)}
            onFocus={() => { setFocused(id); setHovered(undefined); setDismissed(undefined); }}
            onBlur={() => setFocused(undefined)}>
            {href ? <a className="nav-rail-control" href={href} aria-label={label} aria-current={current}
              onClick={event => {
                if (!event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                  onActivate({ ...item, href }, event);
                }
              }}>{glyph}</a>
              : <Button className="nav-rail-control" aria-label={label} aria-disabled="true"
                aria-describedby={description}>{glyph}</Button>}
            <span className="nav-rail-tooltip" role="tooltip" hidden={id !== visible}>
              <span className="nav-rail-tooltip-label">
                {label}
                {!href && <span id={description} className="nav-rail-unavailable">Unavailable</span>}
              </span>
            </span>
          </li>;
        })}
      </ul>)}
  </nav>;
}
