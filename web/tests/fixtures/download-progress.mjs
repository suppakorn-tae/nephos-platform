// Supplies distinct observed image operations for A27.
import { fixtureId } from "./enable-image.mjs";

export const operation = {
  id: fixtureId(27), kind: "image.enable", state: "running",
  target: { type: "image", id: fixtureId(6), name: "Fedora Cloud 43" },
  created_by: { id: fixtureId(21), name: "TK" }, created_at: "2026-12-26T08:01:00Z",
  progress_pct: 62,
  steps: [
    { seq: 3, name: "Verify SHA-256", state: "pending" },
    { seq: 1, name: "Reserve space", state: "done" },
    { seq: 4, name: "Enable for new Orbs", state: "pending" },
    { seq: 2, name: "Download image", state: "running" },
  ],
};

export const alternateOperation = {
  ...operation, id: fixtureId(28), state: "failed", progress_pct: null,
  target: { type: "image", id: fixtureId(5), name: "Alpine Linux 3.25" },
  steps: [
    { seq: 1, name: "Allocate image storage", state: "done" },
    { seq: 2, name: "Check image length", state: "failed" },
  ],
  error: {
    type: "about:blank", title: "Verification failed", detail: "The image did not match the expected length.",
    status: 500, code: "INTERNAL", request_id: "req-image-length",
  },
};
