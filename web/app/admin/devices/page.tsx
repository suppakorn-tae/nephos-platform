"use client";
import { DevicesView } from "./devices-view";
import { useDevices } from "./use-devices";
export default function DevicesPage() { return <DevicesView owner={useDevices()} />; }
