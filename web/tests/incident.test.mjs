// Verifies the O8 component renders current incident props without emitting owner intents.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { compileFunction } from "node:vm";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `
      export { IncidentView } from "../app/project/monitoring/incident";
      export { referenceProps, alternateProps } from "./fixtures/incident";
    `,
    resolveDir: fileURLToPath(new URL(".", import.meta.url)),
  },
  bundle: true, jsx: "automatic", packages: "external", format: "cjs", platform: "node",
  loader: { ".css": "empty" }, write: false,
});
const module = { exports: {} };
compileFunction(bundle.text, ["module", "require"])(module, createRequire(import.meta.url));
const { IncidentView, referenceProps, alternateProps } = module.exports;

function render(props) {
  return renderToStaticMarkup(createElement(IncidentView, {
    ...props, onAction: () => assert.fail("Rendering O8 must not emit an action"),
  }));
}

test("O8 displays the incident, sampled metric, and newest events first", () => {
  const html = render(referenceProps);
  assert.match(html, /train-3 CPU above 80% for 15 min/);
  assert.match(html, /Resolved/);
  assert.match(html, /97% at 12:02/);
  assert.match(html, /Bell, 4 members/);
  assert.match(html, /Alert: 80%/);
  assert.match(html, /Open in Metrics explorer/);
  assert.match(html, /Edit policy/);
  assert.equal(html.match(/data-variant="primary"/g)?.length, 1);
  assert.match(html, /data-variant="primary"[^>]*><span class="button-label">Edit policy</);
  assert.match(html, /class="dashboard-button o8-link"[^>]*><span class="button-label">High CPU</);
  assert.match(html, /aria-label="Expand train-3 · CPU utilization"/);
  assert.match(html, /aria-label="train-3 · CPU utilization options"/);
  assert.match(html, /When \(UTC\+7\) ↓/);
  assert.match(html, /Resolved: CPU below 80% for 5 min[\s\S]*Tae acknowledged[\s\S]*Opened: CPU above 80% since 11:25/);
  assert.doesNotMatch(html, />Acknowledge</);
});

test("O8 follows different values and permissions and omits obsolete reads", () => {
  const html = render(alternateProps);
  assert.match(html, /archive-volume-9/);
  assert.match(html, /Disk space/);
  assert.match(html, /Today, 08:07/);
  assert.match(html, /93/);
  assert.match(html, /No metric samples/);
  assert.match(html, /<dt>Policy<\/dt><dd>Disk space<\/dd>/);
  assert.match(html, /When \(UTC\) ↓/);
  assert.doesNotMatch(html, /train-3|Edit policy|Open in Metrics explorer|>Acknowledge</);
  assert.doesNotMatch(html, /button-label">Disk space|aria-label="Expand|data-variant="primary"/);
  const loading = render({ ...referenceProps, incident: alternateProps.incident });
  assert.match(loading, /Loading incident/);
  assert.doesNotMatch(loading, /train-3|Edit policy/);
});

test("O8 gates the policy link and labels the timeline zone with its UTC offset", () => {
  const closed = render({ ...referenceProps, state: { ...referenceProps.state, canOpenPolicy: false } });
  assert.match(closed, /<dt>Policy<\/dt><dd>High CPU<\/dd>/);
  assert.doesNotMatch(closed, /button-label">High CPU/);
  const utc = render({ ...referenceProps, timeZone: "UTC" });
  assert.match(utc, /When \(UTC\) ↓/);
  assert.doesNotMatch(utc, /Asia\/Bangkok/);
});

test("O8 labels numeric thresholds in the metric's unit", () => {
  const { state } = referenceProps;
  const html = render({ ...referenceProps, state: {
    ...state, chart: { ...state.chart, unit: "IOPS", threshold: 60 },
  } });
  assert.match(html, /Alert: 60 IOPS/);
});
