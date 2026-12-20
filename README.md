<!-- Entry point for the Nephos platform source repository. -->

# Nephos

Cloud control plane for Strata. This bootstrap includes the Rust contract crate, OpenAPI generator, SQLite schema, screen inventory, pinned Strata descriptor and CI. The API server, CLI and Next.js static dashboard using shadcn/ui are still to be implemented. Review legacy code individually with tests before importing it.

Install the Rust toolchain in rust-toolchain.toml and Python 3.12+.

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r ci/requirements.txt
ci/check
```

Edit `api/src/gen_openapi.py` and run `python3 api/src/gen_openapi.py` to regenerate the contract. The initial Strata version is `bootstrap`, a local snapshot. Test a candidate using `ci/check --candidate /path/to/strata.pb`. Following a green release check, run `ci/update-pin vX.Y.Z SHA256` on a new branch. Review all three pin files together.

See [CI and releases](CI.md) and [coding standards](CODING_STANDARD.md).

## License

[GNU Affero General Public License version 3 only](LICENSE) (`AGPL-3.0-only`).
