// Renders grouped side navigation with service and project flyouts.
"use client";

import { Pin } from "lucide-react";
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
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

type ServiceIdentity = { label: string; icon: ReactNode };

export type NavRailService = ServiceIdentity & {
  id: string;
  items: readonly NavRailItem[];
};

export type NavRailProject = {
  id: string;
  name: string;
  description?: string | null;
  items: readonly NavRailItem[];
};

type FlyoutOptions = {
  footerGroup?: string;
  /** Enable the pin affordance and specify whether it can be activated. */
  canPin?: boolean;
  onOpenChange?: (open: boolean) => void;
  onPin?: () => void;
  /** Controlled pin state. The caller owns any persistence. */
  pinned?: boolean;
  onPinnedChange?: (pinned: boolean) => void;
};

type NavRailViewProps = {
  label: string;
  items: readonly NavRailItem[];
  onActivate: (item: NavRailItem & { href: string }, event: MouseEvent<HTMLAnchorElement>) => void;
  flyout?: FlyoutOptions & { identity: ServiceIdentity; open?: boolean };
};

type NavRailProps = Pick<NavRailViewProps, "label" | "onActivate"> & (
  | { items: readonly NavRailItem[]; flyout?: FlyoutOptions & { service: ServiceIdentity } }
  | { items?: never; flyout: FlyoutOptions & { service: NavRailService } }
  | { items?: never; flyout: FlyoutOptions & {
      project: NavRailProject;
      /** The selection owner opens the project menu after entering the dashboard. */
      open: boolean;
      onOpenChange: (open: boolean) => void;
    } }
);

const hoverLayout = "(min-width: 48rem) and (hover: hover)";
const phoneLayout = "(width < 48rem)";
const overlayLayout = "(width < 64rem)";

export function NavRail(props: NavRailProps) {
  const { label, onActivate } = props;
  if (props.items !== undefined) {
    const { flyout, items } = props;
    return <NavRailView label={label} onActivate={onActivate} items={items}
      flyout={flyout && { ...flyout, identity: flyout.service }} />;
  }
  const { flyout } = props;
  // Switch the flyout as a unit so transient state follows its navigation scope.
  if ("project" in flyout) {
    const { project, ...options } = flyout;
    const identity = {
      label: project.description ? `${project.name} · ${project.description}` : project.name,
      icon: <span className="nav-rail-project-mark">{project.name[0]}</span>,
    };
    return <NavRailView key={`project:${project.id}`} label={label} onActivate={onActivate} items={project.items}
      flyout={{ ...options, identity }} />;
  }
  const { service, ...options } = flyout;
  return <NavRailView key={`service:${service.id}`} label={label} onActivate={onActivate} items={service.items}
    flyout={{ ...options, identity: service }} />;
}

