//! Live end-to-end verification of `CloudflarePagesAdapter` against a real Cloudflare account.
//!
//! Ignored by default so normal test runs stay offline. Run explicitly with:
//! - `VELOCT_LIVE_CF_ACCOUNT_ID`: 32-char hex Cloudflare account ID
//! - `VELOCT_LIVE_CF_TOKEN`: Cloudflare API token with `Account -> Cloudflare Pages -> Edit`
//! - `VELOCT_LIVE_CF_PROJECT` (optional): temporary project name (defaults to `veloct-e2e-probe-20261226`)
//!
//! Credentials are read from environment variables only and never printed.

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use veloct_core::http::{HttpClient, HttpMethod, HttpRequest, ReqwestHttpClient};
use veloct_deploy::{
    CloudflarePagesAdapter, DeployAdapter, FrozenTarget, PushFile, PushPayload, SubTarget,
    TargetKind,
};

struct CleanupProject {
    client: Arc<dyn HttpClient>,
    account_id: String,
    project: String,
    token: String,
}

impl Drop for CleanupProject {
    fn drop(&mut self) {
        let url = format!(
            "https://api.cloudflare.com/client/v4/accounts/{}/pages/projects/{}",
            self.account_id, self.project
        );
        let request = HttpRequest::new(HttpMethod::Delete, url)
            .header("Authorization", format!("Bearer {}", self.token));
        match self.client.execute(request) {
            Ok(resp) => eprintln!(
                "[live_cloudflare] cleanup DELETE project={} -> HTTP {}",
                self.project, resp.status
            ),
            Err(err) => eprintln!(
                "[live_cloudflare] cleanup DELETE project={} failed: {err}",
                self.project
            ),
        }
    }
}

#[test]
#[ignore = "live Cloudflare Pages E2E test; requires VELOCT_LIVE_CF_ACCOUNT_ID and VELOCT_LIVE_CF_TOKEN"]
fn live_cloudflare_pages_end_to_end() {
    let account_id = std::env::var("VELOCT_LIVE_CF_ACCOUNT_ID")
        .expect("set VELOCT_LIVE_CF_ACCOUNT_ID to run this live test");
    let token = std::env::var("VELOCT_LIVE_CF_TOKEN")
        .expect("set VELOCT_LIVE_CF_TOKEN to run this live test");
    let project = std::env::var("VELOCT_LIVE_CF_PROJECT")
        .unwrap_or_else(|_| "veloct-e2e-probe-20261226".to_string());

    let client: Arc<dyn HttpClient> = Arc::new(
        ReqwestHttpClient::without_redirects(Duration::from_secs(60))
            .expect("production HTTP client builds"),
    );

    let target = FrozenTarget {
        id: "cf-live-e2e".to_string(),
        kind: TargetKind::CloudflarePages,
        enabled: true,
        account_id: Some(account_id.clone()),
        project: Some(project.clone()),
        works_project: None,
        works_origin: None,
    };

    let payload_v1 = PushPayload {
        sub_target: SubTarget::Main,
        root: PathBuf::from("."),
        files: vec![
            PushFile::new(
                "index.html",
                b"<!doctype html><html><head><meta charset=\"utf-8\"><title>Veloct E2E v1</title></head><body><h1>Veloct Cloudflare E2E v1</h1></body></html>".to_vec(),
            ),
            PushFile::new("assets/style.css", b"body { font-family: sans-serif; }\n".to_vec()),
            PushFile::new("_headers", b"/*\n  X-Veloct-E2E: 1\n".to_vec()),
        ],
    };

    // Phase 1: default adapter must refuse when project does not exist, without creating it.
    let default_adapter = CloudflarePagesAdapter::new(target.clone(), token.clone(), client.clone());
    let missing_err = default_adapter
        .push(&payload_v1)
        .expect_err("nonexistent project must fail before creation is confirmed");
    let missing_msg = missing_err.to_string();
    eprintln!("[live_cloudflare] phase 1 (missing project refused): {missing_msg}");
    assert!(
        missing_msg.contains(&format!("cloudflare-project-missing:{project}")),
        "expected missing-project marker, got: {missing_msg}"
    );

    // Ensure the temporary project is deleted when the test ends, even if a later assertion fails.
    let _cleanup = CleanupProject {
        client: client.clone(),
        account_id: account_id.clone(),
        project: project.clone(),
        token: token.clone(),
    };

    // Phase 2: confirmed creation + direct upload + deployment stage polling.
    let create_adapter =
        CloudflarePagesAdapter::new(target.clone(), token.clone(), client.clone())
            .allowing_project_creation();
    let outcome_v1 = create_adapter
        .push(&payload_v1)
        .expect("confirmed creation + direct upload must succeed");
    eprintln!(
        "[live_cloudflare] phase 2 (created & deployed v1): files={} url={:?} msg={}",
        outcome_v1.files, outcome_v1.url, outcome_v1.message
    );
    assert!(!outcome_v1.manual);
    assert!(outcome_v1.url.is_some(), "expected live deployment URL");

    // Phase 3: second deploy on existing project without allowing_project_creation (incremental upload).
    let payload_v2 = PushPayload {
        sub_target: SubTarget::Main,
        root: PathBuf::from("."),
        files: vec![
            PushFile::new(
                "index.html",
                b"<!doctype html><html><head><meta charset=\"utf-8\"><title>Veloct E2E v2</title></head><body><h1>Veloct Cloudflare E2E v2</h1></body></html>".to_vec(),
            ),
            PushFile::new("assets/style.css", b"body { font-family: sans-serif; }\n".to_vec()),
            PushFile::new("_headers", b"/*\n  X-Veloct-E2E: 2\n".to_vec()),
        ],
    };
    let outcome_v2 = default_adapter
        .push(&payload_v2)
        .expect("re-deploy on existing project must succeed");
    eprintln!(
        "[live_cloudflare] phase 3 (re-deployed v2): files={} url={:?} msg={}",
        outcome_v2.files, outcome_v2.url, outcome_v2.message
    );
    assert!(!outcome_v2.manual);
    assert!(outcome_v2.url.is_some(), "expected live deployment URL");
}
