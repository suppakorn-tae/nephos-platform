// Exercises the G16 Add SSH key drawer rendering with typed fixtures and inert callbacks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Node loads the data modules directly. Compile JSX for screen tests using the web toolchain.
await swc.loadBindings();
const jsx = registerHooks({
  // The shell reuses ProjectScope, which reads Next router state; the markup test stubs it.
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/navigation") return { url: "stub:next-navigation", shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "stub:next-navigation") {
      return { format: "module", source: "export function useSearchParams() { return new URLSearchParams(); }\nexport function usePathname() { return \"/account/ssh-keys/\"; }\n", shortCircuit: true };
    }
    // The screen imports its stylesheet; the markup test only needs the module graph.
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { AddSshKeyView, validateSshKeyDraft, sshKeyHint } = await import(
  "../app/account/ssh-keys/add-ssh-key-view.tsx"
);
jsx.deregister();

const inert = () => assert.fail("Rendering G16 must not perform an action");

function render(props = {}) {
  return renderToStaticMarkup(createElement(AddSshKeyView, {
    onClose: inert, onSubmit: inert, ...props,
  }));
}

test("the drawer renders the form, helper copy, callout and footer actions", () => {
  const markup = render();
  assert.match(markup, /role="dialog"[^>]*aria-modal="true"/);
  assert.match(markup, /<h2[^>]*>Add SSH key<\/h2>/);
  assert.match(markup, /It(?:&#x27;|')s saved to your account and offered in Create Orb\./);
  assert.match(markup, /for="ssh-key-add-name"[^>]*>Name<\/label>/);
  assert.match(markup, /for="ssh-key-add-public-key"[^>]*>Public key<\/label>/);
  assert.match(markup, /id="ssh-key-add-name"[^>]*value=""/);
  assert.match(markup, /<textarea[^>]*id="ssh-key-add-public-key"[^>]*rows="6"/);
  assert.match(markup, new RegExp(sshKeyHint.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(markup, /Need a key for one Orb only\?/);
  assert.match(markup, /Add it in Create Orb instead; it isn(?:&#x27;|')t saved here\./);
  assert.match(markup, /<span class="button-label">Cancel<\/span>/);
  assert.match(markup, /data-variant="primary"[^>]*><span class="button-label">Add key<\/span>/);
  // Nothing is validated before the first edit, so no error announcement exists yet.
  assert.doesNotMatch(markup, /validation-message/);
});

test("server violations route beside their field and the form alert stays separate", () => {
  const markup = render({
    failure: {
      messages: ["The SSH key could not be saved."],
      fields: { public_key: ["This public key is already saved to your account."] },
    },
  });
  assert.match(markup, /role="alert"[^>]*>[\s\S]*The SSH key could not be saved\./);
  assert.match(markup, /<textarea[^>]*aria-invalid="true"/);
  assert.match(markup, /This public key is already saved to your account\./);
  // The name field carries no violation in this fixture, so it stays valid.
  assert.doesNotMatch(markup, /<input[^>]*aria-invalid="true"/);
});

test("a form-only refusal keeps the draft controls and shows one announcement", () => {
  const markup = render({ failure: { messages: ["Nephos rejected the SSH key request."] } });
  assert.match(markup, /role="alert"[^>]*>[\s\S]*Nephos rejected the SSH key request\./);
  assert.doesNotMatch(markup, /aria-invalid="true"/);
  assert.match(markup, /<span class="button-label">Add key<\/span>/);
});

test("pending keeps the drawer open with a busy Add key and inert Cancel", () => {
  const markup = render({ pending: true });
  assert.match(markup, /aria-busy="true"/);
  assert.match(markup, /Adding…/);
  assert.match(markup, /<button[^>]*aria-disabled="true"[^>]*>[\s\S]*Cancel/);
  assert.match(markup, /<button(?=[^>]*class="dashboard-button ssh-keys-drawer-close")(?=[^>]*aria-label="Close")[^>]* disabled/);
});

test("validateSshKeyDraft follows its inputs across the three supported families", () => {
  assert.deepEqual(validateSshKeyDraft({ name: "tablet", public_key: "ssh-ed25519 AAAAC3Nza tae@tablet" }), {});
  assert.deepEqual(validateSshKeyDraft({ name: "ci-bot", public_key: "ssh-rsa AAAAB3NzaC1yc2E ci-bot" }), {});
  assert.deepEqual(
    validateSshKeyDraft({ name: "backup", public_key: "ecdsa-sha2-nistp256 AAAAE2VjZHNh backup" }), {},
  );
  assert.match(validateSshKeyDraft({ name: "", public_key: "ssh-ed25519 AAAAC3Nza" }).name[0],
    /Enter a name for the key\./);
  assert.match(validateSshKeyDraft({ name: "  ", public_key: "ssh-rsa AAAAB3" }).name[0],
    /Enter a name for the key\./);
  assert.match(validateSshKeyDraft({ name: "tablet", public_key: "   " }).public_key[0], /Paste the public key\./);
  assert.match(validateSshKeyDraft({ name: "tablet", public_key: "ssh-dss AAAAB3NzaC1kc3" }).public_key[0],
    /must start with ssh-ed25519, ssh-rsa or ecdsa-sha2\./);
  assert.match(validateSshKeyDraft({ name: "tablet", public_key: "AAAAB3NzaC1yc2E" }).public_key[0],
    /must start with ssh-ed25519, ssh-rsa or ecdsa-sha2\./);
});
