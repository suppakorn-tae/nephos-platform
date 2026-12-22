//! Versioned nephos contract inputs for builds and integration tests.

pub const STRATA_DESCRIPTOR: &[u8] = include_bytes!("../../../contracts/strata.pb");

pub const OPENAPI: &str = include_str!("../../../api/nephos-api.yaml");

pub const NEPHOS_SCHEMA: &str = include_str!("../../../database/schema.sql");

pub mod cpu;
pub mod naming;
