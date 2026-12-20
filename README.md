<!-- Entry point for the Nephos platform source repository. -->

<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/logo/nephos-logo-dark.svg">
    <img src="brand/logo/nephos-logo-light.svg" alt="Nephos" width="320">
  </picture>
</h1>

<p align="center">Cloud control plane for Strata.</p>

<p align="center">
  <a href="docs/README.md">Documentation</a> ·
  <a href="docs/mvp1/README.md">Roadmap</a> ·
  <a href="AGENTS.md">Agent guide</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

## Development status

This bootstrap includes the Rust contract crate, OpenAPI generator, SQLite schema, screen inventory, pinned Strata descriptor and CI. The API server, CLI and Next.js static dashboard using shadcn/ui are still to be implemented. Review legacy code individually with tests before importing it.

## Getting started

For local edits, run focused tests and `ci/check --quick` before committing. See [check selection](docs/CI.md#local-feedback). The setup below runs the full suite.

Install the Rust toolchain in `rust-toolchain.toml` and Python 3.12+.

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r ci/requirements.txt
ci/check
```

Edit `api/src/gen_openapi.py` and run `python3 api/src/gen_openapi.py` to regenerate the contract. The initial Strata version is `bootstrap`, a local snapshot. Test a candidate using `ci/check --candidate /path/to/strata.pb`. Following a green release check, run `ci/update-pin vX.Y.Z SHA256` on a new branch. Review all three pin files together.

## License

[GNU Affero General Public License version 3 only](LICENSE) (`AGPL-3.0-only`).
