// Checks U41-O26 read states and the owner projection without a browser or API.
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
      import { AuditEventDetails } from "./app/admin/audit/audit-event-details";
      const unexpected = () => { throw new Error("O26 emitted a callback during render"); };
      export function render(read) {
        return renderToStaticMarkup(<AuditEventDetails read={read} onClose={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const event = {
  id: 6, at: new Date().toISOString(), actor: { kind: "account", name: "Tae" },
  action: "create", resource_type: "snapshot", resource_id: "snapshot-before-upgrade",
  resource_name: "before-upgrade", summary: "Of dev-1-root and dev-1-data",
  detail: { private: "must-not-render" },
};

test("O26 renders the selected event and the approved owner fields", () => {
  const markup = render({
    kind: "ready", event, project: "ml",
    eventLabel: "Snapshot created", resourceLabel: "dev-1",
    fields: [{ label: "Snapshot", value: "before-upgrade" }, { label: "Result", value: "Succeeded" }],
    nextStep: "Use the resource name and event time to find related activity on the Orb.",
  });
  assert.match(markup, /<dialog .*Audit event details.*Project ml/);
  assert.match(markup, /<dt>Event<\/dt><dd><strong>Snapshot created<\/strong><\/dd>.*<dt>Actor<\/dt><dd>Tae<\/dd>.*<dt>Resource<\/dt><dd>dev-1<\/dd>.*<dt>Snapshot<\/dt><dd>before-upgrade<\/dd>.*<dt>Result<\/dt><dd>Succeeded<\/dd>/);
  assert.match(markup, /Next step.*Use the resource name and event time to find related activity on the Orb\./);
  assert.match(markup, /aria-label="Close audit event details"/);
  assert.doesNotMatch(markup, /must-not-render/);
});

test("O26 follows changed inputs: another project, actor and resource without extra fields", () => {
  const markup = render({
    kind: "ready", project: "Research",
    event: { ...event, actor: { kind: "account", name: "Casey" }, resource_name: "web-0",
      summary: "Root disk deleted with it" },
  });
  assert.match(markup, /<dt>Event<\/dt><dd><strong>Root disk deleted with it<\/strong><\/dd>.*<dt>Actor<\/dt><dd>Casey<\/dd>.*<dt>Resource<\/dt><dd>web-0<\/dd>/);
  assert.doesNotMatch(markup, /Snapshot<\/dt>|Result<\/dt>|Next step|dev-1|before-upgrade/);

  // Without an owner projection the summary and raw resource name stand in, and a missing
  // project keeps the subtitle out instead of inventing one.
  const bare = render({ kind: "ready", event: { ...event, resource_name: null, resource_id: "snap-x" } });
  assert.match(bare, /<dt>Resource<\/dt><dd>snap-x<\/dd>/);
  assert.doesNotMatch(bare, /Project |<strong>Snapshot created/);
});

test("O26 keeps the exit available when the event read fails or access is denied", () => {
  const failed = render({ kind: "error", requestId: "event-read-failed" });
  assert.match(failed, /role="alert".*Could not load audit event.*event-read-failed/);
  assert.match(failed, />Close<\/span>/);
  const denied = render({ kind: "denied" });
  assert.match(denied, /role="alert".*You don’t have permission to view audit events in this project/);
  assert.doesNotMatch(denied, /<dl|Next step/);
});
