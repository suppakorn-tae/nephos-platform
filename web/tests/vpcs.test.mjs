// Checks U19-N1's server-rendered output for two scopes and recovery states.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { compileFunction } from "node:vm";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: `
      import { renderToStaticMarkup } from "react-dom/server";
      import { VpcsView } from "./app/project/vpcs/vpcs-view";
      export { allColumns, datasets } from "./tests/fixtures/vpcs";
      export const render = props => renderToStaticMarkup(<VpcsView {...props} />);
    `,
    loader: "tsx",
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
  },
  bundle: true, format: "cjs", platform: "node", jsx: "automatic", write: false, loader: { ".css": "empty" },
});
const fixture = { exports: {} };
compileFunction(outputFiles[0].text, ["module", "require"])(fixture, createRequire(import.meta.url));
const { render, datasets, allColumns } = fixture.exports;

function renderList(data, overrides = {}) {
  const callback = () => assert.fail("Rendering invoked an owner callback");
  return render({ projectName: data.projectName, state: {
    kind: "ready",
    rows: data.rows.map(row => ({ ...row, onOpen: callback, actions: {
      subnets: callback,
      ...(data.member && !row.sharedIntoScope ? { rename: callback, share: callback, reviewDelete: callback } : {}),
    } })),
    filters: { query: "", status: "" }, sort: "descending", visibleColumns: allColumns,
    cursor: { number: 1, first: 1, last: data.rows.length, size: data.size, sizes: [2, 25] },
    total: data.rows.length, selectedId: data.rows[0].id,
    onCreate: data.member ? callback : undefined, onRefresh: callback,
    ...overrides,
  } });
}

test("N1 renders the owner's VPC rows, permissions and known values", () => {
  const member = renderList(datasets.reference);
  for (const value of ["Create VPC", "Filter by name or range", "Choose columns", "192.168.50.0/24",
    "Shared to ml", "course-sen201", "lab-legacy is in conflict.", "Details for lab-legacy",
    "View subnets for dns-shared", "Rename train-net", "Share train-net", "Actions for train-net",
    "Delete VPC", "1–4 of 4", 'aria-sort="descending"', 'aria-current="true"']) {
    assert.ok(member.includes(value), value);
  }
  assert.doesNotMatch(member, /Actions for dns-shared|Rename dns-shared|Share dns-shared/);

  const viewer = renderList(datasets.alternate, { total: undefined });
  assert.match(viewer, /edge-observability/);
  assert.match(viewer, /172\.26\.128\.0\/17/);
  assert.match(viewer, /Record only/);
  assert.match(viewer, /Unavailable/);
  assert.doesNotMatch(viewer, /Create VPC|Rename |Share |Delete VPC|lab-legacy| of 3/);
});

test("N1 distinguishes missing access, read errors and a stale deletion", () => {
  const renderState = state => render({ projectName: "test-project", state });
  const denied = renderState({ kind: "denied", instruction: "Access was removed.", exit: { label: "Back to project" } });
  assert.match(denied, /Access was removed./);
  assert.match(denied, /Back to project/);
  assert.doesNotMatch(denied, /Filter by name or range|Create VPC/);

  assert.match(renderState({ kind: "loading" }), /Loading VPCs/);
  assert.match(renderState({ kind: "error", instruction: "Try again.", requestId: "test-read" }), /test-read/);
  assert.match(renderList(datasets.reference, { rows: [], total: 0 }), /No VPCs in this project/);

  const stale = renderList(datasets.reference, { staleDelete: { id: "vpc-legacy", name: "lab-legacy" } });
  assert.match(stale, /Refresh and review/);
  assert.doesNotMatch(stale, /Actions for lab-legacy/);
  assert.match(stale, /Actions for train-net/);
});
