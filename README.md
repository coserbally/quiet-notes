# 行间与远方

单人创作的中文博客：Astro + TypeScript，GitHub Pages 托管前台，Cloudflare Worker + KV 提供 GitHub 登录、原位编辑、私有草稿和发布反馈。公开文章与随手记为 Markdown，照片保存在仓库 `public/uploads/`。

## 本地运行

使用 Node.js 24 LTS 或更新版本。

```sh
npm ci
npm run dev
```

打开终端输出的 localhost 地址。静态页面和公开内容可以直接预览。正式登录只回调到部署的站点，不提供伪造登录或访客写入模式。

```sh
npm test
npm run check
npm run worker:check
npm run build
npm run worker:build
```

`npm test` 使用独立内存存储，验证身份边界、跨站请求、内容路径、图片类型、私人草稿与人生清单约束，不会写入真实账号。

## 网站结构

- 左上角：中文 / EN、GitHub 登录 / 创作管理。
- 右上角：搜索、关于、深浅色切换，均使用面板。
- 首页：用户提供的全屏风景照片、柔和边缘渐变、站名与介绍。原人生清单已从页面和管理菜单移除，数据仍保存在 src/data/site.json，便于恢复。
- 随手记：左侧年月导航与可拖动滑块（有多个年月后出现），右侧记录；只展示日期、正文、图片和可选地名。
- 人生随笔、科研笔记：文章列表与独立阅读页。
- 漫步世间：地名索引与游记，地名下可以关联随手记。
- 文章阅读页底部在站主登录后显示「修改」「删除」；删除先进入回收站，也可通过创作菜单管理文章。
- 图片：最多 9 张，自动网格、四张等大、一大两小；单张显示比例独立设置，点击查看大图。
- 内容不自动翻译，界面提供中文与英文。

## 首次连接 GitHub

写作服务部署后，打开 `https://<worker-host>/setup`。创建由站主本人拥有的私人 GitHub App，并**只安装到 `coserbally/quiet-notes`**。

要求权限：Contents 读写、Actions 只读、Metadata 只读。无需邮箱、组织或账号管理权限。App 是私有的；服务还会检查 GitHub 数字用户 ID，只允许站主使用。

创建流程通过 GitHub 官方 manifest 完成：GitHub 将一次性 code 返回 Worker，Worker 校验应用所有者，再将 client ID 和 client secret 保存在 Cloudflare KV 的 `config:github`。响应不含密钥，源码和前端也不含密钥。GitHub 自动生成的 App 私钥不用于本实现，也不保存。

配置后回到网站，点击左上角 GitHub 登录。授权码只在后端兑换 GitHub token，浏览器收到 8 小时内有效的写作会话。退出时撤销写作会话，原始 GitHub token 不返回前端。

## Cloudflare 配置

Worker 源码：`worker/src/index.ts`。配置：`worker/wrangler.jsonc`。

- `STORAGE`：仅 Worker 可以访问的 KV，保存会话、私有草稿、回收站与发布任务。
- `OWNER_ID`：GitHub 数字用户 ID。
- `REPO`：发布仓库 `owner/name`。
- `SITE_URL`：网站完整 URL，包含 GitHub Pages 子路径。
- `API_URL`：Worker 自身 URL。

部署 Worker 可以通过 Cloudflare API 或 Wrangler。仓库中的账户、namespace ID 和公共 URL 是公开标识，不是凭据。不要将 client secret、App 私钥、GitHub token、`.dev.vars` 或登录会话提交到仓库。

如使用自己的 GitHub App，也可以通过 Worker secret 提供 `GITHUB_CLIENT_ID` 与 `GITHUB_CLIENT_SECRET`，而不走 manifest。

## 内容与发布

- 公开文章：`src/content/posts/*.md`，分类为 `life`、`research`、`travel`。
- 公开随手记：`src/content/moments/*.md`，`published: true` 显示。
- 网站设置和人生清单：`src/data/site.json`。
- 备用的 Pages CMS：`.pages.yml`。该后台写入公开仓库，不用于私人草稿。

每次公开保存将照片与内容放在同一个 Git 提交中，触发 GitHub Actions。页面内弹窗先显示处理中，只有部署成功且线上 `build.json` 指向该提交或后续提交时才显示成功；构建失败时保留内容并提供诊断入口。

修改请求携带旧 blob SHA，其他设备更新过内容时拒绝覆盖，要求重新打开。回收站内容保存在私有 KV，可恢复；已公开内容仍可能存在于公开 Git 历史中。

私人草稿只进入 KV，可跨设备读取，不提交到 GitHub。草稿当前支持文字与最多九张配图，全部请求需要站主会话。

## GitHub Pages

`.github/workflows/deploy.yml` 自动检查、构建并部署 `main`。仓库 Settings → Pages → Source 选择 GitHub Actions。

`astro.config.mjs` 根据 `GITHUB_REPOSITORY` 自动推导 `site` 和 `base`。图片与内部链接支持项目子路径。`PUBLIC_API_URL` 可覆盖前端写作服务地址，默认为此项目已部署的 Worker URL。

当前保留用户自己的两条随手记和《日本》文章。原建站示例文章已移除；没有代填人生清单或个人介绍。`backup/pre-v5-rebuild` 分支保留重建前的本地版本。
