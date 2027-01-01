// Checks the U33-S6 render contract with different snapshot data and permissions.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";

const bundle = await build({
  stdin: {
    loader: "tsx",
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    contents: `
      import { renderToStaticMarkup } from "react-dom/server.edge";
      import { SnapshotsView } from "./app/project/volumes/snapshots-view";
      export function render(props) {
        return renderToStaticMarkup(<SnapshotsView projectName="test" pagination={{ size: 25, number: 1, offset: 0 }}
          actionsForRow={() => ({})} {...props} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);

const snapshot = {
  id: "snapshot-1", name: "weekly", volume: { id: "volume-1", name: "training-data" }, state: "ready",
  created_at: "2026-12-10T03:00:00Z", takenLabel: "10 Dec, 03:00",
};

test("uses owner-provided row values, totals, cursor and action availability without emitting an intent", () => {
  const onIntent = () => assert.fail("Rendering must leave actions to the user");
  const member = render({
    page: { items: [{ ...snapshot, space_used_bytes: 3 * 2 ** 30, created_by: { id: "user-1", name: "Mira" } }],
      total_size: 12, next_page_token: "next-cursor" },
    pagination: { size: 5, number: 2, offset: 5, onPage: onIntent },
    actionsForRow: () => ({ "create-volume": onIntent }),
  });
  assert.match(member, /training-data.*<time datetime="2026-12-10T03:00:00Z">10 Dec, 03:00<\/time>.*Mira.*3 GiB/i);
  assert.match(member, /6–6 of 12/);
  assert.match(member, /aria-label="Page 2"/);
  assert.doesNotMatch(member, /<button(?=[^>]*aria-label="Create volume weekly")[^>]*aria-disabled/);
  assert.match(member, /<button(?=[^>]*aria-label="Delete weekly")[^>]*aria-disabled="true"/);

  const viewer = render({
    page: { items: [{ ...snapshot, name: "checkpoint", volume: { id: "volume-2", name: "archive" },
      space_used_bytes: null }], total_size: 1 },
  });
  assert.match(viewer, /checkpoint.*archive.*1–1 of 1/);
  assert.match(viewer, /class="s6-space">—<\/td>/);
  assert.match(viewer, /<button(?=[^>]*aria-label="Create volume checkpoint")[^>]*aria-disabled="true"/);
  assert.doesNotMatch(viewer, /training-data|Mira|3 GiB/);
});

test("shows owner-provided load failure and an empty result without row actions", () => {
  const page = { items: [], total_size: 0 };
  const failed = render({ page, error: { instruction: "Refresh to retry.", requestId: "s6-test-request" } });
  assert.match(failed, /Could not load snapshots.*Refresh to retry.*s6-test-request/);
  assert.doesNotMatch(failed, /<table/);
  assert.match(render({ page }), /No snapshots found/);
});