function NavRailView({ label, items, onActivate, flyout }: NavRailViewProps) {
  const tooltipId = useId();
  const groupsId = useId();
  const rail = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pin = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<"hover" | "explicit">();
  const pinned = flyout?.pinned === true;
  if (pinned && mode) setMode(undefined);
  const controlledOpen = flyout?.open;
  const expanded = !!flyout && (pinned || (controlledOpen ?? !!mode));
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const [dismissed, setDismissed] = useState<string>();
  const target = hovered ?? focused;
  const visible = expanded || target === dismissed ? undefined : target;
  const onOpenChange = flyout?.onOpenChange;
  const onPinnedChange = flyout?.onPinnedChange;
  const showPinHint = !pinned && flyout?.canPin !== undefined;
  const pinLabel = "Keep menu open";

  useEffect(() => {
    if (!expanded) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const active = document.activeElement;
      if (pinned) {
        if (onPinnedChange && window.matchMedia(overlayLayout).matches && rail.current?.contains(active)) {
          event.preventDefault();
          trigger.current?.focus();
          onPinnedChange(false);
        }
        return;
      }
      if (rail.current?.contains(active)) {
        event.preventDefault();
        if (controlledOpen !== undefined || showPinHint || active === pin.current || window.matchMedia(phoneLayout).matches) {
          trigger.current?.focus();
        }
      }
      setDismissed(target);
      setMode(undefined);
      onOpenChange?.(false);
    }
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [controlledOpen, expanded, onOpenChange, onPinnedChange, pinned, showPinHint, target]);

  useEffect(() => {
    if (!visible) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") setDismissed(visible);
    }
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [visible]);

  function changeFlyout(next?: "hover" | "explicit") {
    setMode(next);
    if (!!next !== expanded) onOpenChange?.(!!next);
  }

  const groups = [...Map.groupBy(items, item => item.group)].map(([group, entries]) =>
    <ul className="nav-rail-group" aria-label={group} key={group}
      data-footer={group === flyout?.footerGroup || undefined}>
      {entries.map(item => {
        const { id, href, icon, label, current } = item;
        const description = `${tooltipId}-${id}`;
        const content = <>
          <span className="nav-rail-icon" aria-hidden="true">{icon}</span>
          {flyout && <span className="nav-rail-text" hidden={!expanded}>
            {label}
            {!href && <span className="nav-rail-unavailable" aria-hidden="true">Unavailable</span>}
          </span>}
        </>;

        return <li className="nav-rail-item" key={id}
          onMouseEnter={() => { setHovered(id); setDismissed(undefined); }}
          onMouseLeave={() => setHovered(undefined)}
          onFocus={() => { setFocused(id); setHovered(undefined); setDismissed(undefined); }}
          onBlur={() => setFocused(undefined)}>
          {href ? <a className="nav-rail-control" href={href} aria-label={label} aria-current={current}
            onClick={event => {
              if (!event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                onActivate({ ...item, href }, event);
                if (expanded && !pinned) {
                  if (window.matchMedia(phoneLayout).matches) trigger.current?.focus();
                  changeFlyout();
                }
              }
            }}>{content}</a>
            : <Button className="nav-rail-control" aria-label={label} aria-disabled="true"
              aria-describedby={description}>{content}</Button>}
          <span className="nav-rail-tooltip" role="tooltip" hidden={id !== visible}>
            <span className="nav-rail-tooltip-label">
              {label}
              {!href && <span id={description} className="nav-rail-unavailable">Unavailable</span>}
            </span>
          </span>
        </li>;
      })}
    </ul>);

  const pinControl = flyout && expanded && <Button ref={pin} className="nav-rail-pin" aria-label={pinLabel}
    aria-pressed={onPinnedChange || pinned ? pinned : undefined}
    aria-disabled={(!pinned && flyout.canPin === false) || !(onPinnedChange || (!pinned && flyout.onPin))}
    onClick={() => {
      if (pinned) trigger.current?.focus();
      if (onPinnedChange) onPinnedChange(!pinned);
      else flyout.onPin?.();
    }}>
    <Pin size={16} aria-hidden="true" />
  </Button>;

  return <nav className="nav-rail" aria-label={label} ref={rail}
    data-flyout={flyout ? (expanded ? "open" : "closed") : undefined}
    data-pin-hint={showPinHint || undefined}
    data-pinned={pinned || undefined}
    onPointerEnter={flyout && (event => {
      if (!expanded && event.pointerType === "mouse" && window.matchMedia(hoverLayout).matches) {
        changeFlyout("hover");
      }
    })}
    onPointerLeave={flyout && (() => {
      if (mode === "hover") changeFlyout(document.activeElement === pin.current ? "explicit" : undefined);
    })}
    onBlur={flyout && (event => {
      if (expanded && !pinned && !event.currentTarget.contains(event.relatedTarget)) changeFlyout();
    })}>
    {flyout ? <>
      <div className="nav-rail-service">
        <Button ref={trigger} className="nav-rail-trigger" aria-expanded={expanded} aria-controls={groupsId}
          aria-label={`${flyout.identity.label} side menu`}
          aria-disabled={pinned && !onPinnedChange || undefined}
          onClick={() => {
            if (pinned) onPinnedChange?.(false);
            else changeFlyout(expanded ? undefined : "explicit");
          }}>
          <span className="nav-rail-icon" aria-hidden="true">{flyout.identity.icon}</span>
          <span className="nav-rail-text" hidden={!expanded}>{flyout.identity.label}</span>
        </Button>
        {pinControl && (flyout.canPin !== undefined ? <div className="nav-rail-pin-action">
          {pinControl}
          <span className="nav-rail-tooltip-label nav-rail-pin-hint" aria-hidden="true">{pinLabel}</span>
        </div> : pinControl)}
      </div>
      <div className="nav-rail-groups" id={groupsId}>{groups}</div>
    </> : groups}
  </nav>;
}
