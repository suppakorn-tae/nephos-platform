// Supplies checked deletion observations to ImagesView and records its callbacks in Playwright.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ImagesView } from "../../app/admin/images/images-view";
import type { ImageDeletionRequest, ImageDeletionState } from "../../app/admin/images/image-in-use";
import { useImages } from "../../app/admin/images/use-images";
import type { AdminImage } from "../../data/contract";

type Observation = { image?: AdminImage; state?: ImageDeletionState; permitted: boolean };

declare global {
  interface Window {
    observeImageDeletion: (observation: Observation) => void;
    recordImageDeletion: (request: ImageDeletionRequest) => void;
  }
}

function ImagesFixture() {
  const owner = useImages();
  const [observation, setObservation] = useState<Observation>({ permitted: true });
  window.observeImageDeletion = setObservation;
  const images = owner.images.map(image => image.id === observation.image?.id ? observation.image : image);
  return <ImagesView owner={{ ...owner, images }} imageDeletion={{
    state: observation.state,
    onDelete: observation.permitted ? window.recordImageDeletion : undefined,
  }} />;
}

createRoot(document.getElementById("fixture")!).render(<ImagesFixture />);
