"use client";
import { ImagesView } from "./images-view";
import { useImages } from "./use-images";
export default function ImagesPage() { return <ImagesView owner={useImages()} />; }
