import { fixtureId } from "./enable-image.mjs";

export const referenceDraft = {
  source_url: "https://images.example.org/lab.raw", name: "lab-base-1", family: "lab-base",
  version: "1.0", default_user: "lab", destination: "auto",
};
export const alternateDraft = {
  source_url: "https://mirror.example.invalid/research.qcow2", name: "research-seed",
  family: "research", version: "4.2", default_user: "operator", destination: "nas",
};
export const nas = { location: "nas", node: null, available: true, recommended: true, free_bytes: 82 * 1073741824 };
export const timestamp = "2026-12-26T12:00:00Z";
export const account = { id: fixtureId(31), username: "admin", display_name: "Lab Admin", kind: "local" };
export const image = {
  id: fixtureId(32), name: alternateDraft.name, size_bytes: 1048576, location: "nas",
  enabled: false, state: "ready", uploaded_at: timestamp, linked_orbs: 0, etag: '"v1"',
};
export const operation = {
  id: fixtureId(33), kind: "image.create", state: "queued", target: { type: "image", id: image.id },
  steps: [], created_by: { name: account.display_name, kind: "account" }, created_at: timestamp,
};
