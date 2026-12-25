//! Deployment adapters.
//!
//! `handoff.md` §14.10 names three automatic targets and §14.12 makes each one two sub-targets, so an
//! adapter's job is to push ONE publish root to ONE place. That shape is deliberate: it makes
//! "the main root succeeded and the works root failed" a state the type system produces naturally,
//! rather than something the caller has to remember to record.
//!
//! ADR-0012 records the honest position on EdgeOne: its upload API could not be verified from an
//! authoritative source, so those two targets are export targets. They are selectable, they produce
//! exactly the payload to upload, and they report `manual` rather than pretending to have pushed.
//! Inventing an endpoint would produce an adapter that reports false success, which ADR-0010 forbids.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};

use veloct_core::http::{HttpClient, HttpRequest};
use veloct_core::{Result, VeloctError};

use crate::target::{FrozenTarget, SubTarget, TargetKind};

/// One file to push.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PushFile {
    /// The path inside the root, with forward slashes.
    pub relative_path: String,
    /// The file's bytes.
    pub bytes: Vec<u8>,
    /// The SHA-256 of the bytes: the storage adapters dedupe on it.
    pub sha256: String,
}

impl PushFile {
    pub fn new(relative_path: impl Into<String>, bytes: Vec<u8>) -> Self {
        let sha256 = veloct_core::sha256_hex(&bytes);
        Self {
            relative_path: relative_path.into(),
            bytes,
            sha256,
        }
    }

    pub fn size(&self) -> usize {
        self.bytes.len()
    }
}

/// The payload for one sub-target: the files of one publish root.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PushPayload {
    pub sub_target: SubTarget,
    /// The root's absolute path, for the log and for a manual export.
    pub root: PathBuf,
    pub files: Vec<PushFile>,
}

impl PushPayload {
    /// Read a publish root from disk.
    ///
    /// A missing root is an error rather than an empty payload: pushing an empty site would report
    /// success while taking the live site down.
    pub fn read(sub_target: SubTarget, root: &Path) -> Result<Self> {
        if !root.is_dir() {
            return Err(VeloctError::Deploy {
                target: "local".to_string(),
                sub_target: sub_target.as_str().to_string(),
                message: format!(
                    "the {} publish root {} does not exist, so there is nothing to deploy",
                    sub_target.as_str(),
                    root.display()
                ),
            });
        }

        // A publish root (or its dist parent) must not redirect deployment to source/private data.
        for ancestor in std::iter::once(root).chain(root.parent()) {
            let metadata = std::fs::symlink_metadata(ancestor).map_err(|error| VeloctError::io(ancestor, error))?;
            if metadata.file_type().is_symlink() {
                return Err(VeloctError::Invalid("a publish root must not be a symbolic link".into()));
            }
        }
        let mut files = Vec::new();
        collect(root, root, &mut files)?;
        files.sort_by(|a, b| a.relative_path.cmp(&b.relative_path));

        // An empty root is also refused, for the same reason.
        if files.is_empty() {
            return Err(VeloctError::Deploy {
                target: "local".to_string(),
                sub_target: sub_target.as_str().to_string(),
                message: format!("the {} publish root {} is empty", sub_target.as_str(), root.display()),
            });
        }

        Ok(Self {
            sub_target,
            root: root.to_path_buf(),
            files,
        })
    }

    pub fn total_bytes(&self) -> usize {
        self.files.iter().map(PushFile::size).sum()
    }

    pub fn file_count(&self) -> usize {
        self.files.len()
    }

    /// The paths, for a comparison or a manifest.
    pub fn paths(&self) -> Vec<&str> {
        self.files
            .iter()
            .map(|file| file.relative_path.as_str())
            .collect()
    }
}

/// Walk a root, collecting every regular file.
fn collect(root: &Path, current: &Path, out: &mut Vec<PushFile>) -> Result<()> {
    let entries = std::fs::read_dir(current).map_err(|error| VeloctError::Io {
        path: current.to_path_buf(),
        source: error,
    })?;

    for entry in entries {
        let entry = entry.map_err(|error| VeloctError::Io {
            path: current.to_path_buf(),
            source: error,
        })?;
        let path = entry.path();
        let file_type = entry.file_type().map_err(|error| VeloctError::io(&path, error))?;
        if file_type.is_symlink() {
            return Err(VeloctError::Invalid("publish artifacts must not contain symbolic links".into()));
        }
        let relative = path
            .strip_prefix(root)
            .map_err(|_| VeloctError::Invalid("a file escaped the publish root".into()))?
            .to_string_lossy()
            .replace('\\', "/");
        if !crate::edgeone::safe_path(&relative) {
            return Err(VeloctError::Invalid("publish artifacts contain a private or unsafe path; rebuild without source, credentials or caches".into()));
        }
        if file_type.is_dir() {
            collect(root, &path, out)?;
        } else if file_type.is_file() {
            let bytes = std::fs::read(&path).map_err(|error| VeloctError::io(&path, error))?;
            out.push(PushFile::new(relative, bytes));
        } else {
            return Err(VeloctError::Invalid("publish artifacts must contain only regular files".into()));
        }
    }
    Ok(())
}

/// What an adapter did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PushOutcome {
    /// The number of files the adapter actually sent or installed.
    pub files: usize,
    /// A human-readable summary for the log.
    pub message: String,
    /// The URL the root is now served at, when the adapter knows it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    /// Whether the adapter only EXPORTED the payload for a manual upload.
    ///
    /// `handoff.md` §14.11 and ADR-0012: a manual target must say so rather than report a deployment
    /// that did not happen.
    #[serde(default)]
    pub manual: bool,
}

/// Whether an adapter can deploy at all.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct DeployCapabilities {
    /// Whether the protocol is verified (`crate::target::TargetKind::is_verified`).
    pub verified: bool,
    /// Whether the adapter performs an automatic deployment.
    pub automatic: bool,
    /// Whether it needs a credential to run.
    pub needs_credential: bool,
}

/// Deploys one publish root to one place.
///
/// One method, taking one payload. There is no "deploy everything" call, because §14.12 needs the two
/// roots to fail independently and a combined call would have to invent an aggregate error.
pub trait DeployAdapter: Send + Sync {
    fn target(&self) -> &FrozenTarget;

    fn capabilities(&self) -> DeployCapabilities;

    /// Push one root.
    fn push(&self, payload: &PushPayload) -> Result<PushOutcome>;

    /// Prove the target is reachable, or explain why it is not
    /// (`handoff.md` §14.13: the UI shows the failure reason).
    fn test_connection(&self) -> Result<String>;
}

/// An adapter that keeps everything in memory, so the deployment orchestration is testable.
#[derive(Debug)]
pub struct MemoryAdapter {
    target: FrozenTarget,
    /// Every root that was pushed, so a test can prove exactly what happened.
    pushes: std::sync::Mutex<Vec<(SubTarget, usize)>>,
    /// Which sub-targets fail, and why. A SET rather than one entry: "both roots failed" is a real
    /// state, and a single slot made the second `fail_sub_target` silently replace the first.
    fail_on: std::sync::Mutex<Vec<(SubTarget, String)>>,
    /// When true, the adapter reports a manual export instead of deploying.
    manual: bool,
}

impl MemoryAdapter {
    pub fn new(target: FrozenTarget) -> Self {
        Self {
            target,
            pushes: std::sync::Mutex::new(Vec::new()),
            fail_on: std::sync::Mutex::new(Vec::new()),
            manual: false,
        }
    }

    /// A manual adapter, for the export targets.
    pub fn manual(target: FrozenTarget) -> Self {
        Self {
            manual: true,
            ..Self::new(target)
        }
    }

