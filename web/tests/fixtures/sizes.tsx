// Provides synthetic catalog rows for the A15 and A57 render tests.
import type { Size } from "../../data/contract";

const example = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02",
  series: "c2", name: "tiny", full_name: "c2.tiny", millivcpu: 250, ram_mib: 512,
  workload_count: 0, etag: '"v1"',
} satisfies Size;

export const sizes = [
  example,
  { ...example, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03", name: "small",
    full_name: "c2.small", millivcpu: 1000, ram_mib: 1024, workload_count: 3 },
];

export const alternateSize = {
  ...example, series: "edge3", name: "large", full_name: "edge3.large",
  millivcpu: 4000, ram_mib: 8192, workload_count: 7,
};
