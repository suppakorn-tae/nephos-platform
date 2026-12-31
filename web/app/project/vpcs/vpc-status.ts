// Keeps the collection and detail labels aligned with the VPC lifecycle state.
export const statuses = {
  active: { label: "Healthy", tone: "success" },
  record_only: { label: "Record only", tone: "neutral" },
  in_conflict: { label: "In conflict", tone: "warning" },
} as const;

export type Status = keyof typeof statuses;
