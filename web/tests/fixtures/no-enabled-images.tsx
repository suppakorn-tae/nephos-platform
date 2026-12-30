// Mounts C49 from the Compute rail and supplies the owner's synthetic listImages result.
import "../../app/dashboard.css";
import { Layers2 } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { NoEnabledImages, type ProjectImageList } from "../../app/project/images/no-enabled-images";
import { AppShell } from "../../components/app-shell";
import { NavRail, type NavRailItem } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";

type VisibleColumns = ComponentProps<typeof NoEnabledImages>["visibleColumns"];
type Fixture = { projectName: string; images: ProjectImageList; canBackToOrbs: boolean };

declare global {
  var c49Fixture: Fixture;
  var c49Actions: [action: string, id: string][];
}

const columns: VisibleColumns = ["versions", "defaultUser", "cachedOn", "orbs"];
const icon = (id: string) => <span className="services-menu-icon" data-service={id} />;

function ImagesFixture() {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<ComponentProps<typeof NoEnabledImages>["sort"]>("descending");
  const [visibleColumns, setVisibleColumns] = useState<VisibleColumns>(columns);
  const { projectName, images, canBackToOrbs } = globalThis.c49Fixture;
  const heading = useRef<HTMLHeadingElement>(null);
  const entry = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (open) heading.current?.focus();
    else entry.current?.focus();
  }, [open]);

  const items: NavRailItem[] = [
    { id: "orbs", label: "Orbs", href: canBackToOrbs ? "/project/orbs/" : null, icon: icon("orbs"), group: "Compute" },
    { id: "images", label: "Images", href: "/project/images/", icon: <Layers2 size={16} />, group: "Compute",
      current: open ? "page" : undefined },
  ];
  const compact = matchMedia("(max-width: 47.999rem)").matches;
  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute navigation" items={items}
      onActivate={(item, event) => { event.preventDefault(); setOpen(item.id === "images"); }} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{projectName}</span>}
    search={!compact && <Input className="form-field-control" aria-label="Search console"
      style={{ width: "100%", maxWidth: "30rem", minHeight: "var(--control-height)", paddingBlock: 0,
        color: "var(--header-text)", background: "var(--header-control)", borderColor: "var(--header-border)" }}
      placeholder="Search resources, services and docs" />}>
    {open ? <NoEnabledImages projectName={projectName} images={images} filter={filter} sort={sort}
        visibleColumns={visibleColumns}
        onRefresh={() => globalThis.c49Actions.push(["refresh", "images"])}
        onFilter={setFilter}
        onSort={direction => { globalThis.c49Actions.push(["sort", direction]); setSort(direction); }}
        onColumnChange={(column, visible) => setVisibleColumns(previous =>
          visible ? [...previous, column] : previous.filter(value => value !== column))}
        onBackToOrbs={canBackToOrbs ? () => {
          globalThis.c49Actions.push(["exit", "orbs"]);
          setOpen(false);
        } : undefined}
        headingRef={heading} />
      : <main className="route-shell"><h1>Orbs</h1><Button ref={entry} onClick={() => setOpen(true)}>Open Images</Button></main>}
  </AppShell>;
}

globalThis.c49Actions = [];
createRoot(document.getElementById("fixture")!).render(<ImagesFixture />);
