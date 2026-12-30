// Supplies the current deletion permission and result while mounting the real Images entry action.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ImagesView } from "../../app/admin/images/images-view";
import { useImages } from "../../app/admin/images/use-images";
import type { ImageDeletionRequest, ImageDeletionState } from "../../app/admin/images/delete-image";
import type { AdminImage } from "../../data/contract";

type Observation = { permitted: boolean; image?: AdminImage; state?: ImageDeletionState };

declare global {
  interface Window {
    observeA33: (observation: Observation) => void;
    recordA33: (request: ImageDeletionRequest) => void;
  }
}

function DeleteImageFixture() {
  const owner = useImages();
  const [observation, setObservation] = useState<Observation>({ permitted: true });
  window.observeA33 = setObservation;
  const images = owner.images.map(image => image.id === observation.image?.id ? observation.image : image);
  return <ImagesView owner={{ ...owner, images }} imageDeletion={{
    state: observation.state,
    onDelete: observation.permitted ? window.recordA33 : undefined,
  }} />;
}

createRoot(document.getElementById("fixture")!).render(<DeleteImageFixture />);
