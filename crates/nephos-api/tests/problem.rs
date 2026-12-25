//! Verify the API error contract across JSON and axum responses.

use axum::{
    body::to_bytes,
    http::{HeaderValue, StatusCode, header::CONTENT_TYPE},
    response::IntoResponse,
};
use nephos_api::problem::{ErrorCode, Problem};
use serde_json::{Value, json};

#[tokio::test]
async fn problem_round_trips_through_json_and_axum() {
    let request_id = HeaderValue::from_static("request-42");
    let mut problem = Problem::new(
        "https://nephos.dev/problems/not-found",
        "Not Found",
        StatusCode::NOT_FOUND,
        ErrorCode::NotFound,
    )
    .with_request_id(&request_id);
    problem.detail = Some("The requested resource was not found.".into());
    problem.instance = Some("/api/v1/projects/example".into());

    let expected = json!({
        "type": "https://nephos.dev/problems/not-found",
        "title": "Not Found",
        "status": 404,
        "code": "NOT_FOUND",
        "detail": "The requested resource was not found.",
        "instance": "/api/v1/projects/example",
        "request_id": "request-42"
    });
    let encoded = serde_json::to_value(&problem).unwrap();
    assert_eq!(encoded, expected);
    let decoded: Problem = serde_json::from_value(encoded).unwrap();
    assert_eq!(decoded, problem);

    let response = decoded.into_response();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert_eq!(response.headers()[CONTENT_TYPE], "application/problem+json");
    assert_eq!(response.headers()["x-request-id"], request_id);
    let body = to_bytes(response.into_body(), 4096).await.unwrap();
    assert_eq!(serde_json::from_slice::<Value>(&body).unwrap(), expected);
    assert_eq!(serde_json::from_slice::<Problem>(&body).unwrap(), problem);
}
