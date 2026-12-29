// Connects the Images catalog and upload owners to the admin route.
"use client";
import { ImagesView } from "./images-view";
import { useImageUpload } from "./use-image-upload";
import { useImages } from "./use-images";

export default function ImagesPage() {
  const owner = useImages();
  const upload = useImageUpload(owner.load);
  return <ImagesView owner={owner} upload={upload} />;
}
