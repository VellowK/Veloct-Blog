//! GitHub Pages branch publishing through the documented Git Database and Pages REST APIs.
//! Never modifies the default branch, force-pushes, installs workflows, or trusts response URLs.

use std::collections::BTreeSet;
use std::sync::Arc;
use std::time::{Duration, Instant};

use crate::{
    DeployAdapter, DeployCapabilities, FrozenTarget, PushOutcome, PushPayload, SubTarget,
    TargetKind,
};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use sha1::{Digest, Sha1};
use veloct_core::http::{HttpClient, HttpMethod, HttpRequest};
use veloct_core::{Result, VeloctError};

const BRANCH: &str = "gh-pages";
const MARKER: &str = ".veloct-pages";
const MARKER_CONTENT: &str = "Veloct GitHub Pages deployment v1\n";
const MAX_BYTES: usize = 50 * 1024 * 1024;

/// Only a root-domain user/organization site is supported: the template uses absolute root links.
pub fn valid_repository(value: &str) -> bool {
    let Some((owner, repo)) = value.split_once('/') else {
        return false;
    };
    !owner.is_empty()
        && owner.len() <= 39
        && !owner.starts_with('-')
        && !owner.ends_with('-')
        && owner
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-')
        && repo.eq_ignore_ascii_case(&format!("{owner}.github.io"))
}

fn blob_sha(bytes: &[u8]) -> String {
    let mut hash = Sha1::new();
    hash.update(format!("blob {}\0", bytes.len()).as_bytes());
    hash.update(bytes);
    hex::encode(hash.finalize())
}

fn valid_sha(value: &str) -> bool {
    value.len() == 40 && value.bytes().all(|c| c.is_ascii_hexdigit())
}

pub struct GitHubPagesAdapter {
    target: FrozenTarget,
    token: String,
    client: Arc<dyn HttpClient>,
    poll_interval: Duration,
    poll_limit: usize,
    write_interval: Duration,
}

enum PagesAction {
    /// Pages is already configured for `gh-pages` at `/`.
    Ready,
    /// Pages is not enabled yet (`GET /pages` returned 404); call `POST /pages` after creating `gh-pages`.
    Create,
    /// GitHub auto-enabled `legacy` Pages on the default branch of a brand-new starter `<owner>.github.io`
    /// repo (containing only README/LICENSE/.gitignore); call `PUT /pages` to switch to `gh-pages`.
    SwitchToGhPages,
}

fn is_starter_repo_entries(entries: &[Value]) -> bool {
    !entries.is_empty()
        && entries.iter().all(|entry| {
            entry["type"].as_str() == Some("file")
                && entry["name"].as_str().is_some_and(|name| {
                    matches!(
                        name.to_ascii_lowercase().as_str(),
                        "readme"
                            | "readme.md"
                            | "readme.txt"
                            | "license"
                            | "license.md"
                            | "license.txt"
                            | ".gitignore"
                    )
                })
        })
}

impl GitHubPagesAdapter {
    pub fn new(target: FrozenTarget, token: String, client: Arc<dyn HttpClient>) -> Self {
        Self {
            target,
            token,
            client,
            poll_interval: Duration::from_secs(5),
            poll_limit: 60,
            write_interval: Duration::from_secs(1),
        }
    }

    fn fail(&self, message: impl Into<String>) -> VeloctError {
        VeloctError::Deploy {
            target: self.target.id.clone(),
            sub_target: "main".into(),
            message: message.into(),
        }
    }

    fn repository(&self) -> Result<&str> {
        let repo = self.target.project.as_deref().unwrap_or_default();
        if self.target.kind != TargetKind::GithubPages
            || !valid_repository(repo)
            || self.target.works_project.is_some()
            || self.target.works_origin.is_some()
        {
            return Err(self.fail("GitHub Pages 主站仓库必须为 用户名/用户名.github.io；作品站请使用其他独立部署目标。"));
        }
        if self.token.trim().is_empty() || self.token.chars().any(char::is_control) {
            return Err(self.fail("请先保存有效的 GitHub Token。"));
        }
        Ok(repo)
    }

