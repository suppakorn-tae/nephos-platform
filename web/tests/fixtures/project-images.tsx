// Mounts C32 from the Compute rail with synthetic reads and permissions from the fixture owner.
import "../../app/dashboard.css";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { ProjectImagesView, type ProjectImageRow } from "../../app/project/images/images-view";
import { AppShell } from "../../components/app-shell";
import { NavRail, type NavRailItem } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import type { Image } from "../../data/contract";

type ViewProps = ComponentProps<typeof ProjectImagesView>;
type Ready = Extract<ViewProps["state"], { kind: "ready" }>;
type Mode = "ready" | "limited" | "loading" | "error" | "denied";
type ImageDetail = Pick<Image, "id" | "name">;
type Fixture = {
  projectId: string; projectName: string; rows: ProjectImageRow[]; pageSize: number; mode: Mode;
  imageDetail?: ImageDetail;
};

declare global {
  var c32Fixture: Fixture;
  var c32Actions: Array<[action: string, scope: ViewProps["scope"], imageId?: string]>;
}

const columns = ["version", "defaultUser", "cachedOn", "orbCount"] as const;
const orbIcon = <span className="services-menu-icon" data-service="orbs" />;
const imageIcon = <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
  <path d="m8 2 6 3.5L8 9 2 5.5 8 2ZM2 8.5 8 12l6-3.5" />
</svg>;

function ComputeFixture() {
  const { projectId, projectName, rows, pageSize, imageDetail } = globalThis.c32Fixture;
  const scope = { projectId, tab: "images" } as const;
  const [mode, setMode] = useState<Mode | undefined>(() =>
    new URLSearchParams(location.search).get("tab") === scope.tab ? globalThis.c32Fixture.mode : undefined);
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<Ready["sort"]>("descending");
  const [visibleColumns, setColumns] = useState<Ready["visibleColumns"]>(columns);
  const [selectedImage, setSelectedImage] = useState<ImageDetail>();
  const [number, setNumber] = useState(1);
  const [size, setSize] = useState(pageSize);
  const heading = useRef<HTMLHeadingElement>(null);
  const entry = useRef<HTMLAnchorElement | null>(null);
  const detail = useRef<HTMLDialogElement>(null);
  const open = mode !== undefined;

  useLayoutEffect(() => {
    if (open) heading.current?.focus();
    else entry.current?.focus();
  }, [open]);

  const read = (current: ViewProps["scope"]) => {
    globalThis.c32Actions.push(["listImages", current]);
    setMode(globalThis.c32Fixture.mode);
  };
  const exit = (current: ViewProps["scope"]) => {
    globalThis.c32Actions.push(["orbs", current]);
    history.replaceState(null, "", location.pathname);
    setMode(undefined);
    setSelectedImage(undefined);
  };

  const ordered = rows.filter(row =>
    [row.family, row.name, row.version].some(value => value?.toLowerCase().includes(filter.toLowerCase())))
    .toSorted((a, b) => {
      const compared = (a.family || a.name).localeCompare(b.family || b.name);
      return sort === "ascending" ? compared : -compared;
    });
  const start = (number - 1) * size;
  const ready: Ready = {
    kind: "ready", rows: ordered.slice(start, start + size), total: ordered.length, filter, sort, visibleColumns,
    page: { number, first: start + 1, last: Math.min(start + size, ordered.length), size, sizes: [2, 10, 25] },
    onPreviousPage: number > 1 ? () => setNumber(number - 1) : undefined,
    onNextPage: start + size < ordered.length ? () => setNumber(number + 1) : undefined,
    onRefresh: mode === "ready" ? read : undefined,
    onSelectImage: mode === "ready" ? (current, id) => {
      globalThis.c32Actions.push(["getImage", current, id]);
      if (id === imageDetail?.id) {
        setSelectedImage(imageDetail);
        detail.current?.showModal();
      }
    } : undefined,
    onFilter: value => { setFilter(value); setNumber(1); },
    onSort: direction => { setSort(direction); setNumber(1); },
    onColumnChange: (column, visible) => setColumns(previous =>
      visible ? [...previous, column] : previous.filter(value => value !== column)),
    onPageSize: value => { setSize(value); setNumber(1); },
  };

  let state: ViewProps["state"] = ready;
  if (mode === "loading") state = { kind: "loading" };
  if (mode === "error") state = {
    kind: "error", requestId: "c32-test-read", instruction: "Try reading the project images again.", onRetry: read,
  };
  if (mode === "denied") state = { kind: "denied", instruction: "Ask a project owner to restore access." };

  const items: NavRailItem[] = [
    { id: "orbs", label: "Orbs", href: "/project/orbs/", icon: orbIcon, group: "Compute" },
    { id: "images", label: "Images", href: "/project/images/", icon: imageIcon, group: "Compute",
      current: open ? "page" : undefined },
    { id: "devices", label: "Devices", href: "/project/devices/", icon: <span className="services-menu-icon" data-service="volumes" />,
      group: "Compute" },
  ];

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Compute navigation" items={items} onActivate={(item, event) => {
      event.preventDefault();
      if (item.id === "images") {
        entry.current = event.currentTarget;
        history.replaceState(null, "", `?project=${encodeURIComponent(scope.projectId)}&tab=${scope.tab}`);
        read(scope);
      } else if (open) exit(scope);
    }} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{projectName}</span>}
    search={<Input className="form-field-control" aria-label="Search console"
      style={{ width: "100%", maxWidth: "30rem", minHeight: "var(--control-height)", paddingBlock: 0,
        color: "var(--header-text)", background: "var(--header-control)", borderColor: "var(--header-border)" }}
      placeholder="Search resources, services and docs" />}>
    {open ? <ProjectImagesView scope={scope} projectName={projectName} state={state}
      selectedImageId={selectedImage?.id} onBackToOrbs={exit} headingRef={heading} />
      : <main className="route-shell"><h1>Orbs</h1></main>}
    <dialog ref={detail} aria-label="Selected image">
      <p>{selectedImage?.name}</p>
      <form method="dialog"><Button type="submit">Close</Button></form>
    </dialog>
  </AppShell>;
}

globalThis.c32Actions = [];
createRoot(document.getElementById("fixture")!).render(<ComputeFixture />);
