use super::*;
use crate::{PushFile, TargetConfig};
use veloct_core::http::FakeHttpClient;

const OLD: &str = "1111111111111111111111111111111111111111";
const TREE: &str = "2222222222222222222222222222222222222222";
const COMMIT: &str = "3333333333333333333333333333333333333333";

fn metadata() -> Value {
    json!({"full_name":"alice/alice.github.io", "private":false, "archived":false, "disabled":false,"default_branch":"main","size":1})
}
fn pages() -> Value {
    json!({"build_type":"legacy","source":{"branch":"gh-pages","path":"/"},"cname":null})
}
fn config() -> TargetConfig {
    let mut c = TargetConfig::new("github", TargetKind::GithubPages);
    c.project = Some("alice/alice.github.io".into());
    c
}
fn adapter(client: &FakeHttpClient) -> GitHubPagesAdapter {
    let mut a = GitHubPagesAdapter::new(
        (&config()).into(),
        "fixture-private-token".into(),
        Arc::new(client.clone()),
    );
    a.write_interval = Duration::ZERO;
    a.poll_interval = Duration::ZERO;
    a.poll_limit = 2;
    a
}
fn payload() -> PushPayload {
    PushPayload {
        sub_target: SubTarget::Main,
        root: "dist/site".into(),
        files: vec![
            PushFile::new("index.html", "<h1>中文</h1>".as_bytes().to_vec()),
            PushFile::new("assets/image.png", vec![0, 255, 1]),
        ],
    }
}
fn response(client: FakeHttpClient, code: u16, value: Value) -> FakeHttpClient {
    client.always(code, value.to_string())
}
fn start() -> FakeHttpClient {
    response(FakeHttpClient::new(), 200, metadata())
}
fn first_build(status: &str) -> FakeHttpClient {
    first_build_for(COMMIT, status)
}
fn first_build_for(revision: &str, status: &str) -> FakeHttpClient {
    let c = response(start(), 404, json!({}));
    let c = response(c, 404, json!({}));
    let c = response(c, 201, json!({"sha":blob_sha(&[0,255,1])}));
    let c = response(c, 201, json!({"sha":TREE}));
    let c = response(c, 201, json!({"sha":COMMIT}));
    let c = response(c, 201, json!({"ref":"refs/heads/gh-pages"}));
    let c = response(c, 201, pages());
    response(c, 200, json!({"commit":revision,"status":status}))
}

#[test]
fn config_roundtrips_and_requires_root_domain_repository() {
    for repo in [
        "alice/alice.github.io",
        "A-A/a-a.github.io",
        "x/x.github.io",
    ] {
        assert!(valid_repository(repo));
    }
    for repo in [
        "",
        "alice/blog",
        "alice/other.github.io",
        "https://github.com/alice/alice.github.io",
        "-a/-a.github.io",
        "a_/a_.github.io",
        "a/a.github.io/extra",
        "a/a.github.io?x",
    ] {
        assert!(!valid_repository(repo), "{repo}");
    }
    let c = config();
    assert!(c.validate().is_ok());
    assert_eq!(
        serde_json::from_value::<TargetKind>(json!("github_pages")).unwrap(),
        TargetKind::GithubPages
    );
    assert_eq!(c.kind.as_str(), "github_pages");
    assert!(c.kind.is_automatic());
    for works in [true, false] {
        let mut c = config();
        if works {
            c.works_project = Some("other".into());
        } else {
            c.works_origin = Some("https://works.example.com".into());
        }
        assert!(c.validate().is_err());
    }
}

#[test]
fn first_deploy_uses_isolated_branch_and_exact_build_confirmation() {
    let c = first_build("built");
    let result = adapter(&c).push(&payload()).unwrap();
    assert_eq!(result.url.as_deref(), Some("https://alice.github.io/"));
    assert!(!result.manual);
    assert_eq!(result.files, 2);
    let requests = c.recorded();
    assert_eq!(requests.len(), 9);
    for r in &requests {
        assert!(
            r.url
                .starts_with("https://api.github.com/repos/alice/alice.github.io")
        );
        assert!(
            r.headers
                .iter()
                .any(|(k, v)| k == "Authorization" && v == "Bearer fixture-private-token")
        );
    }
    assert_eq!(requests[3].body.as_json().unwrap()["encoding"], "base64");
    assert_eq!(
        requests[3].body.as_json().unwrap()["content"],
        STANDARD.encode([0, 255, 1])
    );
    let tree = requests[4].body.as_json().unwrap();
    assert!(tree.get("base_tree").is_none());
    let entries = tree["tree"].as_array().unwrap();
    assert_eq!(entries.len(), 4);
    assert!(
        entries
            .iter()
            .any(|v| v["path"] == "index.html" && v["content"] == "<h1>中文</h1>")
    );
    assert!(entries.iter().any(|v| v["path"] == ".nojekyll"));
    assert_eq!(requests[5].body.as_json().unwrap()["parents"], json!([]));
    assert_eq!(
        requests[6].body.as_json().unwrap()["ref"],
        "refs/heads/gh-pages"
    );
    assert_eq!(
        requests[7].body.as_json().unwrap()["source"]["branch"],
        "gh-pages"
    );
    assert!(!requests.iter().any(|r| r.url.contains("/actions/")
        || r.url.contains("/contents/")
        || r.url.ends_with("/heads/main")));
}

