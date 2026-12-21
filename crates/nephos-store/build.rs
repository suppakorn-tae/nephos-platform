//! Generates client bindings in Cargo's OUT_DIR from the pinned contracts/strata.pb.

use nephos_contracts::STRATA_DESCRIPTOR;
use prost::Message;
use prost_types::FileDescriptorSet;

fn main() {
    println!("cargo:rerun-if-changed=build.rs");

    let descriptor = FileDescriptorSet::decode(STRATA_DESCRIPTOR)
        .expect("decode the pinned contracts/strata.pb descriptor");
    tonic_prost_build::configure()
        .build_server(false)
        .compile_fds(descriptor)
        .expect("generate Rust client bindings from the pinned Strata descriptor");
}
