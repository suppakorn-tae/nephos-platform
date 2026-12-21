//! Strata RPC clients and messages generated from contracts/strata.pb into Cargo's OUT_DIR.

pub mod strata {
    #[allow(
        clippy::large_enum_variant,
        reason = "Keep Prost's generated oneof variants in their default form"
    )]
    pub mod v1 {
        tonic::include_proto!("strata.v1");
    }
}
