<!-- Contributor entry point for local tests and test evidence. -->

# Developer test quickstart

From a clean checkout, follow [setup](../README.md#getting-started) for Python
and the pinned Rust toolchain. Run commands below from the repository root. No
live credentials are needed for the local examples. Use synthetic data.

Run a focused test while iterating, then the quick check before committing:

```sh
python3 -B -m unittest discover -s ci -p test_quick.py
ci/check --quick
```

The first command tests quick-check selection. For Rust, select a crate and test
name with `cargo test -p nephos-contracts --locked <test-name>`; find the name
in its source or with `cargo test -p nephos-contracts --locked -- --list`.
Choose a test relevant to your change. Quick mode examines staged, unstaged and
untracked paths against HEAD and combines checks for mixed changes. For docs it
checks local Markdown links and tracked diff whitespace. A clean checkout runs
nothing; for committed changes run the relevant tests or `ci/check`. See
[quick-check selection](CI.md#local-feedback) for other paths and resource limits.

## Test layers and where they run

| Layer | Local and CI practice |
| --- | --- |
| Rust unit and integration | Run a focused Cargo test locally; the Rust PR job and full `ci/check` run locked workspace tests. Add tests for changed behavior and failure paths. |
| SQLite | `python3 database/schema_check.py` checks constraints and backup/restore; SQL quick checks and the quality/full suite run it. Migration changes also need the [upgrade and rollback tests](../database/migrations/README.md). |
| Contracts | `ci/check --only contracts` validates OpenAPI and the pinned Strata contract; the full suite and selected PR contracts job run it. Pin changes also require real interoperability evidence. |
| Component | In `web/`, use the pinned Node and pnpm versions, `pnpm install --frozen-lockfile`, then `pnpm test`. The selected web PR job runs dashboard checks. |
| Browser | After the web install and `pnpm build`, run `pnpm test:e2e` from `web/`. It provisions Chromium and serves the static export on loopback. The selected web PR job runs the browser suite. For the exported shell alone, run `pnpm exec playwright test export.spec.mjs` after the build and browser installation. |
| Live | Runtime PRs need a disposable single-node smoke; nightly and release gates need the isolated cluster tests in [CI runtime evidence](CI.md#evidence-to-add-with-the-corresponding-runtime-code). These are separate from mocked PR tests. Never use the live homelab or production data. |

PR jobs are selected by changed paths; the required `verify` job checks their
results. Release requires green checks on the exact commit plus the applicable
runtime and artifact evidence. The [CI plan](CI.md) defines the full selection,
release gates and hosted-only checks.

## Record evidence

Record one row per check in the task or PR, using the tested commit from
`git rev-parse HEAD`, the exact test and result, and a link to a sanitized log
or CI run accessible to reviewers. Include the screen or operation ID when
applicable. Do not include credentials, personal data or private infrastructure
details. A local check can use an attached sanitized log; a link is evidence,
not a credential.

| ID | Commit | Test | Result | Evidence link |
| --- | --- | --- | --- | --- |
| D01-01 | `<tested commit>` | `python3 -B -m unittest discover -s ci -p test_quick.py` | `<pass/fail and date>` | `<link to sanitized log or CI run>` |

Replace every placeholder with the actual run details. A local or mocked pass
does not establish live acceptance.
