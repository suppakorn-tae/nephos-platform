//! Provides local snapshot reads and generated Strata RPC bindings.

pub mod error;
pub mod naming;
pub mod snapshot;
mod sqlite;
pub mod store;

pub mod strata {
    #[allow(
        clippy::large_enum_variant,
        reason = "Keep Prost's generated oneof variants in their default form"
    )]
    pub mod v1 {
        tonic::include_proto!("strata.v1");
    }
}