    /// 404 is optional only for explicit existence probes. No vendor body or transport error is echoed.
    fn call(
        &self,
        repo: &str,
        method: HttpMethod,
        path: &str,
        body: Option<Value>,
        missing_ok: bool,
    ) -> Result<Option<Value>> {
        let mut request =
            HttpRequest::new(method, format!("https://api.github.com/repos/{repo}{path}"))
                .bearer(&self.token)
                .header("Accept", "application/vnd.github+json")
                .header("X-GitHub-Api-Version", "2022-11-28")
                .header("User-Agent", "Veloct-GitHub-Pages")
                .timeout(Duration::from_secs(60));
        if let Some(body) = body {
            request = request.json(body);
        }
        if method != HttpMethod::Get {
            std::thread::sleep(self.write_interval);
        }
        let response = self.client.execute(request).map_err(|_| self.fail("GitHub 网络请求失败或超时；没有自动重试。上传可能已被接收，请检查 Pages 和 gh-pages 分支后再决定是否重试。"))?;
        if missing_ok && response.status == 404 {
            return Ok(None);
        }
        if !response.is_success() {
            return Err(self.fail(format!("GitHub 请求失败（HTTP {}）；请检查仓库是否已初始化 README、Token 的 Contents/Pages 权限、分支保护和额度。首次自动开启 Pages 还需要 Administration 写权限。不会强推或自动重试。", response.status)));
        }
        if response.status == 204 || response.body.is_empty() {
            return Ok(Some(Value::Null));
        }
        serde_json::from_slice(&response.body)
            .map(Some)
            .map_err(|_| self.fail("GitHub 响应格式无效；无法确认部署状态。"))
    }

    fn required(
        &self,
        repo: &str,
        method: HttpMethod,
        path: &str,
        body: Option<Value>,
    ) -> Result<Value> {
        self.call(repo, method, path, body, false)?
            .ok_or_else(|| self.fail("GitHub 响应为空。"))
    }

    fn sha(&self, response: &Value) -> Result<String> {
        response["sha"]
            .as_str()
            .filter(|s| valid_sha(s))
            .map(str::to_owned)
            .ok_or_else(|| self.fail("GitHub 未返回有效的 Git 对象 SHA；未继续更新分支。"))
    }

    fn preflight(&self, repo: &str) -> Result<PagesAction> {
        let info = self.required(repo, HttpMethod::Get, "", None)?;
        if !info["full_name"]
            .as_str()
            .is_some_and(|v| v.eq_ignore_ascii_case(repo))
            || info["private"] != false
            || info["archived"] != false
            || info["disabled"] == true
        {
            return Err(
                self.fail("请选择准确、未归档的公开网站仓库；不会改变仓库可见性或跟随仓库重命名。")
            );
        }
        let branch = info["default_branch"].as_str().unwrap_or_default();
        if branch.is_empty() || branch == BRANCH {
            return Err(self
                .fail("网站仓库需要先初始化 README，默认分支不能是 gh-pages。不会覆盖默认分支。"));
        }
        let pages = self.call(repo, HttpMethod::Get, "/pages", None, true)?;
        let Some(config) = pages else {
            return Ok(PagesAction::Create);
        };
        // CNAME must not disappear when replacing the deployment tree. Custom-domain support needs
        // its own explicit configuration/verification, so do not silently take over such sites.
        if config["cname"].as_str().is_some_and(|s| !s.is_empty()) {
            return Err(
                self.fail("当前自动目标暂不接管已绑定自定义域名的 Pages；请保留原部署方式。")
            );
        }
        if config["build_type"] == "workflow" {
            return Err(self.fail("现有 Pages 不是 gh-pages / 根目录分支发布；请先手动确认迁移，不会覆盖现有发布设置或 Actions 工作流。"));
        }
        if config["source"]["branch"] == BRANCH && config["source"]["path"] == "/" {
            return Ok(PagesAction::Ready);
        }
        // GitHub automatically enables legacy Pages on `main /` when a brand-new `<owner>.github.io`
        // repo is initialized with a README. Switch it to `gh-pages /` ONLY when the default branch
        // contains nothing beyond starter files (README/LICENSE/.gitignore), never taking over a
        // real existing site.
        if config["source"]["branch"] == branch && config["source"]["path"] == "/" {
            let contents = self
                .call(
                    repo,
                    HttpMethod::Get,
                    &format!("/contents?ref={branch}"),
                    None,
                    true,
                )
                .ok()
                .flatten();
            if contents
                .as_ref()
                .and_then(Value::as_array)
                .is_some_and(|entries| is_starter_repo_entries(entries))
            {
                return Ok(PagesAction::SwitchToGhPages);
            }
        }
        Err(self.fail("现有 Pages 不是 gh-pages / 根目录分支发布；请先手动确认迁移，不会覆盖现有发布设置或 Actions 工作流。"))
    }

