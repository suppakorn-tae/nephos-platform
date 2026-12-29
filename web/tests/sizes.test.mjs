// Verifies size drafts, API units and conditional patches.
import { Buffer } from "node:buffer";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
const result = await build({ entryPoints: ["app/admin/sizes/use-sizes.ts"], bundle: true, platform: "node", format: "esm", write: false });
const { draftOf, makeCreateAttempt, makePatch, parseVcpu, validate } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
const size = { series: "c2", name: "tiny", millivcpu: 250, ram_mib: 512 };
test("conditional patches contain only changed numbers", () => {
  assert.deepEqual(makePatch(size, draftOf(size)), {});
  assert.deepEqual(makePatch(size, { ...draftOf(size), ram_mib: "1024" }), { ram_mib: 1024 });
});
test("create validates names and integer bounds", () => {
  assert.deepEqual(validate(draftOf(size), true), {});
  assert.deepEqual(Object.keys(validate({ series: "Bad", name: "", millivcpu: "0", ram_mib: "1.5" }, true)), ["series", "name", "millivcpu", "ram_mib"]);
});

test("A57 converts decimal vCPUs to integer millicores without rounding", () => {
  for (const [vcpu, millicpu] of [["0.001", "1"], ["0.375", "375"], ["2.05", "2050"],
    ["4", "4000"], ["4294967.295", "4294967295"]]) {
    assert.equal(parseVcpu(vcpu), millicpu);
    assert.deepEqual(validate({ ...draftOf(size), millivcpu: millicpu }, true), {});
  }
  for (const invalid of ["", "1.0001", "1e3", "-1", "0", "4294967.296"]) {
    assert.ok(validate({ ...draftOf(size), millivcpu: parseVcpu(invalid) }, true).millivcpu);
  }
});

test("create attempts reuse keys for the same serialized values and rotate after edits", () => {
  const draft = { ...draftOf(size), millivcpu: parseVcpu("0.25") };
  const initial = makeCreateAttempt(draft);
  assert.deepEqual(initial.payload, size);
  assert.equal(initial.body, JSON.stringify(size));
  assert.deepEqual(makeCreateAttempt({ ...draft, millivcpu: parseVcpu("0.250"), ram_mib: "0512" }, initial), initial);
  const edited = makeCreateAttempt({ ...draft, ram_mib: "1024" }, initial);
  assert.equal(edited.payload.ram_mib, 1024);
  assert.notEqual(edited.key, initial.key);
  assert.notEqual(makeCreateAttempt(draft).key, initial.key);
});
