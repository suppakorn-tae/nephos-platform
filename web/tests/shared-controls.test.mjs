// Exercises shared form recovery with deterministic server responses.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createSubmitGuard } from "../components/forms/submit-guard.ts";
import { mapProblem } from "../components/forms/validation.ts";
import { ApiError, createClient } from "../data/client.ts";

// Node loads the data modules directly. Compile JSX for shared control tests using the web toolchain.
await swc.loadBindings();
const jsx = registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { Button } = await import("../components/ui/button.tsx");
const { ConfirmDialog } = await import("../components/ui/confirm-dialog.tsx");
const { FormField } = await import("../components/forms/form-field.tsx");
const { ValidationMessage } = await import("../components/forms/validation-message.tsx");
jsx.deregister();

test("shared form feedback maps every violation and announces only the form alert", async () => {
  const violations = [
    { field: "/interfaces/0/name", message: "Enter a name." },
    { field: "/interfaces/0/name", message: "Use lowercase letters." },
    { field: "/unrendered", message: "Review the selected interfaces." },
    { message: "Review this configuration." },
  ];
  const api = createClient(async () => globalThis.Response.json({
    type: "about:blank", title: "Invalid request", status: 422, code: "INVALID_ARGUMENT",
    detail: "Private diagnostic data",
    violations: violations.map(violation => ({ ...violation, code: "INVALID_ARGUMENT" })),
  }, { status: 422, headers: { "Content-Type": "application/problem+json" } }));
  await assert.rejects(api.login({ username: "demo", password: "synthetic" }), error => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 422);
    assert.deepEqual(error.violations, violations);
    const { fieldErrors, formErrors } = mapProblem(error, ["/interfaces/0/name", "/interfaces/1/name"], "Try again.");
    assert.deepEqual([...fieldErrors], [["/interfaces/0/name", ["Enter a name.", "Use lowercase letters."]]]);
    assert.deepEqual(formErrors, ["Review the selected interfaces.", "Review this configuration."]);

    const field = renderToStaticMarkup(createElement(FormField, {
      id: "first-interface", label: "Interface name", hint: "This name appears in the inventory.",
      messages: fieldErrors.get("/interfaces/0/name"),
      children: props => createElement("input", { ...props, defaultValue: "Draft name" }),
    }));
    assert.match(field, /<label[^>]+for="first-interface"/);
    assert.match(field, /<input[^>]+id="first-interface"[^>]+aria-invalid="true"[^>]+aria-describedby="first-interface-hint first-interface-error"[^>]+value="Draft name"/);
    assert.match(field, /id="first-interface-hint"/);
    assert.match(field, /id="first-interface-error"[^>]*><ul><li>Enter a name\.<\/li><li>Use lowercase letters\.<\/li>/);
    assert.doesNotMatch(field, /role="alert"/);
    const alert = renderToStaticMarkup(createElement(ValidationMessage, { scope: "form", messages: formErrors }));
    assert.match(alert, /role="alert"[^>]*><ul><li>Review the selected interfaces\.<\/li><li>Review this configuration\.<\/li>/);
    assert.doesNotMatch(alert, /Private diagnostic data/);
    return true;
  });
  assert.deepEqual(mapProblem(new ApiError(503), [], "Try again.").formErrors, ["Try again."]);
});

test("Button and the submit handler block reactivation until a failed request settles", async () => {
  let requests = 0;
  const states = [];
  const submit = createSubmitGuard(pending => states.push(pending));
  const response = Promise.withResolvers();
  const failed = submit(() => {
    requests++;
    return response.promise;
  });
  const retry = () => submit(async () => { requests++; });
  const blocked = Button({ children: "Save", type: "submit", pending: true, pendingLabel: "Saving…", onClick: retry });
  assert.equal(blocked.props["aria-busy"], true);
  assert.equal(blocked.props["aria-disabled"], true);
  assert.equal(blocked.props.disabled, undefined);
  let prevented = 0;
  for (const detail of [1, 0]) {
    blocked.props.onClick({ detail, preventDefault: () => { prevented++; } });
  }
  assert.equal(prevented, 2);
  await retry(); // Includes submit events that bypass the button.
  assert.equal(requests, 1);
  const rejection = assert.rejects(failed, { message: "request failed" });
  response.reject(new Error("request failed"));
  await rejection;

  const restored = Button({ children: "Save", type: "submit", pending: false, pendingLabel: "Saving…", onClick: retry });
  assert.equal(restored.props["aria-busy"], undefined);
  assert.equal(restored.props["aria-disabled"], undefined);
  assert.equal(restored.props.children[1].props["aria-hidden"], true);
  await restored.props.onClick({});
  assert.equal(requests, 2);
  assert.deepEqual(states, [true, false, true, false]);
});

test("a closed confirmation renders its trigger and has no submission side effects", () => {
  const unwarrantedCall = () => assert.fail("Rendering a confirmation must not perform an action");
  const markup = renderToStaticMarkup(createElement(ConfirmDialog, {
    trigger: createElement(Button, null, "Remove interface"),
    open: false, onOpenChange: unwarrantedCall,
    title: "Remove tenant uplink?", description: "Traffic through this interface will stop.",
    confirmLabel: "Remove", pendingLabel: "Removing…", destructive: true,
    onConfirm: unwarrantedCall, onConfirmError: unwarrantedCall,
  }));
  assert.match(markup, /aria-haspopup="dialog"/);
  assert.match(markup, /aria-expanded="false"/);
  assert.match(markup, /Remove interface/);
  assert.doesNotMatch(markup, /role="alertdialog"/);
});
