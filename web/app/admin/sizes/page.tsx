"use client";
import { SizesView } from "./sizes-view";
import { useSizes } from "./use-sizes";
export default function SizesPage() { return <SizesView owner={useSizes()} />; }
