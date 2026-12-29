// Supplies synthetic reserved-range conflict reads for the A65 component and tests.
const id = n => `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b${String(n).padStart(2, "0")}`;
const now = "2026-12-28T12:00:00Z";

export const referenceConflict = {
  id: id(33), cidr: "192.168.50.0/24", label: "Old lab LAN",
  conflicting_vpcs: [{ id: id(80), name: "lab-legacy" }],
  created_at: now,
};
export const referenceProjects = { [referenceConflict.conflicting_vpcs[0].id]: "ml" };

export const alternateConflict = {
  id: id(34), cidr: "172.22.0.0/20", label: "Training network",
  conflicting_vpcs: [{ id: id(81), name: "gpu-farm" }, { id: id(82), name: "edge-cache" }],
  created_at: now,
};
export const alternateProjects = {
  [alternateConflict.conflicting_vpcs[0].id]: "compute",
  [alternateConflict.conflicting_vpcs[1].id]: "edge",
};

export const conflictAccount = { id: id(98), username: "admin", display_name: "Tae", kind: "local", created_at: now };
export const conflictSession = (admin: boolean) => ({
  auth: "session", is_admin: admin, expires_at: now, account: conflictAccount,
});
