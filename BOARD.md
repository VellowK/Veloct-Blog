# Veloct Blog 项目看板（BOARD.md）

> 本文件是 Veloct Blog 项目唯一的进度看板与工作入口，按 **Goal / Todo / Done** 维护。
> 历史详尽契约、逐轮开发日志与设计分析已精简收敛至本文件；如需追溯原始全文，可在 Git 历史（如标签 `v1.0.1` 或提交 `bf9ac2c`）中查看。
> 最后更新：2026-12-26

---

## Goal（项目目标）

### 当前阶段目标（项目复活与收敛）
- 完成仓库瘦身（清理可再生构建缓存与冗余日志）和文档看板化（统一收敛至 `BOARD.md`）。
- 收敛并回归验证 `master` 上未提交及领先 `origin/master` 的 Cloudflare Pages / GitHub Pages 自动部署开发改动。
- 至少打通一条真实云端账号端到端验证流程（在用户明确授权前提下）。
- 恢复稳定的构建与发布节奏，规划下一个正式版本（`1.0.2` / `1.1.0`）。

### 长期产品目标
- 保持本地优先、单用户、单站点的桌面写作与静态发布体验（Tauri 2 + Rust + React + Astro 7）。
- 逐步解决 Windows 进程树终止测试偶发波动、内置 Node 运行时免系统 `npm` 依赖及正式代码签名信任问题。

---

## Todo（待办清单）

### P0 · 当前开发收尾
- （已全部完成，见下方 Done）

### P1 · 真实联调与缺陷修复
- [ ] 其余平台真实云账号端到端验证（须用户明确授权，绝不在聊天索取密钥）：EdgeOne 国际版、S3/R2、Lsky Pro、语雀/飞书（Cloudflare Pages、GitHub Pages、EdgeOne 国内版已通过）。

### P2 · 打包、发布与安全维护
- [ ] 评估是否将 `npm` 一并打包进内置 Node 运行时（消除对系统 `npm` 或 `VELOCT_NPM` 的依赖）。
- [ ] 评估正式 CA 代码签名证书（当前使用本机自签证书，其他电脑会出现未知发布者 / SmartScreen 提示）。
- [ ] 规划下一正式版本（如 `1.0.2` / `1.1.0`）的打包、自检与发布（包含 GitHub Pages 与 Cloudflare Pages 自动部署）。
- [ ] 提醒维护者轮换本地 `Git.md` 中的 fine-grained PAT（仅作提醒，不读写该文件，严禁入库）。

---

## Done（已完成）

### 真实云端端到端验证与外观/桌面端/模板重构（2026-12-26）
- [x] **前端 Material Design 3（MUI v9）全面重写**：
  - 引入 `@mui/material`（v9.6.0）+ `@emotion/react` + `@emotion/styled`，新建 [md3Theme.ts](<src/theme/md3Theme.ts>) 与 [ThemeModeContext.tsx](<src/theme/ThemeModeContext.tsx>)，沿用暖珊瑚主色 `#CC785C` 与暖中性色调色阶，支持 **跟随系统 / 浅色 / 深色** 侧边栏一键切换。
  - 全量重写全部 18 个前端页面与共享组件（`App`、`Dashboard`、`NavigationPanel`、`Editor`、`PreviewPanel`、`DocumentResourcePanel`、`LinkedKnowledgePanel`、`SiteSettingsPanel`、`AvatarCropDialog`、`WorksPanel`、`AttachmentPanel`、`AttachmentFilePicker`、`NetworkImagePanel`、`S3ConfigFields`、`PublishPanel`、`DeployPanel`、`BackupPanel`、`LogView` 及 `ui` / `ActionDialogs` / `Notifications`），彻底使用标准化 MUI MD3 控件（Drawer、Tabs、TextField、Select、Switch、Slider、Dialog、Popover、Accordion、ToggleButtonGroup、Chip、Alert、LinearProgress、Tooltip），移除全部 9 个旧手写 CSS 文件（累计约 104 KB）。
