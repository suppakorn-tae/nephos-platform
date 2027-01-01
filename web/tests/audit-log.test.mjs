// Checks U41-A22, U41-A72 and U41-O9 read states and owner projections without an API.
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
      import { AuditLog } from "./app/admin/audit/audit-log";
      import { ClusterAuditEvent } from "./app/admin/audit/cluster-audit-event";
      import { ProjectActivity } from "./app/admin/audit/project-activity";
      const unexpected = () => { throw new Error("Audit view emitted a callback during render"); };
      export function renderEvent(read) {
        return renderToStaticMarkup(<ClusterAuditEvent read={read} onClose={unexpected} />);
      }
      export function renderActivity(read, alternate = false) {
        return renderToStaticMarkup(<ProjectActivity project={{ name: alternate ? "Research" : "ml", href: "/ml/" }}
          auditHref="/ml/audit/" read={read} filters={{ q: "", actor: "", action: "",
            range: alternate ? { preset: "custom", label: "Deployment window" } : { preset: "7d" }
          }} actors={[]} timeZone="UTC" order="descending"
          pagination={{ number: 1, offset: 0, pageSize: 25, pageSizes: [25] }} selectedId={41}
          onSelect={alternate ? undefined : unexpected} onRetry={unexpected}
          onPresetChange={alternate ? undefined : unexpected} />);
      }
      export function render(read, alternate = false) {
        return renderToStaticMarkup(<AuditLog read={read}
          filters={alternate ? { q: "changed", actor: "", project: "" } : {
            q: "", actor: "", project: "", range: { label: "Last 7 days", since: "2026-12-15T00:00:00Z" },
          }} actors={[]} projects={[]} timeZone={alternate ? "UTC" : "+07:00"}
          order={alternate ? "ascending" : "descending"}
          pagination={alternate ? { number: 2, offset: 5, pageSize: 5, pageSizes: [5], previous: {} } :
            { number: 1, offset: 0, pageSize: 25, pageSizes: [25] }}
          hiddenColumns={alternate ? ["project"] : []} selectedId={41}
          onPageChange={unexpected} onPageSizeChange={unexpected} onFiltersChange={unexpected}
          onSelect={alternate ? undefined : unexpected} onRetry={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, renderEvent, renderActivity } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const ready = (items, fields = {}) => ({ kind: "ready", page: { items, total_size: items.length, ...fields } });
// The When column labels days relative to the render clock in the row's timeZone, so the
// fixture anchors to the current instant instead of a fixed date (the ssh-keys.test.mjs
// pattern: "now" keeps the same-day label at any wall-clock time).
const nodeEvent = {
  id: 41, at: new Date().toISOString(), actor: { kind: "strata", name: "Strata" },
  action: "update", resource_type: "node", resource_id: "node-id", resource_name: "avocet",
  summary: "Rejoined as a voter", detail: { private: "must-not-render" },
};

test("A22 renders authorized rows, filters, selected ID and cursor metadata from props", () => {
  const reference = render(ready([nodeEvent]));
  assert.match(reference, /When \(UTC\+7\).*Today, \d{2}:\d{2}.*Strata.*Changed.*Node avocet.*Rejoined as a voter/);
  assert.match(reference, /aria-current="true".*Node avocet/);
  assert.match(reference, /Remove time filter: Last 7 days/);
  assert.match(reference, /1–1 of 1/);
  assert.doesNotMatch(reference, /must-not-render/);

  const alternate = render(ready([{
    ...nodeEvent, id: 42, actor: { kind: "account", name: "Sam" },
    action: "delete", resource_type: "orb", resource_name: "saturn", project_id: "project-id",
    projectName: "Research", summary: "Removed the temporary Orb",
  }], { total_size: 7, next_page_token: "opaque-next" }), true);
  assert.match(alternate, /aria-sort="ascending">When \(UTC\).*Sam.*Removed.*Orb saturn.*6–6 of 7/);
  assert.match(alternate, /<button (?:(?!disabled)[^>])*aria-label="Next page"(?:(?!disabled)[^>])*>/);
  assert.doesNotMatch(alternate, /Last 7 days|Strata|Research|data-selected=|aria-current="true"/);
});

test("A22 labels same-day and previous-day rows against the render clock", () => {
  // One hour before the +07:00 zone's current day starts always falls on the previous
  // calendar day there, at any wall-clock time (dashboard.test.mjs anchors local
  // midnight the same way). 23:00 the day before keeps the rendered time deterministic.
  const [year, month, day] = new Intl.DateTimeFormat("en-CA",
    { timeZone: "+07:00", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date()).split("-").map(Number);
  const yesterday = new Date(Date.UTC(year, month - 1, day, -8)).toISOString();
  const markup = render(ready([nodeEvent, {
    ...nodeEvent, id: 43, at: yesterday, actor: { kind: "account", name: "Mai" },
    action: "create", resource_type: "orb", resource_id: "orb-ci-2", resource_name: "ci-2",
    summary: "n1.medium on forge-2",
  }]));
  assert.match(markup, /Today, \d{2}:\d{2}.*Strata.*Changed.*Node avocet/);
  assert.match(markup, /Yesterday, 23:00.*Mai.*Created.*Orb ci-2/);
});

test("A22 reports pending, empty, retryable failure and access denial", () => {
  assert.match(render({ kind: "loading" }), /role="status">Loading audit events/);
  assert.match(render(ready([])), /No audit events match these filters/);
  const failed = render({ kind: "error", requestId: "request-failed" });
  assert.match(failed, /role="alert".*request-failed.*Retry/);
  const denied = render({ kind: "denied", requestId: "request-denied" });
  assert.match(denied, /role="alert".*administrator access.*request-denied/);
  assert.doesNotMatch(denied, /Retry|Filter by resource or detail|<table/);
});

test("A72 renders the selected event and approved details", () => {
  const markup = renderEvent({
    kind: "ready", event: nodeEvent, category: "Node settings",
    fields: [{ label: "Membership", value: "Voter" }],
    nextStep: "Check quorum on the cluster overview.",
  });
  assert.match(markup, /<dialog .*Cluster audit event.*Node settings/);
  assert.match(markup, /<dt>Action<\/dt>.*Rejoined as a voter.*<dt>Resource<\/dt><dd>avocet<\/dd>.*<dt>Actor<\/dt><dd>Strata<\/dd>/);
  assert.match(markup, /<dt>Membership<\/dt><dd>Voter<\/dd>.*Next step.*Check quorum on the cluster overview/);
  assert.match(markup, /aria-label="Close cluster audit event"/);
  assert.doesNotMatch(markup, /must-not-render/);

  const alternate = renderEvent({
    kind: "ready", event: { ...nodeEvent, actor: { name: "Sam" }, resource_name: null, resource_id: "other-node" },
    actionLabel: "Removed voter",
  });
  assert.match(alternate, /Removed voter.*other-node.*Sam/);
  assert.doesNotMatch(alternate, /Strata|Next step|Membership/);
});

test("A72 keeps the exit available when the event read fails or access is denied", () => {
  const failed = renderEvent({ kind: "error", requestId: "event-read-failed" });
  assert.match(failed, /role="alert".*Could not load audit event.*event-read-failed/);
  assert.match(failed, />Close<\/span>/);
  const denied = renderEvent({ kind: "denied" });
  assert.match(denied, /role="alert".*You need cluster administrator access to view this event/);
  assert.doesNotMatch(denied, /<dl|Next step/);
});

test("U41-O9 uses the owner's range, row selection and permissions", () => {
  const markup = renderActivity(ready([nodeEvent]));
  assert.match(markup, /Event history.*what in ml.*Activity.*\(1\)/);
  assert.match(markup, /aria-label="Time range: Last 7 days"/);
  assert.match(markup, /aria-current="true".*Node avocet/);
  assert.doesNotMatch(markup, />Project<|must-not-render/);

  const alternate = renderActivity(ready([{
    ...nodeEvent, id: 42, action: "delete", label: "Archived Orb",
  }]), true);
  assert.match(alternate, /what in Research.*Time range: Deployment window.*Deleted.*Archived Orb/);
  assert.doesNotMatch(alternate, /data-selected=|Last 7 days|Node avocet/);
});

test("U41-O9 renders retryable failure and withholds rows and controls when denied", () => {
  const failure = renderActivity({ kind: "error", requestId: "activity-failed" });
  assert.match(failure, /role="alert".*activity-failed.*Retry/);
  const denied = renderActivity({ kind: "denied", requestId: "activity-denied" });
  assert.match(denied, /role="alert".*view audit events in this project.*activity-denied/);
  assert.doesNotMatch(denied, /Retry|Time range|<table/);
});
