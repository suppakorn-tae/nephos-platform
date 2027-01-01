// Mounts S5 through the S3 Grow action using a synthetic volume owner.
import { Camera, HardDrive } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { VolumeDetails, type VolumeRead } from "../../app/project/volumes/volume-details";
import { VolumeGrow, type VolumeGrowFailure } from "../../app/project/volumes/volume-grow";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";

type FixtureData = {
  projectName: string;
  volume: VolumeRead;
  draft: string;
  role: "member" | "viewer";
  response?: "stale" | "rejected";
};

declare global {
  var s5Data: FixtureData;
  var s5Events: unknown[];
}

function Fixture({ projectName, volume: initial, draft: initialDraft, role, response }: FixtureData) {
  const [volume, setVolume] = useState(initial);
  const [draft, setDraft] = useState(initialDraft);
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<VolumeGrowFailure>();
  const [canGrow, setCanGrow] = useState(role === "member");
  const target = { project: volume.project_id, volume: volume.id };
  const close = () => { setOpen(false); setFailure(undefined); };

  return <AppShell menuPlacement="rail" menu={<NavRail label="Storage" items={[
    { id: "volumes", label: "Volumes", current: "page", href: "/project/volumes/", icon: <HardDrive size={16} />, group: "Storage" },
    { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, group: "Storage" },
  ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{projectName}</span>}>
    <main>
      <VolumeDetails target={target} projectName={projectName} tab="Details" state={{ volume }}
        onBackToVolumes={() => {}} actions={{ grow: canGrow ? () => setOpen(true) : undefined }} />
    </main>
    {open && <VolumeGrow target={target} volume={volume} draft={draft} canGrow={canGrow}
      failure={failure} onDraftChange={setDraft} onClose={close} onSubmit={intent => {
        globalThis.s5Events.push({ kind: "growVolume", ...intent });
        if (response === "rejected") {
          setFailure({ kind: "rejected", instruction: "The pool has insufficient free space.", requestId: "grow-422" });
          setCanGrow(false);
        } else if (response === "stale" && volume === initial) {
          setFailure({
            kind: "stale", instruction: "Volume capacity changed. Refresh and review before retrying.", requestId: "grow-412",
            onRefreshAndReview: scope => {
              globalThis.s5Events.push({ kind: "getVolume", ...scope });
              setVolume({ ...volume, size_gib: volume.size_gib + 10, etag: '"refreshed"' });
              setFailure(undefined);
            },
          });
        } else close();
      }} />}
  </AppShell>;
}

globalThis.s5Events = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s5Data} />);