- [x] **阶段 C · Rust 后端瘦身与模板升级基线更新**：
  - **清理死代码（约 5,300 行）**：移除 100% 未被调用的 `crates/veloct-ai`（4,651 行）与 `crates/veloct-storage/src/ai_settings.rs`（657 行），同步更新 `Cargo.toml`、`Cargo.lock`、`crates/veloct-app/Cargo.toml`、`crates/veloct-storage/src/lib.rs` 及 `tests/releaseVersion.test.mjs`（工作区内部 crate 由 17 个精简为 16 个，历史 SQLite 迁移脚本保持向后兼容不变）。
  - **补齐阶段 B 模板升级基线**：在 [project.rs](<crates/veloct-app/src/project.rs>) `TEMPLATE_BASELINE_HASHES` 登记阶段 B 前 7 个官方模板的精确 SHA-256 哈希，并将历史测试重构为基于冻结 fixture（`crates/veloct-app/template-baselines/`），确保老项目可自动备份升级到新版 Astro 模板且不覆盖用户自定义模板。
  - **验证**：全 workspace `clippy --all-targets` 0 警告；`veloct-app` 207 通过、`veloct-desktop` 157 通过、`veloct-storage` 38 通过；前端 `test:ui` 21 文件 / 273 项全部通过。
- [x] **阶段 B · Astro 网站模板（`site/`）核心修复与阅读体验升级**：
  - **补齐移动端导航 & 消除侧边栏跳动**：[BaseLayout.astro](<site/src/layouts/BaseLayout.astro>) 新增响应式移动端顶栏与下拉菜单；[LeftSidebar.astro](<site/src/components/LeftSidebar.astro>) + [global.css](<site/src/styles/global.css>) 补齐 SSR 宽度与 `html[data-sidebar-collapsed="1"]` 预渲染规则，消除首屏闪烁。
  - **生产环境剔除编辑器桥接脚本**：`?veloct_editor=1` 仅在开发环境注入，修复监听泄漏并校验安全协议（拒绝 `javascript:`）。
  - **修复知识库引用跳转高亮 & 死 import**：[knowledge.ts](<site/src/lib/knowledge.ts>) 补齐 `paragraphOrder`、[knowledge-cards.js](<site/src/scripts/knowledge-cards.js>) 点击跳转至 `/docs/<slug>/?block=N`、[docs/[...path].astro](<site/src/pages/docs/[...path].astro>) 移除不存在的 `components.ts` 导入并支持 `?block=N` 加载定位高亮。
  - **修复自定义指令渲染与样式**：[veloct-directives.mjs](<site/src/remark/veloct-directives.mjs>) 修正 `card -> div`、为 `download`/`linkcard` 生成安全 `href`、为 `note` 注入 `<summary>`，并在 [global.css](<site/src/styles/global.css>) 补齐完整样式、语义令牌（`--border` / `--color-ink-200` 等）与评论区暗色边框。
  - **修复静态构建缺陷与阅读体验**：[astro.config.mjs](<site/astro.config.mjs>) 通过 `vite.define` 透传冻结 `VELOCT_BUILD_TIME`；[LazyImage.astro](<site/src/components/LazyImage.astro>) 改用浏览器原生懒加载；[works/index.astro](<site/src/pages/works/index.astro>) 修复静态 `?view=list` 切换与预览关闭后恢复海报图；[rss.xml.js](<site/src/pages/rss.xml.js>) 对齐 `trailingSlash: true`；[article/[...slug].astro](<site/src/pages/article/[...slug].astro>) 新增封面图渲染、上下篇导航与代码块一键复制；[article/index.astro](<site/src/pages/article/index.astro>) 补齐超出每页数量的更早文章折叠入口。
- [x] **全项目品牌名称统一为 `Veloct Blog`**：统一桌面窗口标题、`productName`、`AppInfo`、侧边栏品牌名、用户可见提示、Astro 模板默认值、模板生成脚本及 `README.md` / `BOARD.md` / 部署指南。
- [x] **阶段 A · 桌面端 UI 与配置体验重构**：
  - **菜单管理真持久化**：在 `src-tauri/src/commands.rs` 与 `lib.rs` 接通 `navigation_settings` / `save_navigation_settings`（直接读写 `data/nav.json`），替换原 `localStorage` 假持久化，并支持菜单上移/下移排序。
  - **统一弹窗与错误不消失**：新增 [ActionDialogs.tsx](<src/components/ActionDialogs.tsx>)（`ConfirmDialog` / `InputDialog`），全面替换 `App.tsx`、`Editor.tsx`、`AttachmentPanel.tsx` 中的原生 `window.prompt` / `window.confirm`；修复 `StateBlock` 劫持错误/警告进 5 秒 Toast 的问题，确保错误与警告常驻内联可见。
  - **编辑器升级**：[Editor.tsx](<src/Editor.tsx>) 工具栏全面换用 `lucide-react` 矢量图标（替换 Emoji）；顶部直接可编辑文档标题 + 新增可折叠「属性与摘要」抽屉（直接编辑标题、分类、标签、摘要，底层通过 [frontmatter.ts](<src/lib/frontmatter.ts>) 字节级范围拼接保留 `id` 与未知键）。
  - **配置页精简与 S3 预设**：[S3ConfigFields.tsx](<src/S3ConfigFields.tsx>) 新增一键服务商预设（Cloudflare R2 / AWS S3 / 阿里云 OSS / 腾讯云 COS / MinIO）并将高级命名/冲突/后缀/缩略图收进可折叠面板；消除 `SiteSettingsPanel` 切 Tab 卸载丢修改与 `SEO 设置` 重复 `站点描述`；清理全前端 15+ 处可见 `handoff.md / §xx` 内部规格文案；侧边栏换用差异化 Lucide 图标；修复 `PreviewPanel` 通配符 `postMessage`；移除 3 个死文件（`MarkdownPreview.tsx`、`DocumentPreview.tsx`、`previewReadiness.ts`）。
  - **验证**：`build:ui`、`test:ui`（21 文件 / 273 项）、`cargo check -p veloct-desktop` 全部通过。