    /// Make every push of this sub-target fail.
    pub fn fail_sub_target(&self, sub_target: SubTarget, message: &str) {
        let mut failures = self.fail_on.lock().unwrap();
        failures.retain(|(existing, _)| *existing != sub_target);
        failures.push((sub_target, message.to_string()));
    }

    /// Make every push fail, for both roots.
    pub fn fail_all(&self, message: &str) {
        self.fail_sub_target(SubTarget::Main, message);
        self.fail_sub_target(SubTarget::Works, message);
    }

    pub fn clear_failures(&self) {
        self.fail_on.lock().unwrap().clear();
    }

    pub fn pushes(&self) -> Vec<(SubTarget, usize)> {
        self.pushes.lock().unwrap().clone()
    }

    pub fn push_count(&self, sub_target: SubTarget) -> usize {
        self.pushes
            .lock()
            .unwrap()
            .iter()
            .filter(|(pushed, _)| *pushed == sub_target)
            .count()
    }
}

impl DeployAdapter for MemoryAdapter {
    fn target(&self) -> &FrozenTarget {
        &self.target
    }

    fn capabilities(&self) -> DeployCapabilities {
        DeployCapabilities {
            verified: self.target.kind.is_verified(),
            automatic: !self.manual && self.target.kind.is_automatic(),
            needs_credential: !self.manual,
        }
    }

    fn push(&self, payload: &PushPayload) -> Result<PushOutcome> {
        if self.manual {
            // A manual target says what to upload and where, and does not claim to have done it.
            return Ok(PushOutcome {
                files: 0,
                message: format!(
                    "export {} ({} files) for manual upload to {}",
                    payload.sub_target.as_str(),
                    payload.file_count(),
                    self.target.kind.label()
                ),
                url: self.target.works_origin.clone(),
                manual: true,
            });
        }

        let failure = self
            .fail_on
            .lock()
            .unwrap()
            .iter()
            .find(|(sub_target, _)| *sub_target == payload.sub_target)
            .map(|(_, message)| message.clone());
        if let Some(message) = failure {
            return Err(VeloctError::Deploy {
                target: self.target.id.clone(),
                sub_target: payload.sub_target.as_str().to_string(),
                message,
            });
        }

        self.pushes
            .lock()
            .unwrap()
            .push((payload.sub_target, payload.file_count()));

        Ok(PushOutcome {
            files: payload.file_count(),
            message: format!(
                "pushed {} files to {} ({})",
                payload.file_count(),
                self.target.kind.label(),
                payload.sub_target.as_str()
            ),
            url: if payload.sub_target == SubTarget::Works {
                self.target.works_origin.clone()
            } else {
                None
            },
            manual: false,
        })
    }

    fn test_connection(&self) -> Result<String> {
        if self.manual {
            return Ok(format!(
                "{} takes a manual upload, so there is nothing to connect to",
                self.target.kind.label()
            ));
        }
        Ok(format!("{} is reachable", self.target.kind.label()))
    }
}

/// The Cloudflare Pages adapter, using the documented direct-upload API.
///
/// The sequence is the three documented steps: check which of the file hashes the project already
/// has, upload the missing ones, then create a deployment referencing them. Sending the hashes first
/// is what makes a re-publish of a mostly-unchanged site cheap.
/// The Cloudflare Pages adapter.
///
/// It SHARES its client rather than borrowing it. The first version held `&'a dyn HttpClient`, which made the
/// adapter non-`'static` and therefore impossible to put in a `Box<dyn DeployAdapter>` — so the application
/// could not build its adapters at all, which is what the lifetime error was really saying. An `Arc` is
/// itself an `HttpClient`, so sharing costs nothing at the call site.
pub struct CloudflarePagesAdapter {
    target: FrozenTarget,
    /// A credential HANDLE, resolved to a value by the caller before the adapter runs.
    token: String,
    client: std::sync::Arc<dyn HttpClient>,
    /// How long to wait between deployment status polls, and how many to make.
    poll_interval: std::time::Duration,
    poll_limit: usize,
    /// Whether a missing Pages project may be created. Off by default: creating infrastructure is a
    /// decision the user makes in the window, and a deploy that silently created projects would act
    /// on an account without being asked.
    create_missing_project: bool,
}

/// A stable, machine-readable prefix on the "this project does not exist" error.
///
/// The window cannot inspect a prose message safely, but it can find this marker and offer to
/// create the project. The marker is server-side text, so it survives the orchestrator's wrapping.
pub const CLOUDFLARE_PROJECT_MISSING: &str = "cloudflare-project-missing:";

/// A Cloudflare account id is 32 hexadecimal characters.
///
/// The account and the project are two DIFFERENT path segments of the Pages API, so a target that
/// carries one string for both cannot address a project at all. Accepting the account id here and
/// the project name separately is what makes the request URL correct.
pub fn valid_account_id(value: &str) -> bool {
    value.len() == 32 && value.bytes().all(|byte| byte.is_ascii_hexdigit())
}

