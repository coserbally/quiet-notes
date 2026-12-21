# Ethanverse

在线访问：[coserbally.github.io/quiet-notes](https://coserbally.github.io/quiet-notes/)

单人创作的中文博客：Astro + TypeScript，GitHub Pages 托管前台，Cloudflare Worker + KV 提供 GitHub 登录、原位编辑、私有草稿和发布反馈。公开文章通过 GitHub Actions 自动构建部署。时光档案保留历史公开链接，启用动态模式后由 Worker、D1 与独立私有 R2 提供内容。参见[迁移、权限与公众号接入手册](TIME-ARCHIVE.md)。

## 数据源署名（Data sources & attribution）

“漫步世间”旅行地球使用以下第三方数据，署名集中记录于此，并保留在源码的 style source `attribution` 字段中：

- **EOX Sentinel-2 cloudless / Copernicus**（全球底图）：EOxCloudless [cloudless.eox.at](https://cloudless.eox.at) by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2020)。
- **Esri World Imagery**（高缩放细节影像）：Esri, Maxar, Earthstar Geographics, and the GIS User Community。
- **Mapterhorn**（地形高程 DEM / 山体阴影）：[mapterhorn.com](https://mapterhorn.com)。
- **Natural Earth**（110m 陆地轮廓与地点范围框等地理参考数据）：Natural Earth。