- [x] **EdgeOne Pages（国内版）真实账号端到端验证通过**：新增默认忽略测试 [live_edgeone.rs](<crates/veloct-deploy/tests/live_edgeone.rs>)，驱动生产 `EdgeOnePagesAdapter` 对国内版项目 `makers-bzlz4c3clfnj` 一次跑通全链路（22.38s，部署 ID `dpxrmrcdlccg`）：校验 `Provider=Upload` 项目 → 获取临时 COS 凭据 → ZIP 打包并 HMAC-SHA1 签名直传 COS → 创建 Production 部署 → 轮询确认 `Success`。
- [x] **GitHub Pages 真实账号端到端验证通过**：新增默认忽略测试 [live_github_pages.rs](<crates/veloct-deploy/tests/live_github_pages.rs>)，驱动生产 `GitHubPagesAdapter` 对 `VellowK/VellowK.github.io` 跑通两阶段真实部署与 `built` 精确提交校验（79.26s，线上地址 `https://vellowk.github.io/`）。实测顺带发现并修复一个真实边界缺陷：新建 `<用户名>.github.io` 仓库勾选 README 后 GitHub 会自动把 Pages 设为 `main /`，已在 [github_pages.rs](<crates/veloct-deploy/src/github_pages.rs>) 修复为当默认分支仅含初始 `README / LICENSE / .gitignore` 时自动通过 `PUT /pages` 切到 `gh-pages`，同时保留对已有真实站点和自定义域名的保护（`veloct-deploy` 单测 128 通过）。
- [x] **替换应用图标**：从新设计图提取无白边透明底圆角矩形 `V.` 主图（1024×1024 RGBA），通过 `tauri icon` 全量重生 `src-tauri/icons-logo/` 及 `src-tauri/icons/` 下的 PNG / ICO / ICNS / 移动端资源，同步覆盖桌面窗口图标、任务栏图标、安装包图标与前端侧边栏品牌 Logo。
- [x] **Cloudflare Pages 真实账号端到端验证通过**：新增默认忽略测试 [live_cloudflare.rs](<crates/veloct-deploy/tests/live_cloudflare.rs>)，驱动生产 `CloudflarePagesAdapter` 完整跑通三阶段实测（15.08s）：不存在项目拦截（`404 / 8000007` + `cloudflare-project-missing` 标记）→ 确认创建项目并首次直传（含 `index.html`、`assets/style.css`、`_headers` 与阶段轮询上线）→ 已有项目二次增量部署 → 测试后 `DELETE` 自动清理临时项目（`HTTP 200`）。

### P1 稳定性与体验修复（2026-12-25）
- [x] **Windows 进程树终止稳定性**：`veloct-process::kill_process_tree` 识别 `taskkill` 退出码 `128`（含 `"no running instance"` / 本地化乱码场景）并加 `CREATE_NO_WINDOW`；修复 `src-tauri/tests/site_install.rs` 中先输出标记再 `start /b` 导致子进程尚未建树就被 `taskkill /T` 的竞态。
- [x] **预览提前退出透传 stderr**：核验 `PreviewSupervisor::start` 在 `exit-before-ready` 分支已透传 `output_tail()`，补充单测 `exiting_before_ready_reports_the_child_output_tail`。
- [x] **依赖安装期间关窗确认**：在 `AppState` 新增 `is_site_install_running()`，在 `src-tauri/src/lib.rs` `CloseRequested` 拦截并弹出原生确认框提示 `site/node_modules` 半安装风险，仅在用户确认「仍要关闭」后销毁窗口。
- [x] **中文化残余英文诊断与 Clippy 清零**：中文化 `veloct-s3::refused()`、`veloct-github::refused()`、`veloct-backup`、`veloct-deploy`、`veloct-app/site_settings` 校验提示；核验全 workspace `clippy --all-targets` 0 警告。

