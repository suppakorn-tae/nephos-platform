// Mounts A1 with the cluster overview read owner.
"use client";

import { OverviewView } from "./overview-view";
import { useOverview } from "./use-overview";

export default function AdminOverview() {
  return <OverviewView {...useOverview()} />;
}
