# 留白 · 个人博客

Astro + TypeScript，纯静态 Markdown 博客。默认笔名为「留白」，不包含真实身份或联系方式。

## 本地开发

需要 Node.js 24（建议 LTS）及 npm。

```sh
npm ci
npm run dev
```

访问终端输出的本地地址。`npm run check` 检查类型，`npm run build` 构建，`npm run preview` 预览构建结果。

## 发布文章

在 `src/content/posts/` 新建英文文件名的 `.md` 文件，文件名即网址的一部分：

```yaml
---
title: "文章标题"
description: "文章摘要"
date: 2026-12-09
category: life
tags: [日常, 阅读]
draft: false
---
```

正文接在 frontmatter 下方，使用 Markdown。分类支持 `life`（人生随笔）、`research`（科研笔记）、`society`（社会思考）、`travel`（漫步世间）。`draft: true` 不会进入网站或搜索。日期控制排序，不自动定时发布。标签、分类、归档和全文搜索自动更新。

内置 6 篇原创示例。替换为真实文章时可移除文章模板中的「示例文章」说明。关于页在 `src/pages/about.astro`，站名和导航在 `src/layouts/Layout.astro`，样式在 `src/styles/global.css`。

## GitHub Pages 部署

1. 在 GitHub 新建公开仓库，例如 `quiet-notes`，不勾选初始化 README。公开仓库适用于 GitHub Free Pages。公开代码和提交历史都可被看到，请使用笔名与 GitHub 的 noreply 提交邮箱。
2. 在项目目录执行以下命令，将占位符替换成你的 GitHub 用户名。提交前检查文件是否包含隐私。

```sh
git init -b main
git add .
git -c user.name="留白" -c user.email="YOUR_GITHUB_NOREPLY_EMAIL" commit -m "Create personal blog"
git remote add origin https://github.com/YOUR_USERNAME/quiet-notes.git
git push -u origin main
```

3. 仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。
4. 在 **Actions** 查看部署。如果首次推送在启用 Pages 前失败，启用后重新运行 workflow。
5. 成功后的访问地址为 `https://YOUR_USERNAME.github.io/quiet-notes/`。以后推送到 `main` 会自动重新部署。

配置自动从 Actions 的 `GITHUB_REPOSITORY` 推导站点和子路径。仓库名若是 `YOUR_USERNAME.github.io`，将自动使用根路径。无需修改页面链接。

模拟子路径构建：

```sh
GITHUB_REPOSITORY=example/quiet-notes npm run build
npm run preview
```

此时访问 `/quiet-notes/`。使用自定义域名时，配置 `SITE_URL` 与 `BASE_PATH=/`，并按 GitHub 文档设置域名和 DNS。默认没有启用真实域名或上线。

## 隐私

没有统计脚本、评论服务、外部字体或联系信息。主题偏好仅存储于本地浏览器。不要在文章、图片元数据或 Git 历史中放入敏感信息。示例内容不是站主的真实经历或成果。

## 网页写作与配图随手记

网站 `/write/` 提供写作入口，`/moments/` 是类似朋友圈的图文时间线。使用 Pages CMS（https://app.pagescms.org/）登录 GitHub，只向 `quiet-notes` 授权，然后选择 main 分支。「随手记」支持正文、日期、最多九张图片和展示开关；「文章」支持分类、标签、富文本与正文插图。

配置在 `.pages.yml`。每次保存会将内容和媒体提交到 GitHub，触发现有自动部署；不是即时同步，需等待 Actions 完成。图片进入 `public/uploads/`。随手记位于 `src/content/moments/*.md`，frontmatter 示例：

```yaml
---
date: '2026-12-09T14:30:00+08:00'
images: [/uploads/photo.jpg]
published: true
---
今天想记住的一句话。
```

注意：本仓库公开，未展示的记录、文章草稿和图片也能通过 GitHub 查看，并非私人日记。正文插图与随手记配图库的 `/uploads/` 路径会在构建时自动适配部署子路径。不要提交个人隐私、其他人的联系方式或不愿公开的照片。

## 博客整体框架

### 前台导航

- 首页：站点介绍、最近五篇长文章、关于摘要和四个文章分类入口；随手记从独立栏目进入。
- 随手记 `/moments/`：短文字与最多九张配图的时间线，配图支持查看大图。
- 人生随笔 `/category/life/`：日常、阅读、成长、自我认识。
- 科研笔记 `/category/research/`：文献阅读、研究方法、实验记录、问题复盘。
- 社会思考 `/category/society/`：公共生活、社会观察、观点与讨论。
- 漫步世间 `/category/travel/`：旅行游记、城市漫游、自然风景、地方人文。
- 归档 `/archive/`：按年份与日期组织全部已公开展示的长文章。
- 标签 `/tags/`：跨栏目主题索引。
- 搜索 `/search/`：匹配长文章标题、摘要、正文、分类与标签；随手记目前不参与此搜索。
- 关于 `/about/`：写作初衷、栏目介绍与匿名说明。
- 写点什么 `/write/`：随手记与长文章的网页发布入口，位于网站底部。

### 发布与内容模型

Pages CMS 后台有「随手记」「文章」「媒体」三部分。随手记包含日期、正文、配图、展示开关。长文章包含标题、摘要、日期、四选一分类、多个标签、正文和展示状态。配图保存在 `public/uploads/`。

发布游记：后台选择「文章」→ 新建 → 分类选择「漫步世间」→ 填写标题与摘要、插入图片、添加地点或主题标签 → 关闭「暂不展示到网站」→ 保存。短途见闻若只有一句话和几张照片，可直接发随手记。

文章的分类只选一个，标签可选多个。例如一篇《雨天走过老街》放在「漫步世间」，标签可用「城市漫游」「建筑」「散步」。不预设更细的子栏目，通过标签扩展。

### 更新链路

手机或电脑浏览器 → GitHub 登录 Pages CMS → 保存 Markdown / 图片 → GitHub 仓库提交 → GitHub Actions 类型检查与构建 → GitHub Pages 自动更新。

长文章发布后自动进入首页近期文章、对应栏目、归档、标签和搜索。随手记发布后进入独立时间线。后台保存后需要等待部署完成，通常不是立即显示。源码仓库公开，未展示内容不等于私密。