/// A Cloudflare Pages project name: letters, digits and hyphens, not at either end.
pub fn valid_project_name(value: &str) -> bool {
    let bytes = value.as_bytes();
    (1..=58).contains(&bytes.len())
        && !bytes[0].is_ascii_whitespace()
        && value.starts_with(|c: char| c.is_ascii_alphanumeric())
        && value.ends_with(|c: char| c.is_ascii_alphanumeric())
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// The Cloudflare API root. Asset upload endpoints live here, NOT under a project path.
const CLOUDFLARE_API: &str = "https://api.cloudflare.com/client/v4";
/// Boundary for the multipart deployment request; it must not occur inside any field value.
const DEPLOYMENT_BOUNDARY: &str = "----VeloctPagesBoundary4f3c9a1d";
/// Files that configure the deployment instead of being published as assets.
const CONFIGURATION_FILES: [&str; 2] = ["_headers", "_redirects"];
/// No Cloudflare request may hang the deployment for longer than this.
const REQUEST_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(120);

impl CloudflarePagesAdapter {
    pub fn new(
        target: FrozenTarget,
        token: impl Into<String>,
        client: std::sync::Arc<dyn HttpClient>,
    ) -> Self {
        Self {
            target,
            token: token.into(),
            client,
            poll_interval: std::time::Duration::from_secs(2),
            poll_limit: 45,
            create_missing_project: false,
        }
    }

    /// Allow this deploy to create the Pages project when the account does not have it.
    ///
    /// Only the explicit "create and deploy" confirmation in the window turns this on.
    pub fn allowing_project_creation(mut self) -> Self {
        self.create_missing_project = true;
        self
    }

    /// Tests drive a fake client and must not sleep between polls.
    #[cfg(test)]
    pub(crate) fn fast_polling(mut self) -> Self {
        self.poll_interval = std::time::Duration::ZERO;
        self.poll_limit = 45;
        self
    }

    fn fail(&self, sub_target: SubTarget, message: impl Into<String>) -> VeloctError {
        VeloctError::Deploy {
            target: self.target.id.clone(),
            sub_target: sub_target.as_str().to_string(),
            message: message.into(),
        }
    }

    /// The account segment of the Pages API path.
    fn account_id(&self) -> Result<&str> {
        let account = self.target.account_id.as_deref().unwrap_or_default().trim();
        if !valid_account_id(account) {
            return Err(self.fail(
                SubTarget::Main,
                "Cloudflare 需要 32 位十六进制的账号 ID（控制台右侧 API 区域可复制）。它和项目名是两个不同的值，不能互相代替。",
            ));
        }
        Ok(account)
    }

    /// The project name for a sub-target.
    ///
    /// The works root may live in its own project, which is what makes it a genuinely different
    /// origin (`handoff.md` §10.4). It must never fall back to the main project: that would publish
    /// the works bodies over the main site.
    fn project_for(&self, sub_target: SubTarget) -> Result<String> {
        let name = match sub_target {
            SubTarget::Main => self.target.project.clone(),
            SubTarget::Works => self.target.works_project.clone(),
        };
        match name {
            Some(name) if valid_project_name(name.trim()) => Ok(name.trim().to_string()),
            Some(_) => Err(self.fail(
                sub_target,
                "Cloudflare 项目名称只能包含字母、数字和连字符，且不能以连字符开头或结尾。",
            )),
            None if sub_target == SubTarget::Works => Err(self.fail(
                sub_target,
                "没有配置 Cloudflare 作品站项目，作品子目标已跳过。",
            )),
            None => Err(self.fail(sub_target, "没有配置 Cloudflare 主站项目名称。")),
        }
    }

    /// `/accounts/{account id}/pages/projects/{project name}`, with the two kept apart.
    fn base(&self, sub_target: SubTarget) -> Result<String> {
        Ok(format!(
            "{CLOUDFLARE_API}/accounts/{}/pages/projects/{}",
            self.account_id()?,
            self.project_for(sub_target)?
        ))
    }

    /// The asset key for one file.
    ///
    /// Pages identifies an uploaded asset by a short opaque key: its own client hashes
    /// `base64(bytes) + extension` and keeps 32 hex characters. The key is only an identifier — the
    /// API never recomputes it — so the same width derived from SHA-256 is stable between the hash
    /// check, the upload and the manifest without adding a hash dependency.
    fn asset_key(file: &PushFile) -> String {
        let extension = file
            .relative_path
            .rsplit_once('.')
            .map(|(_, extension)| extension)
            .unwrap_or("");
        let mut material = Vec::with_capacity(file.bytes.len() + extension.len());
        material.extend_from_slice(&file.bytes);
        material.extend_from_slice(extension.as_bytes());
        veloct_core::sha256_hex(&material)[..32].to_string()
    }

    /// The content type Pages stores with the asset, so a browser gets the right `Content-Type`.
    fn content_type(path: &str) -> &'static str {
        let extension = path
            .rsplit_once('.')
            .map(|(_, extension)| extension.to_ascii_lowercase())
            .unwrap_or_default();
        match extension.as_str() {
            "html" | "htm" => "text/html",
            "css" => "text/css",
            "js" | "mjs" => "text/javascript",
            "json" | "map" | "webmanifest" => "application/json",
            "xml" => "application/xml",
            "txt" => "text/plain",
            "svg" => "image/svg+xml",
            "png" => "image/png",
            "jpg" | "jpeg" => "image/jpeg",
            "gif" => "image/gif",
            "webp" => "image/webp",
            "avif" => "image/avif",
            "ico" => "image/x-icon",
            "woff" => "font/woff",
            "woff2" => "font/woff2",
            "ttf" => "font/ttf",
            "otf" => "font/otf",
            "pdf" => "application/pdf",
            "wasm" => "application/wasm",
            _ => "application/octet-stream",
        }
    }

    /// The assets a deployment publishes. `_headers` and `_redirects` are configuration rather than
    /// content: they travel as form fields, never as assets.
    fn published_assets(payload: &PushPayload) -> Vec<&PushFile> {
        payload
            .files
            .iter()
            .filter(|file| !CONFIGURATION_FILES.contains(&file.relative_path.as_str()))
            .collect()
    }

    /// A short-lived token that authorizes the asset upload endpoints.
    fn upload_token(&self, sub_target: SubTarget) -> Result<String> {
        let token = self.request_upload_token(sub_target)?;
        if let Some(token) = token {
            return Ok(token);
        }
        // The project does not exist yet. Only the explicit confirmation in the window sets this,
        // and only then is it created — creating infrastructure is never a silent side effect.
        if !self.create_missing_project {
            let project = self.project_for(sub_target)?;
            return Err(self.fail(
                sub_target,
                format!(
                    "{CLOUDFLARE_PROJECT_MISSING}{project}|Cloudflare 账号里没有名为 {project} 的 Pages \
                     项目（错误码 8000007）。确认后会先创建这个项目，再推送本次构建。"
                ),
            ));
        }
        self.create_project(sub_target)?;
        self.request_upload_token(sub_target)?.ok_or_else(|| {
            self.fail(
                sub_target,
                "Cloudflare 项目已创建，但仍然拒绝签发上传令牌。请到控制台确认项目状态。",
            )
        })
    }

    /// `Ok(None)` means the project is missing rather than the request having failed.
    fn request_upload_token(&self, sub_target: SubTarget) -> Result<Option<String>> {
        let request = HttpRequest::get(format!("{}/upload-token", self.base(sub_target)?))
            .bearer(&self.token)
            .timeout(REQUEST_TIMEOUT);
        let response = self.client.execute(request)?;
        if !response.is_success() {
            let body = response.text();
            if response.status == 404 && body.contains("8000007") {
                return Ok(None);
            }
            return Err(self.fail(
                sub_target,
                format!(
                    "Cloudflare 拒绝签发上传令牌（HTTP {}）：{}",
                    response.status, body
                ),
            ));
        }
        let value: serde_json::Value = response
            .json()
            .map_err(|_| self.fail(sub_target, "Cloudflare 上传令牌的响应不是 JSON"))?;
        value
            .get("result")
            .and_then(|result| result.get("jwt"))
            .and_then(|jwt| jwt.as_str())
            .map(|jwt| Some(jwt.to_string()))
            .ok_or_else(|| self.fail(sub_target, "Cloudflare 上传令牌的响应里没有 jwt"))
    }

    /// Create the Pages project the payload names, so a first deploy does not need the console.
    ///
    /// `production_branch` is what the console would default to; a 409 means somebody else already
    /// created it, which is the state this call wanted.
    fn create_project(&self, sub_target: SubTarget) -> Result<()> {
        let project = self.project_for(sub_target)?;
        let request = HttpRequest::post(format!(
            "{CLOUDFLARE_API}/accounts/{}/pages/projects",
            self.account_id()?
        ))
        .bearer(&self.token)
        .json(serde_json::json!({ "name": project, "production_branch": "main" }))
        .timeout(REQUEST_TIMEOUT);
        let response = self.client.execute(request)?;
        if response.is_success() || response.status == 409 {
            return Ok(());
        }
        Err(self.fail(
            sub_target,
            format!(
                "Cloudflare 创建项目 {project} 失败（HTTP {}）：{}",
                response.status,
                response.text()
            ),
        ))
    }

    /// Which asset keys the project does not have yet.
    ///
    /// The real endpoint lives at `/pages/assets/check-missing`, outside the project path, and is
    /// authorized by the upload token. Asking the project path is what produced HTTP 405.
    fn missing_keys(
        &self,
        sub_target: SubTarget,
        jwt: &str,
        assets: &[&PushFile],
    ) -> Result<Vec<String>> {
        if assets.is_empty() {
            return Ok(Vec::new());
        }
        let hashes: Vec<String> = assets.iter().map(|file| Self::asset_key(file)).collect();
        let request = HttpRequest::post(format!("{CLOUDFLARE_API}/pages/assets/check-missing"))
            .bearer(jwt)
            .json(serde_json::json!({ "hashes": hashes }))
            .timeout(REQUEST_TIMEOUT);

        let response = self.client.execute(request)?;
        if !response.is_success() {
            return Err(self.fail(
                sub_target,
                format!(
                    "Cloudflare rejected the hash check with HTTP {}: {}",
                    response.status,
                    response.text()
                ),
            ));
        }

        let value: serde_json::Value = response
            .json()
            .map_err(|_| self.fail(sub_target, "Cloudflare returned a hash check that is not JSON"))?;
        Ok(value
            .get("result")
            .and_then(|result| result.as_array())
            .map(|items| {
                items
                    .iter()
                    .filter_map(|item| item.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default())
    }

    /// Upload one asset's bytes as base64, keyed by its asset key.
    fn upload_asset(&self, sub_target: SubTarget, jwt: &str, file: &PushFile) -> Result<()> {
        let body = serde_json::json!([{
            "key": Self::asset_key(file),
            "value": STANDARD.encode(&file.bytes),
            "metadata": { "contentType": Self::content_type(&file.relative_path) },
            "base64": true,
        }]);
        let request = HttpRequest::post(format!("{CLOUDFLARE_API}/pages/assets/upload"))
            .bearer(jwt)
            .json(body)
            .timeout(REQUEST_TIMEOUT);

        let response = self.client.execute(request)?;
        if response.is_success() {
            return Ok(());
        }
        Err(self.fail(
            sub_target,
            format!(
                "Cloudflare rejected the upload of {} with HTTP {}: {}",
                file.relative_path,
                response.status,
                response.text()
            ),
        ))
    }

    /// The manifest maps each published path to its asset key. `_headers` and `_redirects` are
    /// excluded, exactly as Cloudflare's own client excludes them.
    fn manifest(payload: &PushPayload) -> BTreeMap<String, String> {
        Self::published_assets(payload)
            .into_iter()
            .map(|file| (format!("/{}", file.relative_path), Self::asset_key(file)))
            .collect()
    }

    /// The deployment request body. The endpoint takes `multipart/form-data`, so the fields are
    /// hand-encoded rather than sent as JSON.
    fn deployment_body(payload: &PushPayload, manifest: &str) -> Vec<u8> {
        fn field(body: &mut Vec<u8>, name: &str, value: &[u8]) {
            body.extend_from_slice(
                format!(
                    "--{DEPLOYMENT_BOUNDARY}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n"
                )
                .as_bytes(),
            );
            body.extend_from_slice(value);
            body.extend_from_slice(b"\r\n");
        }

        fn file_field(body: &mut Vec<u8>, name: &str, value: &[u8]) {
            body.extend_from_slice(
                format!(
                    "--{DEPLOYMENT_BOUNDARY}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"{name}\"\r\nContent-Type: text/plain\r\n\r\n"
                )
                .as_bytes(),
            );
            body.extend_from_slice(value);
            body.extend_from_slice(b"\r\n");
        }

        let mut body = Vec::new();
        field(&mut body, "manifest", manifest.as_bytes());
        field(&mut body, "commit_message", b"Veloct deployment");
        for file in &payload.files {
            if CONFIGURATION_FILES.contains(&file.relative_path.as_str()) {
                file_field(&mut body, &file.relative_path, &file.bytes);
            }
        }
        body.extend_from_slice(format!("--{DEPLOYMENT_BOUNDARY}--\r\n").as_bytes());
        body
    }

    /// Start the deployment and return its id together with the URL Pages reported.
    fn create_deployment(
        &self,
        sub_target: SubTarget,
        body: Vec<u8>,
    ) -> Result<(String, Option<String>)> {
        let request = HttpRequest::post(format!("{}/deployments", self.base(sub_target)?))
            .bearer(&self.token)
            .header(
                "Content-Type",
                format!("multipart/form-data; boundary={DEPLOYMENT_BOUNDARY}"),
            )
            .bytes(body)
            .timeout(REQUEST_TIMEOUT);

        let response = self.client.execute(request)?;
        if !response.is_success() {
            return Err(self.fail(
                sub_target,
                format!(
                    "Cloudflare rejected the deployment with HTTP {}: {}",
                    response.status,
                    response.text()
                ),
            ));
        }

        let value: serde_json::Value = response
            .json()
            .map_err(|_| self.fail(sub_target, "Cloudflare 部署响应不是 JSON"))?;
        let result = value.get("result");
        let id = result
            .and_then(|result| result.get("id"))
            .and_then(|id| id.as_str())
            .map(str::to_string)
            .ok_or_else(|| self.fail(sub_target, "Cloudflare 部署响应里没有部署 id"))?;
        let url = result
            .and_then(|result| result.get("url"))
            .and_then(|url| url.as_str())
            .map(str::to_string);
        Ok((id, url))
    }

    /// Wait for the deployment's final stage. "Accepted" is not "published": the create call only
    /// queues the work, so a stage that failed or never finished must not be reported as success.
    fn await_deployment(&self, sub_target: SubTarget, id: &str) -> Result<Option<String>> {
        for _ in 0..self.poll_limit {
            std::thread::sleep(self.poll_interval);
            let request = HttpRequest::get(format!("{}/deployments/{id}", self.base(sub_target)?))
                .bearer(&self.token)
                .timeout(REQUEST_TIMEOUT);
            let Ok(response) = self.client.execute(request) else {
                continue;
            };
            if !response.is_success() {
                continue;
            }
            let Ok(value) = response.json::<serde_json::Value>() else {
                continue;
            };
            let Some(result) = value.get("result") else {
                continue;
            };
            let stage = result.get("latest_stage");
            let name = stage
                .and_then(|stage| stage.get("name"))
                .and_then(|name| name.as_str())
                .unwrap_or_default();
            let status = stage
                .and_then(|stage| stage.get("status"))
                .and_then(|status| status.as_str())
                .unwrap_or_default();
            if status == "failure" {
                return Err(self.fail(
                    sub_target,
                    "Cloudflare 报告这次部署失败，请到控制台查看日志。",
                ));
            }
            if name == "deploy" && status == "success" {
                return Ok(result
                    .get("url")
                    .and_then(|url| url.as_str())
                    .map(str::to_string));
            }
        }
        Err(self.fail(
            sub_target,
            "Cloudflare 部署在等待时间内没有完成，请到控制台确认结果。",
        ))
    }
}

impl DeployAdapter for CloudflarePagesAdapter {
    fn target(&self) -> &FrozenTarget {
        &self.target
    }

    fn capabilities(&self) -> DeployCapabilities {
        DeployCapabilities {
            verified: true,
            automatic: true,
            needs_credential: true,
        }
    }

    fn push(&self, payload: &PushPayload) -> Result<PushOutcome> {
        let sub_target = payload.sub_target;
        // Both path segments are resolved before the first request: a bad target must not half-push.
        let project = self.project_for(sub_target)?;
        self.base(sub_target)?;

        let jwt = self.upload_token(sub_target)?;
        let assets = Self::published_assets(payload);
        let missing = self.missing_keys(sub_target, &jwt, &assets)?;
        // Only assets the project does not have yet are uploaded, so re-publishing a mostly
        // unchanged site sends almost nothing.
        for file in &assets {
            if missing.contains(&Self::asset_key(file)) {
                self.upload_asset(sub_target, &jwt, file)?;
            }
        }

        let manifest = serde_json::to_string(&Self::manifest(payload))
            .map_err(|error| self.fail(sub_target, format!("无法序列化部署清单：{error}")))?;
        let body = Self::deployment_body(payload, &manifest);
        let (id, url) = self.create_deployment(sub_target, body)?;
        let url = self
            .await_deployment(sub_target, &id)?
            .or(url)
            .or_else(|| Some(format!("https://{project}.pages.dev")));

        Ok(PushOutcome {
            files: payload.file_count(),
            message: format!(
                "deployed {} files to Cloudflare Pages project {project}",
                payload.file_count()
            ),
            url,
            manual: false,
        })
    }

    fn test_connection(&self) -> Result<String> {
        let project = self.project_for(SubTarget::Main)?;
        let request = HttpRequest::get(self.base(SubTarget::Main)?).bearer(&self.token);
        let response = self.client.execute(request)?;
        if response.is_success() {
            return Ok(format!("Cloudflare project {project} is reachable"));
        }
        Err(self.fail(
            SubTarget::Main,
            format!(
                "Cloudflare rejected the project check with HTTP {}: {}",
                response.status,
                response.text()
            ),
        ))
    }
}

/// A manual export adapter.
///
/// `handoff.md` §14.11 says 1Panel is not an automatic adapter, and ADR-0012 records the same for
/// EdgeOne until its upload API is verified. This adapter's whole job is to say so, and to report
/// where the payload is.
pub struct ManualExportAdapter {
    target: FrozenTarget,
}

impl ManualExportAdapter {
    pub fn new(target: FrozenTarget) -> Self {
        Self { target }
    }
}

impl DeployAdapter for ManualExportAdapter {
    fn target(&self) -> &FrozenTarget {
        &self.target
    }

    fn capabilities(&self) -> DeployCapabilities {
        DeployCapabilities {
            // A manual export has no protocol to verify, so there is nothing unverified about it.
            verified: true,
            automatic: false,
            needs_credential: false,
        }
    }

    fn push(&self, payload: &PushPayload) -> Result<PushOutcome> {
        Ok(PushOutcome {
            files: 0,
            message: format!(
                "{}: export dist/{} ({} files, {} bytes) and upload it manually",
                self.target.kind.label(),
                payload.sub_target.as_str(),
                payload.file_count(),
                payload.total_bytes()
            ),
            url: if payload.sub_target == SubTarget::Works {
                self.target.works_origin.clone()
            } else {
                None
            },
            // The contract requires this to be visible rather than reported as a deployment.
            manual: true,
        })
    }

    fn test_connection(&self) -> Result<String> {
        Ok(format!(
            "{} takes a manual upload, so there is nothing to connect to",
            self.target.kind.label()
        ))
    }
}

/// The result of a manual export, listing what the user should upload.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExportManifest {
    pub target_id: String,
    pub kind: TargetKind,
    /// The main root's path and file count.
    pub main: ExportRoot,
    /// The works root, when the target has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub works: Option<ExportRoot>,
    /// Whether the target has no independent works origin
    /// (`handoff.md` §10.5: a target without one is degraded).
    pub degraded: bool,
}

/// One root in an export manifest.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExportRoot {
    /// The path as the user sees it, relative to the project.
    pub path: String,
    pub files: usize,
    pub bytes: usize,
}

impl ExportManifest {
    /// Build the manifest a 1Panel or EdgeOne user uploads from.
    pub fn build(
        target: &FrozenTarget,
        main: &PushPayload,
        works: Option<&PushPayload>,
    ) -> Self {
        let relative = |root: &Path| {
            root.to_string_lossy()
                .replace('\\', "/")
                .replace("//", "/")
        };
        Self {
            target_id: target.id.clone(),
            kind: target.kind,
            main: ExportRoot {
                path: relative(&main.root),
                files: main.file_count(),
                bytes: main.total_bytes(),
            },
            works: works.map(|payload| ExportRoot {
                path: relative(&payload.root),
                files: payload.file_count(),
                bytes: payload.total_bytes(),
            }),
            degraded: target.is_degraded(),
        }
    }

    /// Whether both roots are present.
    pub fn has_both_roots(&self) -> bool {
        self.works.is_some()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::target::TargetConfig;
    use tempfile::TempDir;
    use veloct_core::http::FakeHttpClient;

    fn frozen(kind: TargetKind, project: &str) -> FrozenTarget {
        let mut config = TargetConfig::new("t", kind);
        if kind == TargetKind::CloudflarePages {
            // A real account id, because the adapter refuses to build a URL without one.
            config.account_id = Some("0123456789abcdef0123456789abcdef".to_string());
        }
        config.project = Some(project.to_string());
        FrozenTarget::from(&config)
    }

    /// A main project and a DIFFERENT works project, which is the only shape that keeps the two
    /// publish roots on separate origins.
    fn frozen_with_works(project: &str, works: &str) -> FrozenTarget {
        let mut config = TargetConfig::new("t", TargetKind::CloudflarePages);
        config.account_id = Some("0123456789abcdef0123456789abcdef".to_string());
        config.project = Some(project.to_string());
        config.works_project = Some(works.to_string());
        FrozenTarget::from(&config)
    }

    fn write_root(dir: &Path, files: &[(&str, &str)]) {
        for (relative, contents) in files {
            let path = dir.join(relative);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, contents).unwrap();
        }
    }

    #[test]
    fn reading_a_publish_root_collects_every_file() {
        let dir = TempDir::new().unwrap();
        write_root(
            dir.path(),
            &[("index.html", "<html></html>"), ("assets/app.js", "// app")],
        );

        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();
        assert_eq!(payload.file_count(), 2);
        assert_eq!(payload.paths(), vec!["assets/app.js", "index.html"]);
        assert!(payload.total_bytes() > 0);
    }

    #[test]
    fn reading_a_root_that_does_not_exist_is_an_error_not_an_empty_payload() {
        // Pushing an empty site would report success while taking the live site down.
        let dir = TempDir::new().unwrap();
        let error = PushPayload::read(SubTarget::Main, &dir.path().join("absent")).unwrap_err();
        assert!(error.to_string().contains("does not exist"), "{error}");
    }

    #[test]
    fn reading_an_empty_root_is_refused_for_the_same_reason() {
        let dir = TempDir::new().unwrap();
        let error = PushPayload::read(SubTarget::Main, dir.path()).unwrap_err();
        assert!(error.to_string().contains("is empty"), "{error}");
    }

    #[test]
    fn a_push_file_computes_its_own_hash() {
        let file = PushFile::new("a.txt", b"hello".to_vec());
        assert_eq!(file.sha256, veloct_core::sha256_hex(b"hello"));
        assert_eq!(file.size(), 5);
    }

    #[test]
    fn an_adapter_pushes_one_root_and_reports_it() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();

        let adapter = MemoryAdapter::new(frozen(TargetKind::CloudflarePages, "my-site"));
        let outcome = adapter.push(&payload).unwrap();

        assert!(!outcome.manual);
        assert_eq!(outcome.files, 1);
        assert!(outcome.message.contains("pushed"), "{}", outcome.message);
        assert_eq!(adapter.push_count(SubTarget::Main), 1);
    }

    #[test]
    fn a_failing_sub_target_does_not_affect_the_other_one() {
        // handoff.md section 14.12: the two roots fail independently.
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Works, dir.path()).unwrap();

        let adapter = MemoryAdapter::new(frozen(TargetKind::CloudflarePages, "my-site"));
        adapter.fail_sub_target(SubTarget::Works, "the works project does not exist");

        let error = adapter.push(&payload).unwrap_err();
        assert!(error.to_string().contains("works project does not exist"), "{error}");
        assert_eq!(adapter.push_count(SubTarget::Works), 0);

        // The main root still works, which is the property the roll-up depends on.
        let main = PushPayload::read(SubTarget::Main, dir.path()).unwrap();
        assert!(adapter.push(&main).is_ok());
        assert_eq!(adapter.push_count(SubTarget::Main), 1);
    }

    #[test]
    fn a_failure_can_be_cleared_so_a_re_send_can_succeed() {
        // handoff.md section 14.13: the user re-publishes the failed sub-target.
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Works, dir.path()).unwrap();

        let adapter = MemoryAdapter::new(frozen(TargetKind::CloudflarePages, "s"));
        adapter.fail_sub_target(SubTarget::Works, "temporary");
        assert!(adapter.push(&payload).is_err());

        adapter.clear_failures();
        assert!(adapter.push(&payload).is_ok());
        assert_eq!(adapter.push_count(SubTarget::Works), 1);
    }

    #[test]
    fn a_manual_adapter_reports_an_export_rather_than_a_deployment() {
        // handoff.md section 14.11 and ADR-0012.
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();

        let adapter = ManualExportAdapter::new(frozen(TargetKind::OnePanel, "panel"));
        let outcome = adapter.push(&payload).unwrap();

        assert!(outcome.manual, "a manual target must say so");
        assert_eq!(outcome.files, 0, "nothing was sent");
        assert!(outcome.message.contains("manual"), "{}", outcome.message);
        assert!(!adapter.capabilities().automatic);
    }

    #[test]
    fn a_memory_adapter_can_stand_in_for_a_manual_target_too() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();

        let adapter = MemoryAdapter::manual(frozen(TargetKind::EdgeOneMainland, "cn"));
        let outcome = adapter.push(&payload).unwrap();
        assert!(outcome.manual);
        assert!(!adapter.capabilities().automatic);
        // The verified protocol can still be explicitly simulated as a manual export.
        assert!(adapter.capabilities().verified);
    }

    #[test]
    fn capabilities_report_honestly_for_each_kind() {
        let memory = MemoryAdapter::new(frozen(TargetKind::CloudflarePages, "s"));
        assert!(memory.capabilities().verified);
        assert!(memory.capabilities().automatic);

        let edgeone = MemoryAdapter::new(frozen(TargetKind::EdgeOneInternational, "intl"));
        assert!(edgeone.capabilities().verified, "official Makers SDK protocol verified");
    }

    use veloct_core::http::{HttpBody, HttpMethod};

    const ACCOUNT_ID: &str = "0123456789abcdef0123456789abcdef";
    const PROJECT_BASE: &str =
        "https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/pages/projects";
    const ASSET_BASE: &str = "https://api.cloudflare.com/client/v4/pages/assets";
    const DEPLOYMENT_CREATED: &str = r#"{"result":{"id":"dep-1","url":"https://my-site.pages.dev","latest_stage":{"name":"deploy","status":"success"}}}"#;
    const DEPLOYMENT_POLLED: &str = r#"{"result":{"url":"https://my-site.pages.dev","latest_stage":{"name":"deploy","status":"success"}}}"#;

    /// The two responses every Cloudflare push needs before it can reach the deployment.
    fn cloudflare_intro() -> FakeHttpClient {
        FakeHttpClient::new()
            .on_method_and_url(
                HttpMethod::Get,
                "/upload-token",
                200,
                r#"{"result":{"jwt":"upload-jwt"}}"#,
            )
            .on_method_and_url(HttpMethod::Get, "/deployments/", 200, DEPLOYMENT_POLLED)
    }

    fn cloudflare_adapter(client: &FakeHttpClient) -> CloudflarePagesAdapter {
        CloudflarePagesAdapter::new(
            frozen(TargetKind::CloudflarePages, "my-site"),
            "token",
            std::sync::Arc::new(client.clone()),
        )
        .fast_polling()
    }

    #[test]
    fn a_missing_project_is_reported_with_a_marker_and_never_created_unasked() {
        // Creating a Pages project is an account-level side effect, so the default deploy stops and
        // names the project instead of creating it.
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();

        let client = FakeHttpClient::new().on_method_and_url(
            HttpMethod::Get,
            "/upload-token",
            404,
            r#"{"result":null,"success":false,"errors":[{"code":8000007,"message":"Project not found. The specified project name does not match any of your existing projects."}]}"#,
        );
        let error = cloudflare_adapter(&client).push(&payload).unwrap_err().to_string();

        assert!(error.contains(CLOUDFLARE_PROJECT_MISSING), "{error}");
        assert!(error.contains("my-site"), "{error}");
        let calls = client.recorded();
        assert_eq!(calls.len(), 1, "the deploy stops before touching the project");
        assert!(
            calls.iter().all(|call| !call.url.ends_with("/pages/projects")),
            "no project may be created without confirmation"
        );
    }

    #[test]
    fn a_confirmed_missing_project_is_created_and_then_deployed() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();
        let key = CloudflarePagesAdapter::asset_key(&payload.files[0]);

        let client = FakeHttpClient::new()
            .on_method_and_url(
                HttpMethod::Get,
                "/upload-token",
                404,
                r#"{"success":false,"errors":[{"code":8000007,"message":"Project not found."}]}"#,
            )
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/projects",
                201,
                r#"{"result":{"name":"my-site"}}"#,
            )
            .on_method_and_url(
                HttpMethod::Get,
                "/upload-token",
                200,
                r#"{"result":{"jwt":"upload-jwt"}}"#,
            )
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/check-missing",
                200,
                format!(r#"{{"result":["{key}"]}}"#),
            )
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/upload",
                200,
                r#"{"success":true}"#,
            )
            .on_method_and_url(HttpMethod::Post, "/deployments", 200, DEPLOYMENT_CREATED)
            .on_method_and_url(HttpMethod::Get, "/deployments/", 200, DEPLOYMENT_POLLED);

        let adapter = CloudflarePagesAdapter::new(
            frozen(TargetKind::CloudflarePages, "my-site"),
            "token",
            std::sync::Arc::new(client.clone()),
        )
        .allowing_project_creation()
        .fast_polling();
        let outcome = adapter.push(&payload).unwrap();
        assert_eq!(outcome.url.as_deref(), Some("https://my-site.pages.dev"));

        let create = client
            .recorded()
            .into_iter()
            .find(|call| call.url.ends_with("/accounts/0123456789abcdef0123456789abcdef/pages/projects"))
            .expect("the confirmed run creates the project");
        assert_eq!(create.method, HttpMethod::Post);
        match &create.body {
            HttpBody::Json(value) => {
                assert_eq!(value["name"].as_str(), Some("my-site"));
                assert_eq!(value["production_branch"].as_str(), Some("main"));
            }
            other => panic!("creating a project must send JSON, got {other:?}"),
        }
    }

    #[test]
    fn the_cloudflare_adapter_only_uploads_the_missing_hashes() {
        // The documented sequence sends the asset keys first, which is what makes a re-publish of a
        // mostly-unchanged site cheap.
        let dir = TempDir::new().unwrap();
        write_root(
            dir.path(),
            &[("index.html", "<html>"), ("assets/app.js", "// app")],
        );
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();
        let known = CloudflarePagesAdapter::asset_key(&payload.files[0]);

        let client = cloudflare_intro()
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/check-missing",
                200,
                format!(r#"{{"result":["{known}"]}}"#),
            )
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/upload",
                200,
                r#"{"success":true}"#,
            )
            .on_method_and_url(
                HttpMethod::Post,
                "/deployments",
                200,
                DEPLOYMENT_CREATED,
            );

        let outcome = cloudflare_adapter(&client).push(&payload).unwrap();
        assert_eq!(outcome.files, 2, "the whole site is reported, not just the upload");
        assert_eq!(outcome.url.as_deref(), Some("https://my-site.pages.dev"));

        let uploads: Vec<_> = client
            .recorded()
            .into_iter()
            .filter(|request| request.url == format!("{ASSET_BASE}/upload"))
            .collect();
        assert_eq!(uploads.len(), 1, "only the asset Cloudflare does not have");
        match &uploads[0].body {
            HttpBody::Json(value) => {
                assert_eq!(value[0]["key"].as_str(), Some(known.as_str()));
            }
            other => panic!("the upload must be JSON, got {other:?}"),
        }
    }

    #[test]
    fn the_cloudflare_adapter_uploads_then_creates_a_deployment() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();
        let key = CloudflarePagesAdapter::asset_key(&payload.files[0]);

        let client = cloudflare_intro()
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/check-missing",
                200,
                format!(r#"{{"result":["{key}"]}}"#),
            )
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/upload",
                200,
                r#"{"success":true}"#,
            )
            .on_method_and_url(HttpMethod::Post, "/deployments", 200, DEPLOYMENT_CREATED);

        let outcome = cloudflare_adapter(&client).push(&payload).unwrap();
        assert!(!outcome.manual);
        assert_eq!(outcome.files, 1);
        assert_eq!(outcome.url.as_deref(), Some("https://my-site.pages.dev"));

        let urls: Vec<String> = client
            .recorded()
            .into_iter()
            .map(|request| request.url)
            .collect();
        assert_eq!(
            urls,
            vec![
                format!("{PROJECT_BASE}/my-site/upload-token"),
                format!("{ASSET_BASE}/check-missing"),
                format!("{ASSET_BASE}/upload"),
                format!("{PROJECT_BASE}/my-site/deployments"),
                format!("{PROJECT_BASE}/my-site/deployments/dep-1"),
            ],
            "the documented order: token, hash check, upload, deploy, status"
        );
    }

    #[test]
    fn the_cloudflare_adapter_sends_the_api_token_and_the_upload_token_to_their_own_endpoints() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();
        let key = CloudflarePagesAdapter::asset_key(&payload.files[0]);

        let client = cloudflare_intro()
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/check-missing",
                200,
                format!(r#"{{"result":["{key}"]}}"#),
            )
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/upload",
                200,
                r#"{"success":true}"#,
            )
            .on_method_and_url(HttpMethod::Post, "/deployments", 200, DEPLOYMENT_CREATED);

        cloudflare_adapter(&client).push(&payload).unwrap();

        for request in client.recorded() {
            let authorization = request
                .headers
                .iter()
                .find(|(name, _)| name.eq_ignore_ascii_case("Authorization"))
                .map(|(_, value)| value.clone())
                .unwrap_or_default();
            if request.url.starts_with(ASSET_BASE) {
                assert_eq!(
                    authorization, "Bearer upload-jwt",
                    "asset calls use the short-lived upload token: {}",
                    request.url
                );
            } else {
                assert_eq!(
                    authorization, "Bearer token",
                    "account calls use the saved credential: {}",
                    request.url
                );
            }
        }
    }

    #[test]
    fn the_cloudflare_adapter_reports_a_rejected_hash_check() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();

        let client = cloudflare_intro().on_method_and_url(
            HttpMethod::Post,
            "/pages/assets/check-missing",
            403,
            "the token lacks Pages:Edit",
        );
        let error = cloudflare_adapter(&client).push(&payload).unwrap_err();
        assert!(error.to_string().contains("403"), "{error}");
        assert!(error.to_string().contains("Pages:Edit"), "{error}");
    }

    #[test]
    fn the_cloudflare_adapter_reports_a_rejected_upload() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();
        let key = CloudflarePagesAdapter::asset_key(&payload.files[0]);

        let client = cloudflare_intro()
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/check-missing",
                200,
                format!(r#"{{"result":["{key}"]}}"#),
            )
            .on_method_and_url(HttpMethod::Post, "/pages/assets/upload", 500, "internal error");

        let error = cloudflare_adapter(&client).push(&payload).unwrap_err();
        assert!(error.to_string().contains("500"), "{error}");
        assert!(error.to_string().contains("index.html"), "{error}");
    }

    #[test]
    fn the_cloudflare_adapter_does_not_upload_when_every_key_is_known() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();

        let client = cloudflare_intro()
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/check-missing",
                200,
                r#"{"result":[]}"#,
            )
            .on_method_and_url(HttpMethod::Post, "/deployments", 200, DEPLOYMENT_CREATED);
        cloudflare_adapter(&client).push(&payload).unwrap();

        let uploads = client
            .recorded()
            .iter()
            .filter(|request| request.url == format!("{ASSET_BASE}/upload"))
            .count();
        assert_eq!(uploads, 0, "nothing needed uploading");
    }

    #[test]
    fn a_failed_deployment_stage_is_reported_as_a_failure() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();

        let client = FakeHttpClient::new()
            .on_method_and_url(
                HttpMethod::Get,
                "/upload-token",
                200,
                r#"{"result":{"jwt":"upload-jwt"}}"#,
            )
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/check-missing",
                200,
                r#"{"result":[]}"#,
            )
            .on_method_and_url(HttpMethod::Post, "/deployments", 200, DEPLOYMENT_CREATED)
            .on_method_and_url(
                HttpMethod::Get,
                "/deployments/",
                200,
                r#"{"result":{"latest_stage":{"name":"deploy","status":"failure"}}}"#,
            );

        let error = cloudflare_adapter(&client).push(&payload).unwrap_err();
        assert!(error.to_string().contains("失败"), "{error}");
    }

    #[test]
    fn a_deployment_that_never_finishes_is_not_reported_as_success() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();

        let client = FakeHttpClient::new()
            .on_method_and_url(
                HttpMethod::Get,
                "/upload-token",
                200,
                r#"{"result":{"jwt":"upload-jwt"}}"#,
            )
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/check-missing",
                200,
                r#"{"result":[]}"#,
            )
            .on_method_and_url(HttpMethod::Post, "/deployments", 200, DEPLOYMENT_CREATED)
            .on_method_and_url(
                HttpMethod::Get,
                "/deployments/",
                200,
                r#"{"result":{"latest_stage":{"name":"queued","status":"idle"}}}"#,
            );

        let error = cloudflare_adapter(&client).push(&payload).unwrap_err();
        assert!(error.to_string().contains("没有完成"), "{error}");
    }

    #[test]
    fn a_connection_test_reports_success_and_uses_the_project_endpoint() {
        let client = FakeHttpClient::new().on_method_and_url(
            HttpMethod::Get,
            "/pages/projects",
            200,
            "{}",
        );
        let message = cloudflare_adapter(&client).test_connection().unwrap();
        assert!(message.contains("my-site"), "{message}");
        let requests = client.recorded();
        assert_eq!(requests.len(), 1, "a connection test only reads");
        assert_eq!(requests[0].url, format!("{PROJECT_BASE}/my-site"));
    }

    #[test]
    fn a_connection_test_reports_the_failure_reason() {
        // handoff.md section 14.13: the UI shows the failure reason.
        let client = FakeHttpClient::new().on_method_and_url(
            HttpMethod::Get,
            "/pages/projects",
            404,
            "project not found",
        );
        let error = cloudflare_adapter(&client).test_connection().unwrap_err();
        assert!(error.to_string().contains("project not found"), "{error}");
    }

    #[test]
    fn the_cloudflare_url_keeps_the_account_id_and_the_project_name_apart() {
        // The real deployment answered HTTP 404 code 10404 because one string was used as BOTH the
        // account path segment and the project path segment. The URL is the contract here.
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();
        let client = cloudflare_intro()
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/check-missing",
                200,
                r#"{"result":[]}"#,
            )
            .on_method_and_url(HttpMethod::Post, "/deployments", 200, DEPLOYMENT_CREATED);
        cloudflare_adapter(&client).push(&payload).unwrap();

        for request in client.recorded() {
            let expected = if request.url.starts_with(ASSET_BASE) {
                ASSET_BASE
            } else {
                PROJECT_BASE
            };
            assert!(
                request.url.starts_with(expected),
                "unexpected Cloudflare URL: {}",
                request.url
            );
            assert!(
                !request.url.contains(&format!("accounts/{}/pages/projects/{}", "my-site", "my-site")),
                "the project must never be used as the account: {}",
                request.url
            );
        }
        assert!(PROJECT_BASE.contains(ACCOUNT_ID));
    }

    #[test]
    fn works_are_pushed_to_the_works_project_and_never_to_the_main_one() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Works, dir.path()).unwrap();
        let client = cloudflare_intro()
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/check-missing",
                200,
                r#"{"result":[]}"#,
            )
            .on_method_and_url(HttpMethod::Post, "/deployments", 200, DEPLOYMENT_CREATED);

        let adapter = CloudflarePagesAdapter::new(
            frozen_with_works("my-site", "my-works"),
            "token",
            std::sync::Arc::new(client.clone()),
        )
        .fast_polling();
        adapter.push(&payload).unwrap();

        for request in client.recorded() {
            if request.url.starts_with(ASSET_BASE) {
                continue;
            }
            assert!(
                request.url.contains("/pages/projects/my-works"),
                "works must never be published over the main project: {}",
                request.url
            );
        }
    }

    #[test]
    fn the_deployment_is_multipart_and_keeps_configuration_out_of_the_manifest() {
        let dir = TempDir::new().unwrap();
        write_root(
            dir.path(),
            &[("index.html", "<html>"), ("_headers", "/*\n  X-Frame-Options: DENY\n")],
        );
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();
        let client = cloudflare_intro()
            .on_method_and_url(
                HttpMethod::Post,
                "/pages/assets/check-missing",
                200,
                r#"{"result":[]}"#,
            )
            .on_method_and_url(HttpMethod::Post, "/deployments", 200, DEPLOYMENT_CREATED);
        cloudflare_adapter(&client).push(&payload).unwrap();

        let request = client
            .recorded()
            .into_iter()
            .find(|request| request.url.ends_with("/deployments"))
            .expect("the deployment request");
        assert!(
            request.headers.iter().any(|(name, value)| {
                name.eq_ignore_ascii_case("Content-Type")
                    && value.starts_with("multipart/form-data; boundary=")
            }),
            "the deployment endpoint takes form data"
        );
        let HttpBody::Bytes(body) = &request.body else {
            panic!("the deployment body must be raw bytes, got {:?}", request.body);
        };
        let text = String::from_utf8_lossy(body);
        assert!(text.contains("name=\"manifest\""), "{text}");
        assert!(text.contains("name=\"_headers\"; filename=\"_headers\""), "{text}");
        assert!(text.contains("X-Frame-Options: DENY"), "the file body travels with it");
        let manifest = text
            .split("name=\"manifest\"")
            .nth(1)
            .and_then(|rest| rest.split("\r\n\r\n").nth(1))
            .and_then(|rest| rest.split("\r\n--").next())
            .expect("the manifest field");
        assert!(manifest.contains("/index.html"), "{manifest}");
        assert!(!manifest.contains("/_headers"), "configuration is not an asset: {manifest}");
    }

    #[test]
    fn the_asset_key_is_short_stable_and_distinguishes_extensions() {
        let html = PushFile::new("index.html", b"<html>".to_vec());
        let same = PushFile::new("index.html", b"<html>".to_vec());
        let as_text = PushFile::new("index.txt", b"<html>".to_vec());
        let key = CloudflarePagesAdapter::asset_key(&html);
        assert_eq!(key.len(), 32, "Pages stores 32 hex characters per asset");
        assert!(key.bytes().all(|byte| byte.is_ascii_hexdigit()), "{key}");
        assert_eq!(key, CloudflarePagesAdapter::asset_key(&same));
        assert_ne!(
            key,
            CloudflarePagesAdapter::asset_key(&as_text),
            "the extension is part of the key, as it is for Cloudflare's own client"
        );
    }

    #[test]
    fn a_cloudflare_target_without_an_account_id_fails_before_any_request() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Main, dir.path()).unwrap();
        let client = FakeHttpClient::new()
            .on_method_and_url(HttpMethod::Post, "/pages/assets/check-missing", 200, r#"{"result":[]}"#);

        let mut config = TargetConfig::new("t", TargetKind::CloudflarePages);
        // The legacy shape: a project name and no account id. It must not be reused as the account.
        config.project = Some("my-site".to_string());
        let adapter = CloudflarePagesAdapter::new(
            FrozenTarget::from(&config),
            "token",
            std::sync::Arc::new(client.clone()),
        );

        let error = adapter.push(&payload).unwrap_err();
        assert!(error.to_string().contains("账号 ID"), "{error}");
        assert!(client.recorded().is_empty(), "no request may be sent");
    }

    #[test]
    fn a_works_payload_without_a_works_project_fails_before_any_request() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let payload = PushPayload::read(SubTarget::Works, dir.path()).unwrap();
        let client = FakeHttpClient::new()
            .on_method_and_url(HttpMethod::Post, "/pages/assets/check-missing", 200, r#"{"result":[]}"#);

        let adapter = CloudflarePagesAdapter::new(
            frozen(TargetKind::CloudflarePages, "my-site"),
            "token",
            std::sync::Arc::new(client.clone()),
        );
        let error = adapter.push(&payload).unwrap_err();
        assert!(error.to_string().contains("作品站项目"), "{error}");
        assert!(client.recorded().is_empty(), "no request may be sent");
    }

    #[test]
    fn cloudflare_identifiers_are_validated_by_their_own_rules() {
        assert!(valid_account_id("0123456789abcdef0123456789abcdef"));
        for bad in ["", "my-site", "0123", "0123456789abcdef0123456789abcdeg"] {
            assert!(!valid_account_id(bad), "{bad}");
        }
        assert!(valid_project_name("my-site"));
        for bad in ["", "-site", "site-", "my site", "my.site", "https://x.pages.dev"] {
            assert!(!valid_project_name(bad), "{bad}");
        }
    }

    #[test]
    fn a_manual_adapter_has_nothing_to_connect_to() {
        let adapter = ManualExportAdapter::new(frozen(TargetKind::OnePanel, "panel"));
        let message = adapter.test_connection().unwrap();
        assert!(message.contains("manual"), "{message}");
        assert!(adapter.capabilities().verified);
    }

    #[test]
    fn an_export_manifest_names_both_roots_and_marks_a_degraded_target() {
        // handoff.md section 14.11: the user uploads dist/site and dist/works themselves.
        let dir = TempDir::new().unwrap();
        let main_root = dir.path().join("dist/site");
        let works_root = dir.path().join("dist/works");
        write_root(&main_root, &[("index.html", "<html>")]);
        write_root(&works_root, &[("demo/index.html", "<html>")]);

        let main = PushPayload::read(SubTarget::Main, &main_root).unwrap();
        let works = PushPayload::read(SubTarget::Works, &works_root).unwrap();

        let full = FrozenTarget::from(&{
            let mut config = TargetConfig::new("panel", TargetKind::OnePanel);
            config.works_origin = Some("https://works.example.com".to_string());
            config
        });
        let manifest = ExportManifest::build(&full, &main, Some(&works));
        assert!(manifest.has_both_roots());
        assert!(!manifest.degraded);
        assert_eq!(manifest.main.files, 1);
        assert_eq!(manifest.works.unwrap().files, 1);

        // A target with no works origin is degraded and has one root.
        let degraded = FrozenTarget::from(&TargetConfig::new("edgeone", TargetKind::EdgeOneMainland));
        let manifest = ExportManifest::build(&degraded, &main, None);
        assert!(!manifest.has_both_roots());
        assert!(manifest.degraded);
    }

    #[test]
    fn an_export_manifest_round_trips_through_json() {
        let dir = TempDir::new().unwrap();
        write_root(dir.path(), &[("index.html", "<html>")]);
        let main = PushPayload::read(SubTarget::Main, dir.path()).unwrap();
        let manifest = ExportManifest::build(
            &frozen(TargetKind::OnePanel, "panel"),
            &main,
            None,
        );
        let json = serde_json::to_string(&manifest).unwrap();
        assert!(json.contains("\"one_panel\""), "{json}");
        assert_eq!(serde_json::from_str::<ExportManifest>(&json).unwrap(), manifest);
    }
}
