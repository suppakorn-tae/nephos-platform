// Mounts the Images catalog with an already completed import owned by the fixture.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { frameRailItems } from "../../app/_chrome/app-frame";
import { ImagesView } from "../../app/admin/images/images-view";
import { useImages } from "../../app/admin/images/use-images";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import type { AdminImage } from "../../data/contract";

function CustomImageFixture({ image }: { image: AdminImage }) {
  const owner = useImages();
  const [completedImage, setCompletedImage] = useState<string>();
  const permitted = !!owner.releases && !owner.deniedRead;
  return <AppShell menuPlacement="rail" menu={<NavRail label="Administration navigation"
    items={frameRailItems("/admin/images/", "admin")} onActivate={() => {}} />}>
    <ImagesView owner={owner}
      upload={{
        draft: { name: "", family: "", version: "", default_user: "", destination: "auto", file: null },
        listImageDestinations: { kind: "ready", result: { items: [], total_size: 0 } },
        canCreateImage: permitted, canUploadImageFile: permitted, pending: false,
        onDraftChange: () => {}, onOpen: () => {}, onClose: () => {}, onUpload: async () => false,
      }}
      urlImport={{
        draft: { source_url: "", name: "", family: "", version: "", default_user: "", destination: "auto" },
        destinations: { kind: "ready", result: { items: [], total_size: 0 } },
        permitted, pending: false, valid: false, completedImage,
        onDraftChange: () => {}, onImport: () => {},
        onOpen: () => setCompletedImage(image.id), onClose: () => setCompletedImage(undefined),
      }} />
  </AppShell>;
}

export function mountCustomImage(image: AdminImage) {
  createRoot(document.getElementById("fixture")!).render(<CustomImageFixture image={image} />);
}
