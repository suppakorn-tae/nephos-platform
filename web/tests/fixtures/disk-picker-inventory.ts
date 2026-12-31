import type { NodeDisk } from "../../app/admin/nodes/select-node-disks";

export const availablePartition = "/dev/nvme0n1p3";
export const spareDisk = "/dev/sdb";
export const archiveDisk = "/dev/disk/by-id/archive-device-with-a-long-identifier";
export const inventory = [
  { kind: "disk", path: "/dev/nvme0n1", model: "Samsung 980", sizeBytes: 512 * 2 ** 30, unavailableReason: "Partitioned" },
  { kind: "partition", path: "/dev/nvme0n1p1", partition: 1, sizeBytes: 2 ** 30, unavailableReason: "Boot" },
  { kind: "partition", path: "/dev/nvme0n1p2", partition: 2, sizeBytes: 111 * 2 ** 30, unavailableReason: "Mounted" },
  { kind: "partition", path: availablePartition, partition: 3, sizeBytes: 400 * 2 ** 30 },
  { kind: "disk", path: spareDisk, model: "WD Blue", sizeBytes: 256 * 2 ** 30 },
] as const satisfies readonly NodeDisk[];
export const alternate = [
  { kind: "disk", path: archiveDisk, model: "Cobalt Archive", sizeBytes: 768 * 2 ** 30 },
] as const satisfies readonly NodeDisk[];
