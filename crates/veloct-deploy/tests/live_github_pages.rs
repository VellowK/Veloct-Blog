//! Live end-to-end verification of `GitHubPagesAdapter` against a real public `owner/owner.github.io`
//! repository.
//!
//! Ignored by default so normal test runs stay offline. Run explicitly with:
//! - `VELOCT_LIVE_GH_PAGES_REPO`: e.g. `VellowK/VellowK.github.io`
//! - `VELOCT_LIVE_GH_PAGES_TOKEN`: Fine-grained PAT with `Contents: Read & Write`, `Pages: Read & Write`
//!   (and `Administration: Read & Write` when enabling Pages for the first time)
//!
//! Credentials are read from environment variables only and never printed.

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use veloct_core::http::{HttpClient, ReqwestHttpClient};
use veloct_deploy::{
    DeployAdapter, FrozenTarget, GitHubPagesAdapter, PushFile, PushPayload, SubTarget, TargetKind,
};

#[test]
#[ignore = "live GitHub Pages E2E test; requires VELOCT_LIVE_GH_PAGES_REPO and VELOCT_LIVE_GH_PAGES_TOKEN"]
fn live_github_pages_end_to_end() {
    let repo = std::env::var("VELOCT_LIVE_GH_PAGES_REPO")
        .expect("set VELOCT_LIVE_GH_PAGES_REPO (e.g. owner/owner.github.io)");
    let token = std::env::var("VELOCT_LIVE_GH_PAGES_TOKEN")
        .expect("set VELOCT_LIVE_GH_PAGES_TOKEN");

    let client: Arc<dyn HttpClient> = Arc::new(
        ReqwestHttpClient::without_redirects(Duration::from_secs(60))
            .expect("production HTTP client builds"),
    );

    let target = FrozenTarget {
        id: "gh-pages-live-e2e".to_string(),
        kind: TargetKind::GithubPages,
        enabled: true,
        account_id: None,
        project: Some(repo.clone()),
        works_project: None,
        works_origin: None,
    };

    let adapter = GitHubPagesAdapter::new(target, token, client);

    // Phase 1: initial deploy (creates/updates managed `gh-pages` branch, enables Pages if needed,
    // and waits until GitHub confirms this exact commit is `built`).
    let payload_v1 = PushPayload {
        sub_target: SubTarget::Main,
        root: PathBuf::from("."),
        files: vec![
            PushFile::new(
                "index.html",
                b"<!doctype html><html><head><meta charset=\"utf-8\"><title>Veloct GitHub Pages E2E v1</title></head><body><h1>Veloct GitHub Pages E2E v1</h1></body></html>".to_vec(),
            ),
            PushFile::new(
                "assets/style.css",
                b"body { font-family: sans-serif; }\n".to_vec(),
            ),
        ],
    };
    let outcome_v1 = adapter
        .push(&payload_v1)
        .expect("initial GitHub Pages deploy must succeed");
    eprintln!(
        "[live_github_pages] phase 1 (deployed v1): files={} url={:?} msg={}",
        outcome_v1.files, outcome_v1.url, outcome_v1.message
    );
    assert!(!outcome_v1.manual);
    assert!(outcome_v1.url.is_some(), "expected live GitHub Pages URL");

    // Phase 2: incremental re-deploy (reuses unchanged `assets/style.css` blob, updates `index.html`).
    let payload_v2 = PushPayload {
        sub_target: SubTarget::Main,
        root: PathBuf::from("."),
        files: vec![
            PushFile::new(
                "index.html",
                b"<!doctype html><html><head><meta charset=\"utf-8\"><title>Veloct GitHub Pages E2E v2</title></head><body><h1>Veloct GitHub Pages E2E v2</h1></body></html>".to_vec(),
            ),
            PushFile::new(
                "assets/style.css",
                b"body { font-family: sans-serif; }\n".to_vec(),
            ),
        ],
    };
    let outcome_v2 = adapter
        .push(&payload_v2)
        .expect("incremental GitHub Pages re-deploy must succeed");
    eprintln!(
        "[live_github_pages] phase 2 (re-deployed v2): files={} url={:?} msg={}",
        outcome_v2.files, outcome_v2.url, outcome_v2.message
    );
    assert!(!outcome_v2.manual);
    assert!(outcome_v2.url.is_some(), "expected live GitHub Pages URL");
}
