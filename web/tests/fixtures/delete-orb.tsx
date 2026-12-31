import { Bell, CircleHelp, HardDrive, Layers, LayoutGrid, Server } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { OrbsListFrame, type OrbRowAction } from "../../app/project/orbs/orbs-list";
import type { DeleteOrbIntent, DeleteOrbState } from "../../app/project/orbs/delete-orb";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import "./orbs-loading.css";

type ListProps = Extract<ComponentProps<typeof OrbsListFrame>, { c1: object }>;
type Review = Omit<DeleteOrbState, "onDelete" | "onCancel">;
type Data = {
  project: string;
  projectName: string;
  page: ListProps["c1"]["page"];
  review: Review;
};
declare global {
  var c29Data: Data;
  var c29Entries: OrbRowAction[];
  var c29Intents: DeleteOrbIntent[];
  var c29SetReview: (review: Review) => void;
}

function Fixture({ project, projectName, page, review: initial }: Data) {
  const [review, setReview] = useState(initial);
  const [open, setOpen] = useState(false);
  const narrow = matchMedia("(width < 48rem)").matches;
  globalThis.c29SetReview = setReview;

  return <AppShell menuPlacement="rail" menu={!narrow && <NavRail label="Compute" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", icon: <Server size={16} />, group: "Compute", current: "page" },
    { id: "images", label: "Images", href: "#images", icon: <Layers size={16} />, group: "Compute" },
    { id: "devices", label: "Devices", href: "#devices", icon: <HardDrive size={16} />, group: "Compute" },
  ]} onActivate={(_, event) => event.preventDefault()} />}
    services={!narrow && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!narrow && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!narrow && <span className="t7-shell-cluster">1 node down</span>}
    notifications={!narrow && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!narrow && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <OrbsListFrame projectName={projectName} request={{ project, page_size: 25 }}
      onBackToProject={() => {}} onCreateOrb={() => {}} onFilter={() => {}}
      rowActions={{
        allowedByOrb: Object.fromEntries(page.items.map(orb => [
          orb.id, orb.id === review.orb.id && review.canDelete ? ["stopOrb", "console", "delete"] : ["details"],
        ])),
        onAction: action => {
          if (action.operation !== "delete" || action.orb !== review.orb.id || action.project !== review.projectId) return;
          globalThis.c29Entries.push(action);
          setOpen(true);
        },
        deleteOrb: open ? {
          ...review,
          onDelete: intent => {
            globalThis.c29Intents.push(intent);
            setReview(current => ({ ...current, failure: { message: "The Orb changed. Review its current disks.", requestId: "request-42" } }));
          },
          onCancel: () => {
            setOpen(false);
            setReview(initial);
          },
        } : undefined,
      }}
      c1={{
        page, nodes: [], pageNumber: 1, offset: 0, pageSizes: [25], selectedIds: [review.orb.id],
        hiddenColumns: [], onColumnsChange: () => {}, onOpenOrb: () => {},
        selection: { onChange: () => {}, onOpenActions: () => {} },
      }} />
  </AppShell>;
}

globalThis.c29Entries = [];
globalThis.c29Intents = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c29Data} />);
