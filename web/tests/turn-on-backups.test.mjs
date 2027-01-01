// U34-S9 render coverage without a browser or API server.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../app/project/backups/turn-on-backups.tsx", import.meta.url))],
  bundle: true, jsx: "automatic", platform: "node", format: "esm", packages: "external", write: false,
  loader: { ".css": "empty" },
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier, context.parentURL === source ? { ...context, parentURL: import.meta.url } : context);
  },
});
const { TurnOnBackups, nextRunFor } = await import(source);
hooks.deregister();

const inert = () => assert.fail("Rendering S9 must not emit an action");
const orb = { id: "orb-train", name: "train-3" };
const disabled = { workload: orb, enabled: false, etag: '"off-v1"' };
const destinations = [
  { id: "dest-home", name: "Home NAS" },
  { id: "dest-cold", name: "Cold Vault" },
];
const disks = [
  { role: "root", volume: { id: "vol-root", name: "train-3-root" }, size_bytes: 40 * 1024 ** 3 },
  { role: "data", volume: { id: "vol-data", name: "train-data" }, size_bytes: 500 * 1024 ** 3 },
];
const baseDraft = {
  destination_id: "dest-home", mode: "interval", every_n: 1, unit: "day",
  cron_expr: "0 3 * * 1", keep_last: 7, start_now: false,
};
const render = (overrides = {}) => renderToStaticMarkup(createElement(TurnOnBackups, {
  project: "project-ml", orb, policy: disabled, destinations, disks,
  estimated_bytes: 395 * 1024 ** 3, now: "2026-12-15T14:20:00Z", draft: baseDraft,
  returnFocus: { current: null }, onDraftChange: inert, onCancel: inert,
  onSave: inert, ...overrides,
}));

