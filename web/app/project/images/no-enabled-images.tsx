// Renders C49, the project image catalog while no image is enabled for this project.
"use client";

import { Columns3, Layers2, RefreshCw, Search } from "lucide-react";
import { useId, useState, type Ref } from "react";
import { EmptyState } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { DashboardPopover } from "../../../components/ui/popover";
import type { Image, Page } from "../../../data/contract";
import "./no-enabled-images.css";

// The generated contract binds listProjectDevices but not listImages yet, so the
// owner's listImages result is composed here from the exported Image and Page shapes.
export type ProjectImageList = Page & {
  items: readonly Image[];
};

const columns = { versions: "Versions", defaultUser: "Default user", cachedOn: "Cached on", orbs: "Orbs" } as const;
type Column = keyof typeof columns;
const columnOrder = Object.keys(columns) as Column[];
type Direction = "ascending" | "descending";

export type NoEnabledImagesProps = {
  /** Project name for the breadcrumb and the "Orbs in" column heading. */
  projectName: string;
  /** The owner's listImages result for this project; C49 shows it while nothing is enabled. */
  images: ProjectImageList;
  filter: string;
  sort: Direction;
  visibleColumns: readonly Column[];
  /** Re-reads listImages; the owner performs the call and the access check. */
  onRefresh: () => void;
  onFilter: (value: string) => void;
  onSort: (direction: Direction) => void;
  onColumnChange: (column: Column, visible: boolean) => void;
  /** Exit through the breadcrumb's Orb link back to the Orb collection. */
  onBackToOrbs?: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
};

export function NoEnabledImages({ projectName, images, filter, sort, visibleColumns,
  onRefresh, onFilter, onSort, onColumnChange, onBackToOrbs, headingRef }: NoEnabledImagesProps) {
  const listHeading = useId();
  const chooserId = useId();
  const [chooserOpen, setChooserOpen] = useState(false);
  const columnLabel = (column: Column) => column === "orbs"
    ? <>{columns.orbs} in <span className="c49-project-name">{projectName}</span></> : columns[column];
  return <RouteShell scope="public" className="c49">
    <nav aria-label="Breadcrumb">
      <span>{projectName}</span><span aria-hidden="true">›</span>
      {onBackToOrbs ? <Button className="c49-link" onClick={onBackToOrbs}>Orb</Button> : <span>Orb</span>}
      <span aria-hidden="true">›</span><span aria-current="page">Images</span>
    </nav>
    <h1 ref={headingRef} tabIndex={-1}>
      <span aria-hidden="true" className="services-menu-icon" data-service="orbs" />Images
    </h1>
    <p className="c49-intro">Images you can start an Orb from. An admin manages the catalog.</p>
    <section className="c49-panel" aria-labelledby={listHeading}>
      <header>
        <h2 id={listHeading}>Images <span>({images.total_size})</span></h2>
        <Button aria-label="Refresh images" title="Refresh images" onClick={onRefresh}>
          <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />
        </Button>
      </header>
      <div className="c49-tools">
        <Label className="c49-filter">
          <Search size={16} strokeWidth={1.5} aria-hidden="true" />
          <span className="visually-hidden">Filter images</span>
          <Input className="form-field-control" type="search" placeholder="Filter images"
            value={filter} onChange={event => onFilter(event.target.value)} />
        </Label>
        <DashboardPopover id={chooserId} role="group" aria-label="Choose columns" className="c49-columns"
          open={chooserOpen} onOpenChange={setChooserOpen} onVisibility={() => {}} trigger={
            <Button className="c49-choose" aria-label="Choose columns" title="Choose columns">
              <Columns3 size={16} strokeWidth={1.5} aria-hidden="true" />
            </Button>
          }>
          {columnOrder.map(column => {
            const id = `${chooserId}-${column}`;
            return <div className="c49-column-option" key={column}>
              <Checkbox id={id} checked={visibleColumns.includes(column)}
                onCheckedChange={checked => onColumnChange(column, checked === true)} />
              <Label htmlFor={id}>{columnLabel(column)}</Label>
            </div>;
          })}
        </DashboardPopover>
      </div>
      <table role="table" aria-labelledby={listHeading}>
        <thead role="rowgroup"><tr role="row">
          <th role="columnheader" scope="col" aria-sort={sort}>
            <Button className="c49-sort" aria-label="Sort by image" onClick={() =>
              onSort(sort === "ascending" ? "descending" : "ascending")}>
              Image <span aria-hidden="true">{sort === "ascending" ? "↑" : "↓"}</span>
            </Button>
          </th>
          {columnOrder.filter(column => visibleColumns.includes(column))
            .map(column => <th role="columnheader" scope="col" key={column}>{columnLabel(column)}</th>)}
        </tr></thead>
      </table>
      <EmptyState icon={<Layers2 size={24} strokeWidth={1.5} />} title="No enabled images"
        message="Ask an administrator to enable a version in Administration → Images, or import a custom image." />
    </section>
  </RouteShell>;
}
