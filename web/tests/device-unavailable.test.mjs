import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { outputFiles } = await build({
  entryPoints: ["app/project/devices/device-unavailable.tsx"],
  bundle: true, jsx: "automatic", platform: "node", format: "cjs", packages: "external",
  loader: { ".css": "empty" }, write: false,
});
const module = { exports: {} };
new Function("require", "module", "exports", outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { DeviceUnavailable } = module.exports;
const device = {
  id: "device-1", description: "North accelerator", state: "attached", node_up: true,
  node: { id: "node-1", name: "north" }, attached_to: { id: "orb-1", name: "ingest" },
};
const unexpected = () => assert.fail("Rendering C50 must not dispatch an action");

function render(row, supplementalState = {}) {
  return renderToStaticMarkup(createElement(DeviceUnavailable, {
    device: row, state: { deviceId: device.id, onClose: unexpected, ...supplementalState },
  }));
}

test("C50 explains an attached device using its list data", () => {
  const markup = render(device, { onChooseAnotherDevice: unexpected });
  assert.match(markup, /<dt>Device<\/dt><dd><strong>North accelerator<\/strong>/);
  assert.match(markup, /<dt>Host<\/dt><dd>north/);
  assert.match(markup, /<dt>Assigned to<\/dt><dd>ingest/);
  assert.match(markup, /role="alert".*Device already assigned.*Pick a free device on the target node/);
  assert.match(markup, /data-variant="primary".*Choose another device/);
});

test("C50 keeps last-known metadata for a down node and honors the recovery permission", () => {
  const markup = render({ ...device, node_up: false });
  assert.match(markup, /role="alert".*Node down/);
  assert.match(markup, /<dt>Assigned to<\/dt><dd>ingest/);
  assert.doesNotMatch(markup, /Choose another device|Device already assigned/);
  assert.match(markup, /<span class="button-label">Close<\/span>/);
});

test("C50 shows the owner’s placement rejection and affected resources", () => {
  const markup = render({ ...device, state: "assigned", attached_to: null }, {
    rejection: { title: "Placement refused", detail: "Image and storage are unavailable.", request_id: "req-50",
      affectedResources: [{ kind: "image", name: "kernel-dev" }, { kind: "storage", name: "local-nvme" }] },
  });
  assert.match(markup, /<dt>Assigned to<\/dt><dd>—/);
  assert.match(markup, /<dt>Image<\/dt><dd>kernel-dev/);
  assert.match(markup, /<dt>Storage<\/dt><dd>local-nvme/);
  assert.match(markup, /role="alert".*Placement refused.*Image and storage are unavailable.*<code>req-50<\/code>/);
});

test("C50 handles a removed or now-free device without reusing a stale reason", () => {
  for (const row of [undefined, { ...device, state: "assigned", attached_to: null }]) {
    const markup = render(row, { onChooseAnotherDevice: unexpected });
    assert.match(markup, /role="alert".*Device availability changed/);
    assert.doesNotMatch(markup, /Device already assigned|Choose another device/);
  }
});
