// O3 renders the grouping choices for the active metric and emits a query change.
"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { DashboardPopover } from "../../../components/ui/popover";
import "./group-by.css";

// MetricQuery.group_by from OpenAPI. The owner supplies applicable labels.
type GroupKey = "resource" | "node" | "image" | "device" | "interface";
export type GroupByOption = { value: GroupKey; label: string };

export function GroupBy({ options, selected = [], permitted, onChange }: {
  options: readonly GroupByOption[];
  selected?: readonly string[];
  permitted: boolean;
  onChange: (group: GroupKey | undefined) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const matches = [...options, { value: undefined, label: "None" }].filter(
    option => option.label.toLowerCase().includes(term),
  );
  const summary = selected.map(key => options.find(option => option.value === key)?.label ?? key).join(", ") || "None";

  return <DashboardPopover id={id} role="group" aria-labelledby={`${id}-heading`} className="group-by-panel"
    open={open && permitted} onOpenChange={setOpen} onVisibility={opened => {
      if (!opened) {
        setOpen(false);
        setSearch("");
      }
    }} trigger={
      <Button className="group-by-trigger" aria-label="Group by" aria-describedby={`${id}-selection`}
        aria-disabled={!permitted}>
        <span id={`${id}-selection`} className="group-by-selection">{summary}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </Button>
    }>
    <Label className="group-by-search">
      <Search size={14} aria-hidden="true" />
      <span className="visually-hidden">Find a label</span>
      <Input type="search" className="form-field-control" placeholder="Find a label"
        value={search} onChange={event => setSearch(event.target.value)} />
    </Label>
    <h2 id={`${id}-heading`}>Group by</h2>
    <div className="group-by-options">
      {matches.map(({ value, label }) => {
        const active = value === undefined ? selected.length === 0 : selected.includes(value);
        return <Button key={value ?? ""} aria-pressed={active} onClick={() => {
          setOpen(false);
          if (permitted && (!active || selected.length > 1)) onChange(value);
        }}>
          <Check size={14} aria-hidden="true" />
          <span>{label}</span>
        </Button>;
      })}
      {!matches.length && <p role="status">No matching labels.</p>}
    </div>
  </DashboardPopover>;
}
