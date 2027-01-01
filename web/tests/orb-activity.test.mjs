// Checks that the C24 panel renders owner-supplied read states without emitting intents.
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
      import { OrbActivity } from "./app/project/orbs/orb-activity";
      const unexpected = () => { throw new Error("Unexpected C24 callback during render"); };
      export function render(read, q = "") {
        return renderToStaticMarkup(<OrbActivity target={{ project: "ops", orb: "edge-cache" }}
          read={read} filters={{ q }} timeZone="UTC" order="descending"
          pagination={{ number: 1, offset: 0, size: 25, sizes: [25] }}
          onFiltersChange={unexpected} onExport={unexpected} onRetry={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

test("C24 renders summaries and excludes unstructured detail", () => {
  const markup = render({ kind: "ready", page: { total_size: 1, items: [{
    id: 9, at: "2026-11-25T21:45:00Z", actor: { kind: "iam", name: "ops-bot" }, action: "update",
    summary: "Maintenance changed the network for edge-cache", detail: { token: "fixture-do-not-display" },
  }] } });
  assert.match(markup, /Activity .*\(1\).*When \(UTC\).*25 Nov, 21:45.*ops-bot.*Changed.*Maintenance changed the network/);
  assert.doesNotMatch(markup, /fixture-do-not-display/);
});

test("C24 distinguishes pending, filtered empty, retryable failure and access denial", () => {
  assert.match(render({ kind: "loading" }), /Loading activity/);
  assert.match(render({ kind: "ready", page: { total_size: 0, items: [] } }, "network"), /No activity matches these filters/);
  assert.match(render({ kind: "error", requestId: "request-failed" }), /role="alert".*request-failed.*Retry/);
  const denied = render({ kind: "denied", requestId: "request-denied" });
  assert.match(denied, /role="alert".*permission.*request-denied/);
  assert.doesNotMatch(denied, /Retry|Filter activity|Export activity|<table/);
});
