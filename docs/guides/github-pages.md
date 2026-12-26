# 把 Veloct Blog 网站部署到 GitHub Pages

**版本区别：** 当前源码开发版已接入 GitHub Pages 自动部署目标；已发布的 **1.0.1 安装包没有此入口**，可继续使用本文后半部分的手动方法。此改动不替换已发布的 1.0.1 文件，也不会自动把你的网站上传。

两种方法都先使用「个人主页站」：网址为 `https://你的用户名.github.io/`，不带仓库子路径。本教程只部署主站。

## 源码开发版：在 Veloct Blog 中自动部署

### 第一次配置

1. 按 [README 的本地开发步骤](<../../README.md#本地开发windows>) 构建/运行当前源码。不要在旧 1.0.1 安装包里寻找新入口。
2. 登录 GitHub，点 **+ → New repository**。用户名假设为 `alice`，仓库必须命名 **`alice.github.io`**，选择 **Public**，勾选 **Add a README file** 后创建。组织账号也可使用同名根站点仓库。
3. 这是专门的网站产物仓库，不是 Veloct 程序源码仓库。请使用新仓库；如果已有网站，先备份，不要直接改配置接管。
4. 在 GitHub **Settings → Developer settings → Personal access tokens → Fine-grained tokens** 创建 Token：
   - Resource owner 选网站所属账号；组织仓库可能还需管理员批准。
   - Repository access 选择 **Only select repositories**，仅授权该网站仓库。
   - Repository permissions 将 **Contents** 和 **Pages** 设为 **Read and write**。
   - 若要由 Veloct 首次开启 Pages，还需 **Administration → Read and write**。开通成功后可以收回这项额外管理权限。
   - 设置合适有效期，生成并复制 Token。不要发到聊天、Issue、截图或写进仓库；Veloct 将它存入系统凭据库。
5. Veloct →「外观」→「站点信息」→「信息」，将「站点 URL」设为 **`https://alice.github.io`**，保存。
6. Veloct →「设置」→「部署目标」→「添加 / 更新目标」：
   - id：例如 `github-home`，用于区分目标。
   - 类型：**GitHub Pages（自动部署主站）**。
   - GitHub 网站仓库：**`alice/alice.github.io`**，不要填网址。
   - 作品项目和作品源：不支持，界面会禁用这两个字段。
   - GitHub Token：粘贴刚创建的 Token，再点 **保存目标**。
7. 保存只保存配置，不会访问或上传网站。编辑已有目标时 Token 不会回显，留空会保留原凭据。

### 每次发布

1. 编辑完成后，先在 Veloct 点击 **发布**，等待本次构建成功。
2. 到「部署目标」确认需要的目标已启用，再点 **部署当前构建**。此按钮会部署所有已启用目标，不只是刚编辑的 GitHub 目标；不要误启用其他云目标。
3. Veloct 从 **`<网站项目>/site/dist/site`** 读取静态产物，上传到网站仓库独立的 **`gh-pages`** 分支，并维护 `.nojekyll`；不会提交 Markdown 真源、Token、缓存、源码默认分支或 Actions 工作流。
4. 首次部署会开启 **Deploy from a branch → gh-pages → / (root)**。之后的部署沿同一分支增加提交，不强推，旧版本仍在分支历史中；新树会移除已经不存在的旧页面和资源。
5. 程序轮询 GitHub Pages，只有 **本次提交** 被确认 `built` 才报成功并显示网址。上传接受、旧的绿色构建或超时都不算成功。通常需要几分钟；约五分钟仍未确认时请先到网站仓库 **Actions / Settings → Pages** 检查，可能稍后上线，不要立即反复推送。

### 当前保护与限制

- 只支持公开的 `owner/owner.github.io` 根站点仓库，不支持 `owner/blog` 子路径站点或付费私有 Pages。
- 不接管现有 Actions 发布、其他 Pages 发布分支、自定义域名，也不覆盖没有 Veloct 管理标记的已有 `gh-pages`。先备份并手动规划迁移；不要为绕过保护随意删除分支。
- 目标不支持作品站。作品必须保持独立 origin，请使用其他独立部署目标；不要把作品输出混进主站。
- 单次最多 5000 个文件、总计 50 MiB、单文件 10 MiB。大附件请迁移到附件存储。
- 请求失败不会自动重试，服务端详细错误和 Token 不会写入用户错误提示。403 优先检查 Token 是否选对仓库、Contents/Pages 写权限，以及首次开通的 Administration 权限；409 检查是否初始化 README，422 检查分支保护或并发推送；429 等待额度恢复。
- 当前通过隔离 HTTP/IPC 测试与真实浏览器 fixture 验证；**没有操作用户真实 GitHub 网站账户做线上部署验收**。

---

下面第 1–7 步为 **1.0.1 安装包可用的手动上传方法**，不需要 API Token；与上面的自动方法二选一，不要将手动 `main` 分支发布与自动 `gh-pages` 发布混用。

## 1. 先找到真正的网站文件

在 Veloct 打开你的网站项目，点击「发布」，等待构建结束。

**1.0.1 的实际产物位置：**

```text
<你的网站项目目录>\site\dist\site\index.html
<你的网站项目目录>\site\dist\site\_astro\
```

作品内容则在 `<项目目录>\site\dist\works`，不要把两套输出混到一起。

注意中间有一个 `site`：项目根目录的 `dist` 当前可能是空的，不能拿它上传。`.veloct/releases/` 是发布记录，也不是网站目录。

如果 `site\dist\site\index.html` 也没有，先看发布页的错误和「查看构建输出」，把日志排查完再继续。

## 2. 新建一个专门放网站的仓库

1. 登录 GitHub，右上角 **+ → New repository**。
2. Repository name 必须填 **`你的GitHub用户名.github.io`**。例如用户名为 `VellowK`，就填 `VellowK.github.io`。
3. 选 **Public**，创建仓库。GitHub Free 的免费 Pages 使用公开仓库。
4. 如果这个仓库已经存在并托管了旧网站，**先不要覆盖**，先备份或另行规划域名。

这是你的网站仓库，**不是 Veloct 程序源码仓库 `Veloct-Blog`**。不要把私人 Markdown 真源、`.veloct`、凭据、整个项目或 `node_modules` 上传进去。

不要先换成任意仓库名：那会变成 `https://用户名.github.io/仓库名/`，涉及 `base` 和站内绝对链接适配，不能保证当前模板直接可用。

## 3. 设置网站网址，再发布一次

1. Veloct →「外观」→「站点信息」→「信息」。
2. 把「站点 URL」设置为 `https://你的用户名.github.io`，保存。
3. 再点「发布」，使用这次新生成的 `site\dist\site`。

不要把 URL 填成 GitHub 仓库浏览页 `https://github.com/用户名/仓库名`。

## 4. 上传网站内容

1. 进入新建的网站仓库，在空仓库的提示里选 **uploading an existing file**；已有文件的仓库选 **Add file → Upload files**。
2. 打开本地 `site\dist\site`，上传**里面的内容**，包括 `index.html`、`_astro` 和各页面目录。
3. 点 **Commit changes**，提交到网站仓库的主分支（新建仓库通常叫 `main`）。

完成后仓库根目录应该直接看到 `index.html` 和 `_astro`，不能再套一层 `site/`。

GitHub 网页上传有每次文件数和单文件大小限制。文件太多时可分批上传，或改用 Git/GitHub Desktop。重新上传不会自动删除旧资源；经常更新时建议用 Git 同步构建输出，但不要为清理文件误删原有网站。

## 5. 添加 `.nojekyll`

这一步不能漏：Astro 的 `_astro` 目录需要原样发布。

1. 在网站仓库点 **Add file → Create new file**。
2. 文件名填 `.nojekyll`（开头有一个英文句点，后面没有 `.txt`）。
3. 内容可写一行 `Disable Jekyll for this prebuilt static site.`，然后 **Commit changes**。

每次更新保留这个文件，它不需要由 Veloct 构建产生。

## 6. 开启 Pages

1. 进入**网站仓库**的 **Settings**。
2. 左侧点 **Pages**。
3. **Build and deployment → Source** 选择 **Deploy from a branch**。
4. **Branch** 选择刚刚上传文件的分支，例如 `main`；文件夹选 **`/ (root)`**。
5. 点 **Save**。
6. 到 **Actions** 查看 Pages 部署任务，等它变绿后访问 `https://你的用户名.github.io/`。

第一次部署可能需要几分钟。若失败，先看 Actions 日志，不要只反复刷新网站。

## 7. 以后怎么更新

Veloct 修改内容 →「发布」→ 把新的 `site\dist\site` 内容提交到**网站仓库**同一个分支。GitHub Pages 会自动重新部署；这不等于 Veloct 自动推送，上传仍需你完成。

不要上传整个 `site` 源码目录，也不要把 Veloct 程序的安装包当网站上传。

## 常见问题

| 现象 | 先检查 |
|---|---|
| 根目录 `dist` 为空 | 找 `site\dist\site`，当前版本实际输出在那里 |
| Pages 地址 404 | 仓库名是否严格为 `用户名.github.io`；分支是否正确；根目录是否有 `index.html`；Actions 是否成功 |
| 没样式、图片不显示 | `_astro` 等资源是否完整；根目录 `.nojekyll` 是否存在；是否误用了带 `/仓库名/` 的网址 |
| 分享卡片或 sitemap 域名不对 | Veloct 的「站点 URL」改好后是否重新发布、上传 |
| 如何部署作品 | 作品需要不同 origin 隔离；同一 `用户名.github.io` 下换一个路径并不隔离。先部署主站，作品另用独立域名或 Cloudflare 项目，参考 [Cloudflare 指南](<cloudflare-pages.md>) |

## 官方参考

- [配置 GitHub Pages 发布源](<https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site>)：分支、根目录、`.nojekyll` 和 Actions 的说明。
- [创建个人 GitHub Pages 站点](<https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site>)：仓库命名规则。
