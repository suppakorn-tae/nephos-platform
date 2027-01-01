// U37-O2 renders the owner's descriptor catalog and never emits during render.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    loader: "tsx",
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    contents: `
      import { renderToStaticMarkup } from "react-dom/server.edge";
      import { PickAMetric } from "./app/project/monitoring/pick-a-metric";
      const unexpected = () => { throw new Error("O2 emitted a callback during render"); };
      export const render = overrides => renderToStaticMarkup(<PickAMetric
        catalog={{ kind: "ready", descriptors }} selection={undefined}
        onApply={unexpected} onClose={unexpected} onRetry={unexpected} {...overrides} />);
      export const descriptors = [
        { name: "orb.cpu.utilization", resourceType: "orb", category: "cpu", title: "CPU utilization",
          unit: "%", kind: "gauge", description: "% of vCPU" },
        { name: "orb.cpu.time", resourceType: "orb", category: "cpu", title: "CPU time",
          unit: "vCPU-seconds per second", kind: "rate", description: "vCPU-seconds per second" },
        { name: "orb.cpu.steal", resourceType: "orb", category: "cpu", title: "CPU steal",
          unit: "%", kind: "gauge", description: "% waiting for the host" },
        { name: "orb.memory.used", resourceType: "orb", category: "memory", title: "Memory used",
          unit: "MiB", kind: "gauge", description: "Memory in use" },
        { name: "orb.disk.read.ops", resourceType: "orb", category: "disk", title: "Disk read operations",
          unit: "ops/s", kind: "rate" },
        { name: "orb.network.rx", resourceType: "orb", category: "network", title: "Network received",
          unit: "Mbit/s", kind: "rate" },
        { name: "volume.space.used", resourceType: "volume", category: "disk", title: "Volume space used",
          unit: "MiB", kind: "gauge" },
        { name: "node.cpu.utilization", resourceType: "node", category: "cpu", title: "Node CPU utilization",
          unit: "%", kind: "gauge" },
        { name: "node.uptime", resourceType: "node", category: "uptime", title: "Node uptime",
          unit: "s", kind: "counter", description: "Time since the node started" },
        { name: "project.disk.used", resourceType: "project", category: "disk", title: "Project disk used",
          unit: "MiB", kind: "gauge" },
      ];
      export const alternateDescriptors = [
        { name: "volume.disk.ops", resourceType: "volume", category: "disk", title: "Volume disk operations",
          unit: "ops/s", kind: "rate", description: "Reads and writes per second" },
        { name: "volume.disk.errors", resourceType: "volume", category: "disk", title: "Volume disk errors",
          unit: "errors/s", kind: "rate", description: "Failed operations per second", stored: false },
        { name: "node.uptime", resourceType: "node", category: "uptime", title: "Uptime",
          unit: "s", kind: "counter" },
      ];
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, alternateDescriptors } =
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const buttons = html => html.match(/<button\b[\s\S]*?<\/button>/g) ?? [];
const text = markup => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const pressed = html => buttons(html).filter(button => button.includes('aria-pressed="true"')).map(text);
const apply = html => buttons(html).find(button => button.includes("Apply</span>"));

test("O2 renders the reference columns from the owner's descriptors without emitting", () => {
  const html = render();
  for (const label of ["Pick a metric", "Search metrics", "Active only", "Resource", "Category", "Metric",
    "Orb", "Volume", "Node", "Project", "CPU", "Memory", "Disk", "Network",
    "CPU utilization", "% of vCPU", "CPU time", "CPU steal", "% waiting for the host", "Cancel", "Apply"]) {
    assert.ok(html.includes(label), label);
  }
  assert.match(html, /aria-checked="true"/);
  assert.ok(!apply(html).includes("aria-disabled"), "Apply is enabled for the resolved metric");
  assert.deepEqual(pressed(html), ["Orb", "CPU", "CPU utilization % of vCPU"]);
});

test("O2 preselects the parent's selection", () => {
  const html = render({ selection: { resourceType: "volume", category: "disk", metric: "volume.space.used" } });
  assert.deepEqual(pressed(html), ["Volume", "Disk", "Volume space used"]);
});

test("O2 follows changed descriptors and hides inactive metrics while Active only is on", () => {
  const html = render({ catalog: { kind: "ready", descriptors: alternateDescriptors } });
  assert.ok(html.includes("Volume disk operations"));
  assert.ok(!html.includes("Volume disk errors"), "stored:false is hidden by default");
  assert.ok(!html.includes("Project"), "the resource column follows the catalog");
  assert.deepEqual(pressed(html), ["Volume", "Disk", "Volume disk operations Reads and writes per second"]);
});

test("O2 renders a failed descriptor read with retry and no actions", () => {
  const html = render({
    catalog: { kind: "error", instruction: "The descriptor read timed out.", requestId: "metrics-77" },
  });
  assert.ok(html.includes("Couldn’t load metrics."));
  assert.ok(html.includes("The descriptor read timed out."));
  assert.ok(html.includes("metrics-77"));
  assert.ok(html.includes("Retry"));
  assert.ok(!html.includes("Active only"));
  assert.equal(apply(html), undefined, "the failure branch renders no footer actions");
});

test("O2 reports an empty catalog and disables Apply", () => {
  const html = render({ catalog: { kind: "ready", descriptors: [] } });
  assert.ok(html.includes("No metrics are available."));
  assert.ok(apply(html).includes('aria-disabled="true"'));
});
