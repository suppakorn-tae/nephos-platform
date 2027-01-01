// O2 renders the Pick a metric dialog from the owner's listMetricDescriptors read and
// emits the chosen metric. The owner performs the read, pagination and access checks.
"use client";

import { Box, ChevronRight, Database, Folder, Globe, Layers, Search, Server, Sparkles } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { EmptyState, ErrorState } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Switch } from "../../../components/ui/switch";
import "./pick-a-metric.css";

/** Projection of MetricDescriptor from api/nephos-api.yaml; the owner maps the read. */
export type MetricPickerDescriptor = {
  /** Descriptor name, e.g. "orb.cpu.utilization". */
  name: string;
  resourceType: "orb" | "spark" | "cube" | "volume" | "node" | "pool" | "project";
  category: "cpu" | "memory" | "disk" | "network" | "uptime";
  title: string;
  unit: string;
  kind: "gauge" | "rate" | "counter";
  /** Owner-supplied explanation under the title, e.g. "% of vCPU". */
  description?: string;
  /** False when no series is stored; "Active only" hides these. */
  stored?: boolean;
};

/** The owner's listMetricDescriptors page or joined pages. */
export type MetricPickerCatalog =
  | { kind: "ready"; descriptors: readonly MetricPickerDescriptor[] }
  | { kind: "error"; instruction: string; requestId?: string };

export type MetricPickerSelection = {
  resourceType: MetricPickerDescriptor["resourceType"];
  category: MetricPickerDescriptor["category"];
  /** The chosen descriptor name. */
  metric: string;
};

type Draft = Partial<MetricPickerSelection>;

const resourceInfo = {
  orb: { label: "Orb", icon: Globe },
  spark: { label: "Spark", icon: Sparkles },
  cube: { label: "Cube", icon: Box },
  volume: { label: "Volume", icon: Database },
  node: { label: "Node", icon: Server },
  pool: { label: "Pool", icon: Layers },
  project: { label: "Project", icon: Folder },
} as const;
const categoryLabels = { cpu: "CPU", memory: "Memory", disk: "Disk", network: "Network", uptime: "Uptime" } as const;