### 仓库瘦身、看板化与复活体检（2026-12-25）
- [x] 清理 `target/` 可再生构建缓存与历史散落文件（仅保留 `target/browser-validation/` Playwright 验证环境）以及根目录 200+ 旧 `.log`、`commit-msg*.txt`、`.baseline/`、`.agent-teams/`、`.dsh/`，释放约 81 GB 空间。
- [x] 在 `.gitignore` 中补充 `/.dsh/` 忽略规则。
- [x] 将分散旧 `.md`（`handoff.md`、`NEXT_AI.md`、`PROCESSING.md`、`ISSUE.md`、`UPDATE.md`、`DESIGN.md`、`RELEASE-1.0.0.md`、`RELEASE-1.0.1.md`、`docs/archive/`、`docs/spec/02-test-matrix.md`、`docs/research/`）精简整合至本看板，并同步更新 `README.md` 链接。
- [x] 完成 P0 开发环境体检与 Cloudflare 改动回归：`test:ui` 22 文件 / 279 项通过、`build:ui`（218 modules）、`prepare:template` & `test:template`、Astro 21 页构建与 64/64 校验通过；Rust `veloct-deploy` 127 通过、`veloct-app` 207 通过（1 ignored）、`veloct-deploy`/`veloct-app`/`veloct-desktop` Clippy 0 警告；部署面板两套 Edge 回归 1440/1024 双宽度通过（无页面错误）。
- [x] 收尾提交并推送 `master` 至 `origin/master`（含 Cloudflare 缺失项目确认创建、仓库瘦身与看板化及前期领先提交）。

### 1.0.1 之后源码开发进展（2026-10-24 ~ 2026-11-06，未正式发版）
- [x] **GitHub Pages 自动主站部署**：新增 `github_pages` 部署目标，支持公开 `owner/owner.github.io` 主站，仅显式点击部署才更新带管理标记的独立 `gh-pages` 分支；实际产物路径修正为 `site/dist/site`。
- [x] **Cloudflare Pages 自动部署重构与修复**：
  - 拆分 `account_id`（32 位十六进制）与项目名，作品子目标不再回落主站项目。
  - 按官方直传协议重写适配器：`upload-token` → `/pages/assets/check-missing` → `/pages/assets/upload` → multipart `deployments` → 阶段轮询。
  - 项目不存在（`404 / 8000007`）时默认不创建基础设施，改为在部署面板提示用户确认「创建并部署」（当前在工作树中待提交）。

### 开源整理与 Veloct 1.0.1 正式发布（2026-10-18 ~ 2026-10-19）
- [x] 开源仓库整理：默认分支切换为 `master`（保留旧 `main` 与回退标签 `backup/admin-dark-before-20261018`），统一 `GPL-3.0-only` 许可证与中文 `README.md`。
- [x] 发布 `v1.0.1`（Windows x64 NSIS 本机自签安装包）：修复 1.0.0 预览空 spawner 缺陷（接入真实 `OsSpawner` 与 launcher 静态 `serve` 模式）；全后台统一 Claude 暗色风格（暖炭灰层级、珊瑚色主操作、共享 `PageHeader` / `Card` / `StateBlock`、12px 圆角、40px 控件、单层滚动）。
- [x] 个人主页与外观：个人资料布局、单一近 365 天活动热力图（标题旁紧凑切换博客/GitHub，修复 Tailwind `[hidden]` 窄屏跳高，修复 `reqwest` 缺少 `system-proxy` 导致的 HTTP 500）、联系方式仅展示有效项、头像 512px 裁切与头图经附件池上传首选云目标。
- [x] 写作、附件与导航：单栏 WYSIWYG / Markdown 切换 + 文章右侧可收起「本文资源」栏；文件点击/拖放/粘贴先预览后确认入池；右上角 5 秒分类通知与详情弹窗；应用内返回保留未保存编辑缓冲；移除桌面 AI 建页入口。
- [x] 存储与部署能力：S3 / R2 策略配置（端点/CDN 分离、Path/Virtual 风格、Halo 风格目录与命名占位符、条件 PUT 防覆盖、只读 `ListObjectsV2` 验证）；EdgeOne 国内/国际显式直传；语雀/飞书外链目录同步。
- [x] 1.0.1 发布前基准验证：UI 274 项 / 22 文件、九套生产 Edge 回归（1440 / 1024 隔离 fixture）、Astro 模板 21 页 / 64 项检查、完整串行 Rust workspace 1576 passed / 0 failed / 17 ignored。