#[test]
fn repeated_deploy_reuses_blobs_replaces_tree_and_never_forces() {
    let c = response(start(), 200, pages());
    let c = response(c, 200, json!({"object":{"sha":OLD}}));
    let c = response(
        c,
        200,
        json!({"truncated":false,"tree":[{"path":MARKER,"sha":blob_sha(MARKER_CONTENT.as_bytes()),"mode":"100644"},{"path":"old.png","sha":blob_sha(&[0,255,1])}]}),
    );
    let c = response(c, 201, json!({"sha":TREE}));
    let c = response(c, 201, json!({"sha":COMMIT}));
    let c = response(c, 200, json!({"object":{"sha":COMMIT}}));
    let c = response(c, 200, json!({"commit":COMMIT,"status":"built"}));
    adapter(&c).push(&payload()).unwrap();
    let r = c.recorded();
    assert!(!r.iter().any(|r| r.url.ends_with("/git/blobs")));
    let commit = r.iter().find(|r| r.url.ends_with("/git/commits")).unwrap();
    assert_eq!(commit.body.as_json().unwrap()["parents"], json!([OLD]));
    let update = r.iter().find(|r| r.method == HttpMethod::Patch).unwrap();
    assert_eq!(update.body.as_json().unwrap()["force"], false);
    assert!(
        !r.iter()
            .any(|r| r.method == HttpMethod::Post && r.url.ends_with("/pages"))
    );
}

#[test]
fn existing_sites_and_unmanaged_branches_are_never_taken_over() {
    // A `main /` Pages site that has real site files (like index.html) must never be taken over.
    let existing_main_site = response(
        response(start(), 200, json!({"build_type":"legacy","source":{"branch":"main","path":"/"}})),
        200,
        json!([{"name":"README.md","type":"file"},{"name":"index.html","type":"file"}]),
    );
    assert!(adapter(&existing_main_site).push(&payload()).is_err());
    assert!(existing_main_site.recorded().iter().all(|r| r.method == HttpMethod::Get));

    for config in [
        json!({"source":{"branch":"main","path":"/"}}),
        json!({"build_type":"workflow","source":{"branch":"gh-pages","path":"/"}}),
        json!({"source":{"branch":"gh-pages","path":"/"},"cname":"example.com"}),
    ] {
        let c = response(start(), 200, config);
        assert!(adapter(&c).push(&payload()).is_err());
        assert!(c.recorded().iter().all(|r| r.method == HttpMethod::Get));
    }
    let c = response(start(), 200, pages());
    let c = response(c, 200, json!({"object":{"sha":OLD}}));
    let c = response(c, 200, json!({"truncated":false,"tree":[]}));
    assert!(
        adapter(&c)
            .push(&payload())
            .unwrap_err()
            .to_string()
            .contains("不会覆盖")
    );
    assert!(c.recorded().iter().all(|r| r.method == HttpMethod::Get));
}

#[test]
fn starter_root_repo_with_auto_enabled_main_pages_switches_to_gh_pages() {
    let c = response(
        start(),
        200,
        json!({"build_type":"legacy","source":{"branch":"main","path":"/"}}),
    );
    let c = response(c, 200, json!([{"name":"README.md","type":"file"}]));
    let c = response(c, 404, json!({"message":"Not Found"}));
    let c = response(c, 201, json!({"sha":blob_sha(&[0, 255, 1])}));
    let c = response(c, 201, json!({"sha":TREE}));
    let c = response(c, 201, json!({"sha":COMMIT}));
    let c = response(c, 201, json!({"ref":"refs/heads/gh-pages"}));
    let c = c.always(204, "");
    let c = response(c, 200, json!({"status":"built","commit":COMMIT}));

    let outcome = adapter(&c).push(&payload()).unwrap();
    assert_eq!(outcome.url.as_deref(), Some("https://alice.github.io/"));
    let requests = c.recorded();
    assert!(requests.iter().any(|r| {
        r.method == HttpMethod::Put
            && r.url.ends_with("/pages")
            && r.body.as_json().and_then(|v| v["source"]["branch"].as_str()) == Some("gh-pages")
    }));
}

