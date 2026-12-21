//! Checks that consumers can use the pinned Strata store RPC bindings.

use nephos_store::strata::v1::{
    ProposeRequest, ProposeResponse, store_service_client::StoreServiceClient,
};
use prost::Message;
use tonic::transport::Channel;

#[test]
fn pinned_store_client_is_available() {
    async fn propose(
        client: &mut StoreServiceClient<Channel>,
        request: ProposeRequest,
    ) -> Result<tonic::Response<ProposeResponse>, tonic::Status> {
        client.propose(request).await
    }
    let _ = propose;

    let request = ProposeRequest {
        base_applied_index: Some(0),
        ..Default::default()
    };
    let response = ProposeResponse {
        log_index: 1,
        term: 2,
    };

    // The pinned proposal preserves presence for field 4 even when its value is zero.
    assert_eq!(request.encode_to_vec(), [0x20, 0]);
    assert_eq!(response.encode_to_vec(), [0x08, 1, 0x10, 2]);
}
