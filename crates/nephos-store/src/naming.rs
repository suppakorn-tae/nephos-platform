//! Leader-side inputs for versioned create proposals.
use crate::error::StoreError;
pub use nephos_contracts::naming::{ResourceIdentity, ResourceKind};

#[derive(Clone, Copy)]
pub enum Scope<'a> {
    Orb { project: &'a str, vpc: &'a str },
    Spark { project: &'a str, vpc: &'a str },
    Cube { project: &'a str, vpc: &'a str },
    Vpc { project: &'a str },
    Subnet { vpc: &'a str },
    SecurityGroup { vpc: &'a str },
}

/// Inputs from the authorized request, including the hash of method, path and body.
#[derive(Clone, Copy)]
pub struct CreateRequest<'a> {
    pub scope: Scope<'a>,
    pub name: Option<&'a str>,
    pub account: &'a str,
    pub key: &'a str,
    pub request_sha256: &'a [u8; 32],
    pub now_ms: i64,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Response {
    pub status: i64,
    pub body: Vec<u8>,
}

/// Replicate the resolved identity with the create command. Apply only against
/// this version. Never allocate a new UUID or consult a clock during replay.
#[derive(Debug)]
pub struct Proposal {
    pub(crate) expected_index: i64,
    pub(crate) identity: ResourceIdentity,
}

impl Proposal {
    /// Call inside the serialized write transaction, before building the
    /// changeset. Return Applied::Stale if the pinned view has been superseded.
    pub fn identity_at(&self, applied_index: i64) -> Option<&ResourceIdentity> {
        (self.expected_index == applied_index).then_some(&self.identity)
    }
}

pub enum Applied {
    Committed(Response),
    /// The version check rejected the command before any mutation.
    Stale,
}

#[derive(Debug)]
pub enum CreateError<E> {
    InvalidTimestamp,
    NameConflict,
    KeyConflict,
    Contention,
    Store(StoreError),
    Transport(E),
}
