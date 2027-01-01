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
      import { OrbActivity, pageGuard, whenLabel } from "./app/project/orbs/orb-activity";
      const unexpected = () => { throw new Error("Unexpected C24 callback during render"); };
      export function render(read, q = "") {
        return renderToStaticMarkup(<OrbActivity target={{ project: "ops", orb: "edge-cache" }}
          read={read} filters={{ q }} timeZone="UTC" order="descending"
          pagination={{ number: 1, offset: 0, size: 25, sizes: [25] }}
          onFiltersChange={unexpected} onExport={unexpected} onRetry={unexpected} />);
      }
      export { whenLabel, pageGuard };
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, whenLabel, pageGuard } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

test("C24 renders summaries and excludes unstructured detail", () => {
  const markup = render({ kind: "ready", page: { total_size: 1, items: [{
    id: 9, at: "2026-11-25T21:45:00Z", actor: { kind: "iam", name: "ops-bot" }, action: "update",
    summary: "Maintenance changed the network for edge-cache", detail: { token: "fixture-do-not-display" },
  }] } });
  assert.match(markup, /Activity .*\(1\).*When \(UTC\).*25 Nov, 21:45.*ops-bot.*Changed.*Maintenance changed the network/);
  assert.doesNotMatch(markup, /fixture-do-not-display/);
});

test("C24 renders Today labels against the render clock", () => {
  // The When column labels days relative to the render clock in the row's timeZone (A22 pattern),
  // so the fixture anchors to the current instant instead of a fixed date.
  const markup = render({ kind: "ready", page: { total_size: 1, items: [{
    id: 10, at: new Date().toISOString(), actor: { kind: "account", name: "Tae" },
    action: "update", summary: "Took before-upgrade of root and dev-1-data",
  }] } });
  assert.match(markup, /Today, \d{2}:\d{2}.*Tae.*Changed/);
});

test("C24 whenLabel marks same-day and previous-day rows in the display zone", () => {
  const absolute = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  // 00:15Z is 07:15 on 4 Dec at +07:00, so the +07:00 today is 2026-12-04.
  const now = new Date("2026-12-04T00:15:00Z");
  // Timezone boundary: 17:30Z is already 00:30 on 4 Dec at +07:00 ("Today" there, and the UTC
  // day is still 3 Dec), while 16:00Z lands on 3 Dec 23:00 at +07:00 ("Yesterday" there).
  assert.equal(whenLabel("2026-12-03T17:30:00Z", now, "+07:00", absolute), "Today, 00:30");
  assert.equal(whenLabel("2026-12-03T16:00:00Z", now, "+07:00", absolute), "Yesterday, 23:00");
  // The same instant keeps an absolute-style relative label when the column displays UTC.
  assert.equal(whenLabel("2026-12-03T17:30:00Z", now, "UTC", absolute), "Yesterday, 17:30");
  // Civil day arithmetic crosses the year boundary: 1 Jan at +07:00 makes 31 Dec "Yesterday".
  assert.equal(whenLabel("2026-12-31T16:30:00Z", new Date("2026-12-31T18:00:00Z"), "+07:00", absolute),
    "Yesterday, 23:30");
  // Older rows keep the absolute label.
  assert.equal(whenLabel("2026-11-25T21:45:00Z", now, "UTC", absolute), "25 Nov, 21:45");
});

test("C24 pageGuard emits page intents only when the cursor exists", () => {
  const emitted = [];
  pageGuard(undefined, token => emitted.push(token));
  assert.deepEqual(emitted, [], "a tokenless cursor must not emit");
  pageGuard("opaque-next", token => emitted.push(token));
  assert.deepEqual(emitted, ["opaque-next"]);
});

test("C24 distinguishes pending, filtered empty, retryable failure and access denial", () => {
  assert.match(render({ kind: "loading" }), /Loading activity/);
  assert.match(render({ kind: "ready", page: { total_size: 0, items: [] } }, "network"), /No activity matches these filters/);
  assert.match(render({ kind: "error", requestId: "request-failed" }), /role="alert".*request-failed.*Retry/);
  const denied = render({ kind: "denied", requestId: "request-denied" });
  assert.match(denied, /role="alert".*permission.*request-denied/);
  assert.doesNotMatch(denied, /Retry|Filter activity|Export activity|<table/);
});