test("S9 renders the owner's draft, disks and the enablement preview", () => {
  const markup = render();
  assert.match(markup, /Turn on backups for train-3/);
  assert.match(markup, /Back up all disks attached to this Orb\./);
  // The destination select follows the approved list by ID and name only.
  assert.match(markup, /data-value="dest-home"/);
  assert.match(markup, /select-value[^>]*>Home NAS/);
  assert.doesNotMatch(markup, /mount|credential|password|secret/i);
  // Interval schedule and its UTC preview from the enablement clock.
  assert.match(markup, /Daily interval/);
  assert.match(markup, /Every 1 day from enablement/);
  assert.match(markup, /data-state="checked"[^>]*id="[^"]*interval"|id="[^"]*interval"[^>]*data-state="checked"/);
  assert.match(markup, /Weekly calendar/);
  assert.match(markup, /Mondays at 03:00 UTC/);
  assert.match(markup, /Wed, 16 Dec 2026 at 14:20 UTC/);
  assert.match(markup, /Estimated until you turn on backups\./);
  // Keep draft with copies unit and retention hint.
  assert.match(markup, /value="7"/);
  assert.match(markup, /copies/);
  assert.match(markup, /Older copies are deleted after a new one finishes\./);
  // All included disks read-only, with the later-attachment explanation.
  assert.match(markup, /Root · train-3-root \(40 GiB\)/);
  assert.match(markup, /Data · train-data \(500 GiB\)/);
  assert.match(markup, /Disks attached later are included in future backups\./);
  // First backup opt-in and the estimate callout.
  assert.match(markup, /Start now/);
  assert.match(markup, /data-state="unchecked"/);
  assert.match(markup, /Queue a backup now and keep the recurring schedule above\./);
  assert.match(markup, /Estimated backup size for the disks above: 395 GiB\./);
  // The estimate callout keeps the shared feedback-alert info-box styling.
  assert.match(markup, /feedback-alert[^"]*s9-turn-on-estimate/);
  assert.match(markup, /One compressed file per disk\. train-3 keeps running\./);
  assert.match(markup, />Cancel</);
  assert.match(markup, />Turn on</);
  assert.doesNotMatch(markup, /aria-disabled="true"[\s\S]{0,200}>Turn on/);
  assert.doesNotMatch(markup, /off-v1/);
});

test("S9 previews the UTC calendar and keeps the schedule stable with Start now", () => {
  const cron = render({ draft: { ...baseDraft, mode: "cron" } });
  assert.match(cron, /Mon, 21 Dec 2026 at 03:00 UTC/);
  assert.match(cron, /id="[^"]*calendar"[^>]*data-state="checked"|data-state="checked"[^>]*id="[^"]*calendar"/);

  const now = render({ draft: { ...baseDraft, start_now: true } });
  assert.match(now, /data-state="checked"[^>]*id="[^"]*start"|id="[^"]*start"[^>]*data-state="checked"/);
  // Start now queues an additional run without shifting the recurring preview.
  assert.match(now, /Wed, 16 Dec 2026 at 14:20 UTC/);

  const weeks = render({ draft: { ...baseDraft, every_n: 2, unit: "week" } });
  assert.match(weeks, /Every 2 weeks from enablement/);
  assert.match(weeks, /Tue, 29 Dec 2026 at 14:20 UTC/);

  const month = render({
    now: "2026-01-31T06:00:00Z",
    draft: { ...baseDraft, unit: "month" },
  });
  // Months clamp to the last day of a shorter month.
  assert.match(month, /Sat, 28 Feb 2026 at 06:00 UTC/);

  const broken = render({ draft: { ...baseDraft, mode: "cron", cron_expr: "not a cron" } });
  assert.match(broken, /Enter a valid schedule to preview the next run\./);
  assert.match(broken, /aria-disabled="true"[\s\S]{0,200}>Turn on/);
});

test("S9 withholds the save from viewers, stale tags and committed policies", () => {
  const viewer = render({ onSave: undefined });
  assert.match(viewer, /You don’t have permission to turn on backups for this Orb\./);
  assert.match(viewer, /aria-disabled="true"[\s\S]{0,200}>Turn on/);

  const weak = render({ policy: { workload: orb, enabled: false, etag: "etag-weak" } });
  assert.match(weak, /Refresh the policy to verify its ETag before turning on backups\./);
  assert.match(weak, /aria-disabled="true"[\s\S]{0,200}>Turn on/);

  const on = render({
    policy: {
      workload: orb, enabled: true, etag: '"on-v1"', mode: "interval", every_n: 1, unit: "day",
      keep_last: 7, enabled_at: "2026-12-01T03:00:00Z", next_run_at: "2026-12-19T03:00:00Z",
    },
  });
  assert.match(on, /Backups are already on for train-3\./);
  assert.match(on, /aria-disabled="true"[\s\S]{0,200}>Turn on/);
});

test("S9 keeps the draft for review after a rejected save", () => {
  const markup = render({
    policy: { workload: orb, enabled: false, etag: '"off-v2"' },
    draft: { ...baseDraft, keep_last: 9, start_now: true },
    failure: { message: "The policy changed since this draft opened.", requestId: "s9-412" },
  });
  assert.match(markup, /Could not turn on backups/);
  assert.match(markup, /The policy changed since this draft opened\./);
  assert.match(markup, /s9-412/);
  assert.match(markup, /Backups are still off for train-3 with a refreshed policy\./);
  // The draft survived the rejection and the retry is available again.
  assert.match(markup, /value="9"/);
  assert.match(markup, /data-state="checked"[^>]*id="[^"]*start"|id="[^"]*start"[^>]*data-state="checked"/);
  assert.doesNotMatch(markup, /aria-disabled="true"[\s\S]{0,120}>Turn on/);
});

test("S9 next-run preview matches the interval and calendar contracts", () => {
  const now = new Date("2026-12-15T14:20:00Z");
  assert.equal(nextRunFor(baseDraft, now).toISOString(), "2026-12-16T14:20:00.000Z");
  assert.equal(nextRunFor({ ...baseDraft, mode: "cron" }, now).toISOString(), "2026-12-21T03:00:00.000Z");
  assert.equal(nextRunFor({ ...baseDraft, every_n: 0 }, now), null);
  assert.equal(nextRunFor({ ...baseDraft, mode: "cron", cron_expr: "bad" }, now), null);
});
