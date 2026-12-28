"use client";

import { NetworkSettingsView } from "./network-settings-view";
import { useNetworkSettings } from "./use-network-settings";

export default function NetworkSettingsPage() {
  return <NetworkSettingsView {...useNetworkSettings()} />;
}
