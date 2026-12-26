//! Live end-to-end verification of `EdgeOnePagesAdapter` against a real EdgeOne Pages
//! Direct Upload (`Provider=Upload`) project.
//!
//! Ignored by default so normal test runs stay offline. Run explicitly with:
//! - `VELOCT_LIVE_EDGEONE_REGION`: `mainland` or `international`
//! - `VELOCT_LIVE_EDGEONE_PROJECT`: existing EdgeOne Pages Direct Upload project ID
//! - `VELOCT_LIVE_EDGEONE_TOKEN`: EdgeOne Pages API token for that region
//!
//! Credentials are read from environment variables only and never printed.

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use veloct_core::http::{HttpClient, ReqwestHttpClient};
use veloct_deploy::{
    DeployAdapter, EdgeOnePagesAdapter, FrozenTarget, PushFile, PushPayload, SubTarget, TargetKind,
};

#[test]
#[ignore = "live EdgeOne Pages E2E test; requires VELOCT_LIVE_EDGEONE_REGION, VELOCT_LIVE_EDGEONE_PROJECT, and VELOCT_LIVE_EDGEONE_TOKEN"]
fn live_edgeone_pages_end_to_end() {
    let region = std::env::var("VELOCT_LIVE_EDGEONE_REGION")
        .expect("set VELOCT_LIVE_EDGEONE_REGION to 'mainland' or 'international'");
    let project = std::env::var("VELOCT_LIVE_EDGEONE_PROJECT")
        .expect("set VELOCT_LIVE_EDGEONE_PROJECT to an existing EdgeOne Pages project ID");
    let token = std::env::var("VELOCT_LIVE_EDGEONE_TOKEN")
        .expect("set VELOCT_LIVE_EDGEONE_TOKEN to an EdgeOne Pages API token");

    let kind = match region.trim().to_ascii_lowercase().as_str() {
        "mainland" | "cn" => TargetKind::EdgeOneMainland,
        "international" | "intl" | "global" => TargetKind::EdgeOneInternational,
        other => panic!("unsupported VELOCT_LIVE_EDGEONE_REGION: {other:?}"),
    };

    let client: Arc<dyn HttpClient> = Arc::new(
        ReqwestHttpClient::without_redirects(Duration::from_secs(60))
            .expect("production HTTP client builds"),
    );

    let target = FrozenTarget {
        id: "edgeone-live-e2e".to_string(),
        kind,
        enabled: true,
        account_id: None,
        project: Some(project.clone()),
        works_project: None,
        works_origin: None,
    };

    let adapter = EdgeOnePagesAdapter::new(target, token, client);

    let payload = PushPayload {
        sub_target: SubTarget::Main,
        root: PathBuf::from("."),
        files: vec![
            PushFile::new(
                "index.html",
                b"<!doctype html><html><head><meta charset=\"utf-8\"><title>Veloct EdgeOne E2E</title></head><body><h1>Veloct EdgeOne E2E</h1></body></html>".to_vec(),
            ),
            PushFile::new(
                "assets/style.css",
                b"body { font-family: sans-serif; }\n".to_vec(),
            ),
        ],
    };

    let outcome = adapter
        .push(&payload)
        .expect("EdgeOne Pages direct upload must succeed");
    eprintln!(
        "[live_edgeone] deployed: region={region} project={project} files={} url={:?} msg={}",
        outcome.files, outcome.url, outcome.message
    );
    assert!(!outcome.manual);
    assert_eq!(outcome.files, 2);
}