    fn validate_payload(&self, payload: &PushPayload) -> Result<()> {
        if payload.sub_target != SubTarget::Main
            || payload.files.is_empty()
            || !payload
                .files
                .iter()
                .any(|f| f.relative_path == "index.html" && !f.bytes.is_empty())
        {
            return Err(self.fail("GitHub Pages 需要非空主站产物和根目录 index.html；请先发布。"));
        }
        if payload.files.len() > 5000
            || payload.total_bytes() > MAX_BYTES
            || payload
                .files
                .iter()
                .any(|f| f.bytes.len() > 10 * 1024 * 1024)
        {
            return Err(self.fail("自动部署限制为 5000 个文件、总计 50 MiB、单文件 10 MiB；请将大附件迁移到附件存储。"));
        }
        let mut seen = BTreeSet::new();
        for file in &payload.files {
            let path = &file.relative_path;
            if !crate::edgeone::safe_path(path)
                || path.split('/').any(|p| {
                    p.eq_ignore_ascii_case(".github") || p.eq_ignore_ascii_case(".gitmodules")
                })
                || !seen.insert(path.to_ascii_lowercase())
                || path.eq_ignore_ascii_case(MARKER)
                || path.eq_ignore_ascii_case("CNAME")
            {
                return Err(self.fail("产物包含私密、重复、保留或不安全路径；不会上传。"));
            }
        }
        Ok(())
    }
}

