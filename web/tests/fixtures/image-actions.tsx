// Mounts U16-A35 in the catalog with test-owned action permissions and callbacks.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { AppShell } from "../../components/app-shell";
import { ImageActions, type ImageActionsProps } from "../../app/admin/images/image-actions";
import { ImagesView } from "../../app/admin/images/images-view";
import { useImages } from "../../app/admin/images/use-images";

declare global {
  interface Window {
    setA35Permissions: (permissions: ImageActionsProps["permitted"]) => void;
    openA35: NonNullable<ImageActionsProps["onOpen"]>;
    recordA35: ImageActionsProps["onAction"];
  }
}

function ImageActionsFixture() {
  const owner = useImages();
  const [permitted, setPermitted] = useState({ disable: true, delete: true });
  window.setA35Permissions = setPermitted;

  return <AppShell>
    <ImagesView owner={owner} imageActions={image => <ImageActions image={image}
      permitted={{ disable: permitted.disable && image.enabled, delete: permitted.delete }}
      onOpen={window.openA35} onAction={window.recordA35} />} />
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<ImageActionsFixture />);
