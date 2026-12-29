// Connects the Images catalog and custom image owners to the admin route.
"use client";
import { ImagesView } from "./images-view";
import { useImageImport } from "./use-image-import";
import { useImageUpload } from "./use-image-upload";
import { useImages } from "./use-images";

export default function ImagesPage() {
  const owner = useImages();
  const upload = useImageUpload(owner.load);
  const urlImport = useImageImport(owner.load);
  return <ImagesView owner={owner} upload={upload} urlImport={urlImport} />;
}