impl DeployAdapter for GitHubPagesAdapter {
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
    fn test_connection(&self) -> Result<String> {
        let repo = self.repository()?;
        self.preflight(repo)?;
        Ok("GitHub 网站仓库可读取；尚未上传，也不表示已验证写权限。".into())
    }
    fn push(&self, payload: &PushPayload) -> Result<PushOutcome> {
        use HttpMethod::{Get, Patch, Post};
        let repo = self.repository()?;
        self.validate_payload(payload)?;
        let pages = self.preflight(repo)?;
        let previous = self.call(repo, Get, "/git/ref/heads/gh-pages", None, true)?;
        let mut existing = BTreeSet::new();
        let parent = if let Some(reference) = previous {
            let parent = self.sha(&reference["object"])?;
            let tree =
                self.required(repo, Get, &format!("/git/trees/{parent}?recursive=1"), None)?;
            let entries = tree["tree"]
                .as_array()
                .filter(|_| tree["truncated"] == false)
                .ok_or_else(|| self.fail("部署分支目录不完整；不会替换。"))?;
            if !entries.iter().any(|entry| {
                entry["path"] == MARKER
                    && entry["sha"] == blob_sha(MARKER_CONTENT.as_bytes())
                    && entry["mode"] == "100644"
            }) {
                return Err(self.fail(
                    "gh-pages 分支不是由 Veloct 管理；请先备份并手动处理，不会覆盖已有网站分支。",
                ));
            }
            for entry in entries {
                if let Some(sha) = entry["sha"].as_str() {
                    existing.insert(sha.to_owned());
                }
            }
            Some(parent)
        } else {
            None
        };

        let mut entries = Vec::new();
        for file in &payload.files {
            if file.relative_path.eq_ignore_ascii_case(".nojekyll") {
                continue;
            }
            let mut entry = json!({"path": file.relative_path, "mode": "100644", "type": "blob"});
            let sha = blob_sha(&file.bytes);
            if existing.contains(&sha) {
                entry["sha"] = json!(sha);
            } else if let Ok(text) = std::str::from_utf8(&file.bytes) {
                entry["content"] = json!(text);
            } else {
                let blob = self.required(
                    repo,
                    Post,
                    "/git/blobs",
                    Some(json!({"content": STANDARD.encode(&file.bytes), "encoding": "base64"})),
                )?;
                if self.sha(&blob)? != sha {
                    return Err(self.fail("GitHub 二进制对象校验失败；未更新部署分支。"));
                }
                existing.insert(sha.clone());
                entry["sha"] = json!(sha);
            }
            entries.push(entry);
        }
        entries.push(json!({"path": ".nojekyll", "mode": "100644", "type": "blob", "content": ""}));
        entries.push(
            json!({"path": MARKER, "mode": "100644", "type": "blob", "content": MARKER_CONTENT}),
        );
        // No base_tree: omit deleted resources rather than accumulating stale pages and assets.
        let tree = self.required(repo, Post, "/git/trees", Some(json!({"tree": entries})))?;
        let tree_sha = self.sha(&tree)?;
        let parents: Vec<&str> = parent.as_deref().into_iter().collect();
        let commit = self.required(
            repo,
            Post,
            "/git/commits",
            Some(json!({
                "message": "Veloct: deploy static site", "tree": tree_sha, "parents": parents,
            })),
        )?;
        let commit_sha = self.sha(&commit)?;
        if parent.is_some() {
            self.required(
                repo,
                Patch,
                "/git/refs/heads/gh-pages",
                Some(json!({"sha": commit_sha, "force": false})),
            )?;
        } else {
            self.required(
                repo,
                Post,
                "/git/refs",
                Some(json!({"ref": "refs/heads/gh-pages", "sha": commit_sha})),
            )?;
        }
        match pages {
            PagesAction::Ready => {}
            PagesAction::Create => {
                self.required(
                    repo,
                    Post,
                    "/pages",
                    Some(json!({"build_type": "legacy", "source": {"branch": BRANCH, "path": "/"}})),
                )?;
            }
            PagesAction::SwitchToGhPages => {
                self.required(
                    repo,
                    HttpMethod::Put,
                    "/pages",
                    Some(json!({"build_type": "legacy", "source": {"branch": BRANCH, "path": "/"}})),
                )?;
            }
        }
        // Ref updates (or initial Pages creation) trigger publishing. Never claim success for an
        // accepted commit or an older green build. Only the exact commit's built status is success.
        let started = Instant::now();
        for attempt in 0..self.poll_limit {
            if attempt != 0 {
                std::thread::sleep(self.poll_interval);
            }
            if started.elapsed() > Duration::from_secs(300) {
                break;
            }
            if let Some(build) = self.call(repo, Get, "/pages/builds/latest", None, true)? {
                if build["commit"] == commit_sha {
                    match build["status"].as_str() {
                        Some("built") => {
                            let owner = repo.split('/').next().unwrap_or_default().to_ascii_lowercase();
                            let url = format!("https://{owner}.github.io/");
                            return Ok(PushOutcome { files: payload.files.len(), message: format!("GitHub Pages 已确认本次提交部署成功：{url}"), url: Some(url), manual: false });
                        }
                        Some("errored") | Some("failed") => return Err(self.fail("文件已推送，但 GitHub Pages 构建失败；请查看网站仓库 Actions/Pages，不要把上传成功当上线成功。")),
                        _ => {}
                    }
                }
            }
        }
        Err(self.fail("文件已推送，但等待 GitHub Pages 确认本次提交超时；未标记成功。请先检查 Actions/Pages，可能稍后上线，不要盲目重试。"))
    }
}

#[cfg(test)]
mod tests;
