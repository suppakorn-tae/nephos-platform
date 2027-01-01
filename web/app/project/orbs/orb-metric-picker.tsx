// Renders the C16 descriptor picker and emits changes to the visible Orb charts.
"use client";

import { Search } from "lucide-react";
import { useId, useState, type ReactElement } from "react";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { DashboardPopover } from "../../../components/ui/popover";
import type { OrbMetric } from "./orb-observability";

// Local listMetricDescriptors projection. Replace when generated dashboard bindings expose MetricDescriptor.
type MetricDescriptor = {
  name: string;
  title: string;
  resource_type: "orb" | "spark" | "cube" | "volume" | "node" | "pool" | "project";
};
export type OrbMetricCatalog = Readonly<Partial<Record<OrbMetric, MetricDescriptor>>>;

export function OrbMetricPicker({ trigger, catalog, order, selected, onSelect }: {
  trigger: ReactElement;
  catalog: OrbMetricCatalog;
  order: readonly OrbMetric[];
  selected: readonly OrbMetric[];
  onSelect: (metric: OrbMetric, checked: boolean) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const options = order.flatMap(metric => {
    const descriptor = catalog[metric];
    return descriptor?.resource_type === "orb" ? [{ metric, descriptor }] : [];
  });
  const matches = options.filter(({ descriptor }) =>
    [descriptor.title, descriptor.name].some(text => text.toLowerCase().includes(term)));
  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) setSearch("");
  };

  return <DashboardPopover id={id} role="group" open={open} onOpenChange={changeOpen} trigger={trigger}
    onVisibility={() => {}} aria-label="Pick metrics" className="orb-metric-picker">
    <Label className="orb-metric-picker-search">
      <Search size={14} aria-hidden="true" />
      <span className="visually-hidden">Find a metric</span>
      <Input type="search" className="form-field-control" placeholder="Find a metric"
        value={search} onChange={event => setSearch(event.target.value)} />
    </Label>
    <div className="orb-metric-picker-heading" id={`${id}-heading`}>Orb metrics</div>
    <div className="orb-metric-picker-options" role="group" aria-labelledby={`${id}-heading`}>
      {matches.map(({ metric, descriptor }) => {
        const optionId = `${id}-${metric}`;
        return <div className="orb-metric-picker-option" key={metric}>
          <Checkbox id={optionId} checked={selected.includes(metric)}
            onCheckedChange={checked => onSelect(metric, checked === true)} />
          <Label htmlFor={optionId}>{descriptor.title}</Label>
        </div>;
      })}
      {!matches.length && <p role="status">{options.length ? "No matching metrics." : "No Orb metrics available."}</p>}
    </div>
    <footer>
      <Button onClick={() => changeOpen(false)}>Done</Button>
    </footer>
  </DashboardPopover>;
}
