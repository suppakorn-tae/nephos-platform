//! Submission boundary for versioned store proposals.
use crate::strata::v1::{ProposeRequest, ProposeResponse};
use std::future::Future;
use tonic::Status;

pub trait ProposalTransport {
    /// Apply only at the request's base revision and return the committed index.
    /// A base mismatch returns ABORTED and permits rebuilding from a fresh snapshot.
    fn propose(
        &self,
        request: ProposeRequest,
    ) -> impl Future<Output = Result<ProposeResponse, Status>> + Send;
}

/// Replay proposals after the restored revision in order through a transport bound
/// to the disposable copy. Stop at the first error. Earlier successes stay applied.
pub async fn replay(
    transport: &impl ProposalTransport,
    proposals: impl IntoIterator<Item = ProposeRequest>,
) -> Result<(), Status> {
    for proposal in proposals {
        transport.propose(proposal).await?;
    }
    Ok(())
}
