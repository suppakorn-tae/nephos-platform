// Mounts the A10 placement route with its data and draft owner.
"use client";

import { PlacementView } from "./placement-view";
import { usePlacement } from "./use-placement";

export default function AdminPlacement() {
  const placement = usePlacement();
  return <PlacementView {...placement} />;
}