#[test]
fn malformed_private_archived_or_renamed_repositories_fail_without_writes() {
    for change in [
        json!({"private":true}),
        json!({"archived":true}),
        json!({"disabled":true}),
        json!({"full_name":"other/other.github.io"}),
        json!({"default_branch":"gh-pages"}),
    ] {
        let mut info = metadata();
        for (key, value) in change.as_object().unwrap() {
            info[key] = value.clone();
        }
        let c = response(FakeHttpClient::new(), 200, info);
        assert!(adapter(&c).push(&payload()).is_err());
        assert_eq!(c.recorded().len(), 1);
    }
}

#[test]
fn unsafe_payloads_and_wrong_subtargets_never_contact_github() {
    for path in [
        "../secret",
        ".env",
        ".github/workflows/pwn.yml",
        ".gitmodules",
        "nested/.git/config",
        "CNAME",
        MARKER,
        "id_rsa",
        "x.pfx",
        "a\\b",
    ] {
        let c = FakeHttpClient::new();
        let mut p = payload();
        p.files.push(PushFile::new(path, vec![1]));
        assert!(adapter(&c).push(&p).is_err(), "{path}");
        assert!(c.recorded().is_empty());
    }
    let c = FakeHttpClient::new();
    let mut p = payload();
    p.sub_target = SubTarget::Works;
    assert!(adapter(&c).push(&p).is_err());
    assert!(c.recorded().is_empty());
    let mut p = payload();
    p.files.push(PushFile::new("INDEX.HTML", vec![1]));
    assert!(adapter(&c).push(&p).is_err());
    let mut p = payload();
    p.files.remove(0);
    assert!(adapter(&c).push(&p).is_err());
}

#[test]
fn old_green_build_or_pending_or_failed_never_reports_success() {
    let c = response(
        first_build("building"),
        200,
        json!({"commit":COMMIT,"status":"building"}),
    );
    assert!(
        adapter(&c)
            .push(&payload())
            .unwrap_err()
            .to_string()
            .contains("超时")
    );
    let c = first_build("errored");
    assert!(
        adapter(&c)
            .push(&payload())
            .unwrap_err()
            .to_string()
            .contains("构建失败")
    );
    // A previous green build after upload is not the current revision.
    let c = response(
        first_build_for(OLD, "built"),
        200,
        json!({"commit":OLD,"status":"built"}),
    );
    assert!(
        adapter(&c)
            .push(&payload())
            .unwrap_err()
            .to_string()
            .contains("超时")
    );
    let c = response(
        first_build_for(OLD, "built"),
        200,
        json!({"commit":COMMIT,"status":"built"}),
    );
    assert!(adapter(&c).push(&payload()).is_ok());
}

#[test]
fn api_errors_are_redacted_and_never_retried() {
    for status in [301, 401, 403, 404, 409, 422, 429, 500] {
        let c = FakeHttpClient::new().always(status, "fixture-private-token upstream-private-body");
        let error = adapter(&c).push(&payload()).unwrap_err().to_string();
        assert!(error.contains(&format!("HTTP {status}")));
        assert!(!error.contains("fixture-private-token"));
        assert!(!error.contains("upstream-private-body"));
        assert_eq!(c.recorded().len(), 1);
    }
}

#[test]
fn connection_test_only_reads_and_does_not_claim_write_validation() {
    let c = response(start(), 404, json!({}));
    let message = adapter(&c).test_connection().unwrap();
    assert!(message.contains("不表示"));
    assert!(c.recorded().iter().all(|r| r.method == HttpMethod::Get));
}

#[test]
fn binary_digest_mismatch_stops_before_tree_or_branch_write() {
    let c = response(start(), 404, json!({}));
    let c = response(c, 404, json!({}));
    let c = response(c, 201, json!({"sha":OLD}));
    assert!(
        adapter(&c)
            .push(&payload())
            .unwrap_err()
            .to_string()
            .contains("校验失败")
    );
    assert_eq!(c.recorded().len(), 4);
}