function Column({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <section className="pick-a-metric-column" role="group" aria-labelledby={id}>
    <h3 id={id} className="pick-a-metric-column-heading">{label}</h3>
    <div className="pick-a-metric-list">{children}</div>
  </section>;
}

type Props = {
  catalog: MetricPickerCatalog;
  /** The parent's current selection; preselects the columns when it resolves. */
  selection?: MetricPickerSelection;
  onApply: (selection: MetricPickerSelection) => void;
  /** Cancel, Escape or any dismissal; the owner returns focus to the entry. */
  onClose: () => void;
  /** Retry the descriptor read after a failure. */
  onRetry: () => void;
};

export function PickAMetric({ catalog, selection, onApply, onClose, onRetry }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");
  const [activeOnly, setActiveOnly] = useState(true);
  const [draft, setDraft] = useState<Draft>(selection ?? {});

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    // The reference anchors the panel under the opening control; center it when unknown.
    if (element && opener instanceof HTMLElement) {
      const rect = opener.getBoundingClientRect();
      if (rect.width || rect.height) {
        const width = element.offsetWidth;
        const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
        const top = Math.min(Math.max(8, rect.bottom + 8),
          Math.max(8, window.innerHeight - element.offsetHeight - 8));
        element.style.setProperty("--pick-left", `${left}px`);
        element.style.setProperty("--pick-top", `${top}px`);
        element.dataset.anchored = "";
      }
    }
    search.current?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  // A retry that succeeds moves focus from the removed Retry button to the search.
  useEffect(() => {
    if (catalog.kind === "ready") search.current?.focus();
  }, [catalog.kind]);

  // Columns and the metric list derive from the supplied descriptors; search narrows
  // only the metric column, matching the reference. Nothing is fetched or mutated.
  const descriptors = catalog.kind === "ready" ? catalog.descriptors : [];
  const shown = descriptors.filter(item => !activeOnly || item.stored !== false);
  const query = term.trim().toLowerCase();
  const resourceList = [...new Set(shown.map(item => item.resourceType))];
  const categoriesOf = (resource: MetricPickerDescriptor["resourceType"]) =>
    [...new Set(shown.filter(item => item.resourceType === resource).map(item => item.category))];
  const resource = resourceList.find(item => item === draft.resourceType) ?? resourceList[0];
  const categoryList = resource ? categoriesOf(resource) : [];
  const category = categoryList.find(item => item === draft.category) ?? categoryList[0];
  const metrics = resource && category ? shown.filter(item => item.resourceType === resource
    && item.category === category
    && (!query || item.title.toLowerCase().includes(query) || item.name.toLowerCase().includes(query))) : [];
  const metric = metrics.find(item => item.name === draft.metric) ?? metrics[0];

  return <ModalDialog ref={dialog} className="pick-a-metric-dialog" aria-labelledby={`${id}-title`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <h2 id={`${id}-title`} className="visually-hidden">Pick a metric</h2>
    {catalog.kind === "error"
      ? <div className="pick-a-metric-state">
        <ErrorState title="Couldn’t load metrics." instruction={catalog.instruction}
          requestId={catalog.requestId} action={<Button onClick={onRetry}>Retry</Button>} />
      </div>
      : <>
        <div className="pick-a-metric-search">
          <Label className="pick-a-metric-search-field" htmlFor={`${id}-search`}>
            <Search size={15} aria-hidden="true" />
            <span className="visually-hidden">Search metrics</span>
            <Input id={`${id}-search`} ref={search} type="search" placeholder="Search metrics"
              value={term} onChange={event => setTerm(event.target.value)} />
          </Label>
          <Label className="pick-a-metric-active" htmlFor={`${id}-active`}>
            <Switch id={`${id}-active`} checked={activeOnly} onCheckedChange={setActiveOnly} />
            Active only
          </Label>
        </div>
        {!descriptors.length
          ? <div className="pick-a-metric-state"><EmptyState message="No metrics are available." /></div>
          : !shown.length
            ? <div className="pick-a-metric-state">
              <EmptyState message="No active metrics. Turn off Active only to see the rest." />
          </div>
            : <div className="pick-a-metric-columns">
              <Column id={`${id}-resources`} label="Resource">
                {resourceList.map(item => {
                  const info = resourceInfo[item];
                  const Icon = info.icon;
                  return <Button key={item} className="pick-a-metric-option" aria-pressed={item === resource}
                    onClick={() => setDraft(previous => ({ ...previous, resourceType: item }))}>
                    <Icon size={15} aria-hidden="true" />
                    <span>{info.label}</span>
                    <ChevronRight size={14} aria-hidden="true" className="pick-a-metric-chevron" />
                  </Button>;
                })}
              </Column>
              <Column id={`${id}-categories`} label="Category">
                {categoryList.map(item => <Button key={item} className="pick-a-metric-option"
                  aria-pressed={item === category}
                  onClick={() => setDraft(previous => ({ ...previous, category: item }))}>
                  <span>{categoryLabels[item]}</span>
                  <ChevronRight size={14} aria-hidden="true" className="pick-a-metric-chevron" />
                </Button>)}
              </Column>
              <Column id={`${id}-metrics`} label="Metric">
                {metrics.map(item => <Button key={item.name} className="pick-a-metric-option pick-a-metric-metric"
                  aria-pressed={item.name === metric?.name}
                  onClick={() => setDraft(previous => ({ ...previous, metric: item.name }))}>
                  <span className="pick-a-metric-metric-title">{item.title}</span>
                  {item.description &&
                    <span className="pick-a-metric-metric-description">{" "}{item.description}</span>}
                </Button>)}
                {!metrics.length && <p className="pick-a-metric-empty" role="status">No matching metrics.</p>}
              </Column>
            </div>}
        <footer className="pick-a-metric-footer">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" aria-disabled={!metric}
            onClick={() => {
              if (resource && category && metric) onApply({ resourceType: resource, category, metric: metric.name });
            }}>
            Apply
          </Button>
        </footer>
      </>}
  </ModalDialog>;
}
