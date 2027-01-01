// Checks G10's shell entry and owner-supplied results without a browser or API.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    loader: "tsx",
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    contents: `
      import { renderToStaticMarkup } from "react-dom/server.edge";
      import { GlobalSearch } from "./app/account/global-search";
      import { AppShell } from "./components/app-shell";
      const unexpected = () => { throw new Error("G10 emitted an intent while rendering"); };
      export function render({ allowSearchAll, ...props }) {
        return renderToStaticMarkup(<AppShell search={<GlobalSearch {...props}
          onQueryChange={unexpected} onOpenResult={unexpected} onRetry={unexpected}
          onSearchAll={allowSearchAll ? unexpected : undefined} />} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const east = { id: "east-id", name: "Central" };
const west = { id: "west-id", name: "Central" };
const hits = [
  { key: "remote", type: "orb", name: "edge-relay", project: west, canOpen: true },
  { key: "local", type: "volume", name: "edge-data", project: east, subtitle: "12 GiB", canOpen: true },
  { key: "chart", type: "chart", name: "edge CPU", project: east, canOpen: true },
];

test("G10 mounts a collapsed shell entry and groups results by scope identity", () => {
  const markup = render({ project: east, query: "edge", read: { kind: "ready", results: hits }, allowSearchAll: true });
  assert.match(markup, /data-slot="search".*aria-keyshortcuts="\/".*aria-expanded="false"/);
  assert.match(markup, /Resources in Central.*edge-data.*12 GiB.*Charts.*edge CPU.*In other projects.*edge-relay/);
  assert.match(markup, /Search all results for “edge”/);

  const results = hits.map(hit => ({ ...hit, canOpen: hit.key !== "chart" }));
  const changed = render({ project: west, query: "edge", read: { kind: "ready", results } });
  assert.match(changed, /Resources in Central.*edge-relay.*In other projects.*edge-data/);
  assert.doesNotMatch(changed, /edge CPU|Search all results/);
});

test("G10 renders pending, denied and retryable reads without advertising a stale command", () => {
  const props = { query: "edge", allowSearchAll: true };
  assert.match(render({ ...props, read: { kind: "loading" } }), /Searching…/);
  const denied = render({ ...props, read: { kind: "denied", requestId: "denied-42" } });
  assert.match(denied, /role="alert".*Search access unavailable.*denied-42/);
  assert.doesNotMatch(denied, /Retry|Search all results|role="option"/);
  const failed = render({ ...props, read: { kind: "error", requestId: "failed-17" } });
  assert.match(failed, /role="alert".*failed-17.*Retry/);
});
