import type { NodeDisk } from "../../app/admin/nodes/select-node-disks";

export const partition = "/dev/nvme4n1p3";
export const spare = "/dev/sdf";
export const inventory = [
  { kind: "disk", path: "/dev/nvme4n1", model: "Iron Peak", sizeBytes: 512 * 2 ** 30,
    unavailableReason: "Contains partitions" },
  { kind: "partition", path: "/dev/nvme4n1p1", model: "Iron Peak", sizeBytes: 2 ** 30,
    partition: 1, unavailableReason: "Mounted" },
  { kind: "partition", path: partition, model: "Iron Peak", sizeBytes: 400 * 2 ** 30, partition: 3 },
  { kind: "disk", path: spare, model: "Mesa", sizeBytes: 256 * 2 ** 30 },
] as const satisfies readonly NodeDisk[];
export const lsblkReport = JSON.stringify({ blockdevices: [
  { name: "nvme4n1", path: "/dev/nvme4n1", model: "Iron Peak", size: 512 * 2 ** 30, type: "disk",
    fstype: null, mountpoints: [null], ro: false, pttype: "gpt", children: [
      { name: "nvme4n1p1", path: "/dev/nvme4n1p1", model: null, size: 2 ** 30, type: "part",
        fstype: "vfat", mountpoints: ["/boot"], ro: false, pttype: "gpt" },
      { name: "nvme4n1p3", path: partition, model: null, size: 400 * 2 ** 30, type: "part",
        fstype: null, mountpoints: [null], ro: false, pttype: "gpt" },
    ] },
  { name: "sdf", path: spare, model: "Mesa", size: 256 * 2 ** 30, type: "disk",
    fstype: null, mountpoints: [null], ro: false, pttype: null },
] });
