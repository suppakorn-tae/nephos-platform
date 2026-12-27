// Mounts the A9 route with its read and draft owner.
"use client";

import { createClient } from "../../../data/client";
import { SettingsView } from "./settings-view";
import { useClusterSettings } from "./use-cluster-settings";

const api = createClient();
// The generated cluster-config operations, shaped for the screen's binding type.
const clusterConfig = {
  getClusterConfig: (signal: AbortSignal) => api.getClusterConfig(signal),
  updateClusterConfig: (input: { etag: string } & Record<string, unknown>, signal: AbortSignal) =>
    api.updateClusterConfig(input as Parameters<typeof api.updateClusterConfig>[0], signal),
};

export default function AdminSettings() {
  return <SettingsView {...useClusterSettings(clusterConfig)} />;
}
