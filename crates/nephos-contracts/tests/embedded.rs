//! Verify consumers receive the correct artifact through each public crate export.
use nephos_contracts::{NEPHOS_SCHEMA, OPENAPI, STRATA_DESCRIPTOR};
use std::path::Path;

#[test]
fn embedded_contracts_match_their_source_artifacts() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    for (path, embedded) in [
        ("contracts/strata.pb", STRATA_DESCRIPTOR),
        ("api/nephos-api.yaml", OPENAPI.as_bytes()),
        ("database/schema.sql", NEPHOS_SCHEMA.as_bytes()),
    ] {
        let artifact = std::fs::read(root.join(path)).expect("missing contract artifact");
        assert!(!artifact.is_empty(), "empty {path}");
        assert!(embedded == artifact, "wrong artifact exported for {path}");
    }
}
