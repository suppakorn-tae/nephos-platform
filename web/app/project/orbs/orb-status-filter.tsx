// C4 renders the owner's filtered list and delegates changes to its query.
"use client";

import { ChevronDown, Search, X } from "lucide-react";
import { useRef, useState, type ComponentProps } from "react";
import { EmptyState } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import type { Page, Ref } from "../../../data/contract";
import { OrbsListFrame, orbStatuses } from "./orbs-list";
import "./orb-status-filter.css";

type Frame = Extract<ComponentProps<typeof OrbsListFrame>, { c1: object }>;
type Status = keyof typeof orbStatuses;
type Props = Omit<Frame, "c1"> & {
  c1: Omit<Frame["c1"], "nodes" | "statusFilter">;
  // Picker projection of the authorized listNodesSummary response.
  nodeSummary: Page & { items: readonly Ref[] };
  onStatusOpenChange?: (open: boolean) => void;
};

const statusOrder = ["running", "stopped", "creating", "unknown", "failed", "pending", "deleting"] as const;

export function OrbStatusFilter({ c1, nodeSummary, request, onFilter, onStatusOpenChange, ...frame }: Props) {
  const { project, page_size, order_by, state = [] } = request;
  const trigger = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState<readonly Status[]>([]);
  const applied = statusOrder.filter(status => state.includes(status));
  const caption = applied.length ? `Status: ${applied.map(status => orbStatuses[status][0]).join(", ")}` : "Status";
  const hasFilters = Boolean(applied.length || request.q || request.node || request.label?.length);

  function apply(next: readonly Status[]) {
    onFilter({ ...request, state: next.length ? next : undefined, page_token: undefined });
  }

  function clear() {
    trigger.current?.focus();
    onFilter({ project, page_size, order_by });
  }

  return <OrbsListFrame {...frame} request={request} onFilter={onFilter} c1={{
    ...c1,
    nodes: nodeSummary.items,
    statusFilter: {
      control: <div className="orb-status-filter">
        <DropdownMenu modal={false} onOpenChange={open => {
          if (open) setDraft(applied);
          onStatusOpenChange?.(open);
        }}>
          <DropdownMenuTrigger asChild>
            <Button ref={trigger}
              aria-label={applied.length ? `Filter by status, ${caption}` : "Filter by status"}
              className={applied.length ? "orbs-list-filter-chip" : undefined}>
              {caption} {!applied.length && <ChevronDown size={14} aria-hidden="true" />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" aria-label="Status" className="orb-status-filter-menu">
            <DropdownMenuLabel className="orb-status-filter-label">Status</DropdownMenuLabel>
            {statusOrder.map(status => <DropdownMenuCheckboxItem key={status} checked={draft.includes(status)}
              onSelect={event => event.preventDefault()}
              onCheckedChange={checked => setDraft(current => checked
                ? [...current, status]
                : current.filter(item => item !== status))}>
              {orbStatuses[status][0]}
            </DropdownMenuCheckboxItem>)}
            <DropdownMenuSeparator />
            <DropdownMenuItem className="orb-status-filter-apply"
              onSelect={() => apply(statusOrder.filter(status => draft.includes(status)))}>Apply</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {applied.length > 0 && <Button className="orbs-list-filter-chip orb-status-filter-remove"
          aria-label="Remove status filter" onClick={() => {
            trigger.current?.focus();
            apply([]);
          }}>
          <X size={12} aria-hidden="true" />
        </Button>}
      </div>,
      clear: hasFilters && <Button className="orbs-list-clear-toolbar" onClick={clear}>Clear filters</Button>,
      empty: hasFilters && c1.page.total_size === 0 && <EmptyState
        icon={<Search size={28} aria-hidden="true" />}
        title="No Orbs match these filters"
        message="Change or clear your filters to see more Orbs." />,
    },
  }} />;
}