### Veloct 1.0.0 基础闭环（2026-09 ~ 2026-10-02）
- [x] 完成 Tauri 2 + 17 个 Rust workspace crate 架构与 Astro 7 预览/正式构建共用模板。
- [x] 实现 Markdown 正文真源 + SQLite 可重建索引、WIP 路由与固定链接生命周期、作品静态隔离、本地/云端备份与恢复确认流程。

---

## 核心产品契约与工程红线

> 优先级：**用户最新明确要求 > 锁定产品契约 > 规格文档 > 看板记录**

1. **产品边界**：本地优先、单用户、单站点；桌面端仅作为管理工具，不是线上网站运行时。应用源码仓库（`D:\Veloct-Blog`）与用户真实网站项目目录严格分离，绝不混用。桌面 AI 建页入口及原闲置 `veloct-ai` crate 已彻底移除。
2. **数据真相**：
   - 正文（文章 / 普通页面 / 知识库）以 **Markdown** 为唯一真源，按永久 ULID 文件名寻址；SQLite 仅作可重建索引与结构化配置（不使用 YAML 作为网站配置存储）。
   - 作品以 `works/<stable-id>/work.json` + `site/` 为真源，与主站安全隔离。
   - 模板升级仅按完整官方正文或完整规范化哈希精确匹配，先备份再替换，不覆盖用户自定义文件。
3. **安全与显式确认**：
   - API Key / Token / Secret 仅存操作系统凭据库（`keyring`），严禁写入 SQLite、普通配置、日志、站点产物或备份包；绝不在聊天中索取明文密钥。
   - **网站部署与附件存储严格分离**。
   - 平时编辑 / 自动保存不产生 Git commit；仅在执行发布且存在实际变化时创建发布 commit 与 `release/<release-id>` tag。
   - 发布与部署分离：单次发布只构建一次 Astro，仅在用户显式点击部署时才上传产物。
   - 绝不自动删除远程附件；备份恢复前必须先生成计划并由用户确认。
   - 严格区分隔离 fixture / 单测结果与真实云账号联调、装机验收证据。
4. **常用 UI 与内容约束**：
   - 后台沿用暖炭灰 Claude 暗色体系与共享组件；普通管理页单层滚动，双栏编辑/预览保留独立滚动边界。
   - 附件添加与上传不自动修改正文；图片缩略图参数不进入正文链接；S3/R2 无有效公开域名时入池后拒绝网络写入。
   - 个人主页仅保留一张近 365 天热力图；非活动面板用 `aria-hidden` + `inert` 不可见叠放占位，避免 `[hidden]` 折叠跳高。
   - 仓库操作禁止 `reset` / `clean` / `git add -A`，逐路径核对；未获用户明确指示前不提交、不推送、不安装、不真实部署或发版。

---

## 常用命令速查（Windows / PowerShell 5.1）

```powershell
# 前端测试与构建（注意使用 npm.cmd）
npm.cmd run test:ui -- --run
npm.cmd run build:ui
npm.cmd run prepare:template
npm.cmd run test:template

# Astro 模板网站构建与校验
npm.cmd --prefix site run build
npm.cmd --prefix site run verify

# Rust（必须经包装脚本使用隔离 .cargo-home 与代理环境）
powershell -ExecutionPolicy Bypass -File scripts/cargo.ps1 test -p veloct-app --lib
powershell -ExecutionPolicy Bypass -File scripts/cargo.ps1 test --workspace --no-fail-fast -- --test-threads=1
powershell -ExecutionPolicy Bypass -File scripts/cargo.ps1 clippy --workspace --all-targets

# 准备随包运行时与打包（构建前须确保无运行中的 veloct-desktop.exe）
powershell -ExecutionPolicy Bypass -File scripts/fetch-node.ps1
powershell -ExecutionPolicy Bypass -File scripts/build-sidecar.ps1
powershell -ExecutionPolicy Bypass -File scripts/build-installer.ps1 -NoSign
```

## 延伸技术文档

- [系统架构 ADR](<docs/spec/00-architecture.md>)：Workspace 划分与关键架构决策。
- [数据模型与磁盘契约](<docs/spec/01-data-model.md>)：项目目录布局与 frontmatter 结构。
- [上游依赖与协议事实](<docs/spec/03-upstream-facts.md>)：Rust/Tauri/Astro 依赖版本与第三方协议核实记录。
- [部署到 Cloudflare Pages](<docs/guides/cloudflare-pages.md>) / [部署到 GitHub Pages](<docs/guides/github-pages.md>)：用户部署配置指南。
