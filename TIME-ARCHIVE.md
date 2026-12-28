# 时光档案运行手册

## 启用前

项目用 Astro 构建 GitHub Pages。保留 `/moments/`、`/studio/moments/`、旧记录 ID 和 `#month-YYYY-MM`。沿用北京时间划分记录日期，风景随设备本地时间在 05、08、17、20 时切换。正文保留原语言，切换语言会更新界面、日期、标题及描述。

| 模式 | 数据来源 | 用途 |
| --- | --- | --- |
| 未设置 PUBLIC_ARCHIVE_LIVE | 已发布的历史 Markdown，按月生成静态文件，原有后台仍可使用 | 迁移前预览 |
| PUBLIC_ARCHIVE_LIVE=1 | 现有 Worker 通过 ARCHIVE 和 VAULT 查询 | 正式运行、权限管理、微信和留言 |

动态模式不生成历史月份文件，不将时光档案写入静态搜索和封面索引。只有调用者可见的记录参与日历、年度回顾、全文检索及附件查询。主人在管理视图中看到完整档案，在访客视图中预览公开范围。受邀列表按 GitHub 数字 ID 管理，当前所有获邀者共享同一个受邀范围。撤销后下一次请求即失去访问权。已被他人下载的副本无法远程收回。

**迁移前先处理历史公开副本。** 老系统有可能把已转私人的照片保留在公开 Git 仓库、旧 Pages 产物或公开媒体桶。构建会过滤未被公开内容引用的图片及缩略图，但不会删除远端旧文件。先确认备份可读、迁入私有桶且其他板块未引用这些文件，再单独安排仓库文件清理、CDN 旧对象删除及缓存清除。Git 历史清理会改写提交，须单独评估。切勿将含有私密内容的备份、SQL、访问令牌或本地 Wrangler 状态提交到 Git。

## 备份和预演

使用与 CI 一致的 Node 24 或更新版本，安装 FFmpeg。以下命令从项目根目录执行。迁移期间暂停作者写入，确认本地历史记录与远端主分支一致。

```sh
npm ci
npx wrangler whoami
node scripts/archive-backup.mjs
```

脚本只读取远程 KV 的 `private:moments:` 前缀，并将它与 Git HEAD 的历史内容、上传文件和配置存到个人主目录的独立备份文件夹。它不备份 OAuth、其他板块私密记录或整个 Cloudflare 账户。将输出目录设为 BACKUP，已有核对过的备份可直接使用。请将备份另存至加密盘。

```sh
export BACKUP='/替换为备份目录的绝对路径'
(cd "$BACKUP" && shasum -a 256 -c SHA256)
node scripts/archive-import.mjs "$BACKUP/private-kv.json" --check
node scripts/archive-config.mjs --local
npx wrangler d1 migrations apply ARCHIVE --local --config worker/archive.local.jsonc
node scripts/archive-import.mjs "$BACKUP/private-kv.json" --local
npx wrangler dev --local --ip 127.0.0.1 --port 8787 --config worker/archive.local.jsonc
```

另开终端执行以下命令，访问 [本地档案](http://127.0.0.1:48277/moments/)。本地配置禁用远程 AI、邮件，不含线上登录凭据。不要对外开放 Wrangler 的开发端口。

```sh
PUBLIC_ARCHIVE_LIVE=1 PUBLIC_API_URL=http://127.0.0.1:8787 npm run build
python3 -m http.server 48277 --bind 127.0.0.1 -d dist
```

导入脚本从当前工作树读取已发布的 Markdown 和媒体，从受保护的备份读取 KV 记录。遇到缺失文件、无效路径、重复 ID 或版本数量不一致时停止。先写入媒体再写索引，按 ID 避免覆盖已有记录。不要用重复导入来更新线上内容。若曾在准备期间写入新记录，重新核对差异后再切换。

## 已启用动态档案的站点升级

时光长廊直接读取现有档案，无需再导入历史文件，也不用搬迁 R2 对象。先核对 `worker/archive.remote.jsonc` 中的 Worker、D1 和私有 VAULT 绑定，保存现有 Worker 版本和 D1 备份。先在独立本地环境验证，再依次执行远程增量迁移、部署 Worker、发布 Pages。

```sh
npx wrangler d1 migrations list ARCHIVE --remote --config worker/archive.remote.jsonc
# 已经应用 0001、0002 的实例，本次仅需 0003_capsules.sql。
npx wrangler d1 migrations apply ARCHIVE --remote --config worker/archive.remote.jsonc
npx wrangler deploy --dry-run --config worker/archive.remote.jsonc
npx wrangler deploy --config worker/archive.remote.jsonc
```

验证 `/archive/timeline?offset=0` 只返回当前访问者可见的日期、ID 与首张照片信息，每页 500 条。`/archive/frames?ids=...` 每次最多取 30 条，并对每个 ID 重新校验权限。确认匿名访问 `/archive/capsules` 只得到空数组，再按原动态配置发布 Pages。保留 0003 新增列和封存表即可回退 Worker，旧版无法读取其中的胶囊。

只有管理员可以通过 `POST /archive/seal` 新建私人胶囊。必须设置未来的北京日期。封存时正文和媒体清单只存入独立的 `archive_capsules` 表，附件存入私有 VAULT，未写入可读取的媒体索引。到期前管理员也只能看到 ID 和开启日期，无法通过站点提前查看或修改，常规 ZIP 导出也不含封存内容。到达开启日北京时间零点后，管理员首次读取档案时，在同一事务中转入私人记录，保留原记录时间，激活附件索引。封存为应用层访问限制，具备 D1 或 R2 运维权限的人员仍能直接接触底层数据。完整灾备需单独保护 D1 和 VAULT。

## 生产切换

1. 确认 Cloudflare 账户中有现有 Worker `between-lines-writing` 与原 KV。查看 [D1 绑定](https://developers.cloudflare.com/d1/get-started/) 和 [R2 公共访问控制](https://developers.cloudflare.com/r2/buckets/public-buckets/)。仅为缺少的资源执行创建命令。不要把 VAULT 绑定到现有公共媒体桶。关闭新桶的 r2.dev 访问，不绑定公共域名，不配置匿名读取。
2. 用创建返回的真实 D1 UUID 生成配置。保留原 Worker、域名、KV、邮件、AI 和公共媒体绑定。远程操作前检查所选账户与资源名称。

```sh
npx wrangler d1 create ethanverse-archive --config worker/wrangler.jsonc
npx wrangler r2 bucket create ethanverse-vault --config worker/wrangler.jsonc
export ARCHIVE_D1_ID='替换为实际数据库UUID'
node scripts/archive-config.mjs
npx wrangler d1 migrations apply ARCHIVE --remote --config worker/archive.remote.jsonc
node scripts/archive-import.mjs "$BACKUP/private-kv.json" --remote
npx wrangler deploy --dry-run --config worker/archive.remote.jsonc
```

3. 验证导入总数和可见状态，核对日期、原图与缩略图。用 `npm test`、`npm run check` 和 `npm run worker:check` 做回归。正式切换时执行 `npx wrangler deploy --config worker/archive.remote.jsonc`。今后同样使用生成的远程配置，原始 wrangler.jsonc 不含动态档案绑定。
4. 在 GitHub 仓库 Settings → Secrets and variables → Actions → Variables 设置 `PUBLIC_ARCHIVE_LIVE` 为 `1`。更新主分支后执行 Deploy blog to GitHub Pages。不要将任何微信或 GitHub 密钥放入 Pages 构建。确认浏览器访问 `/archive/start`，静态产物不含 `archive-data`，再开放写入。
5. 分别用未登录、获邀和主人会话检查历史锚点、日历、搜索、年度统计、原图和缩略图。撤销邀请后检查旧会话。把测试记录调为私密，匿名直连附件应返回 404。核对无缓存响应。测试留言需先审核，关闭后应停止展示。部署后重新检查杂志、住宅、地球和导航。

**回滚**。切换前保存原 Pages 构建、Worker 版本和备份。若未开放写入，可恢复原 Worker 及原 Pages 版本，保留原 KV 和上传资源。若已有权限变更，先暂停访问并导出增量，保留动态模式且拒绝未授权读取，避免旧公开快照重新暴露已改私密的记录。不要清空 D1 或 R2。迁移脚本不改动源 Markdown 和 KV 记录。

## 登录、编辑与导出

主人使用原来的 GitHub 登录，进入管理视图的时光档案。受邀者使用独立 [GitHub OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)，回调地址为 `https://blog-api.1705021.xyz/auth/callback`。访客只读取用户 ID，不请求仓库权限。用以下命令交互式输入密钥，切勿把值粘入聊天或命令历史。

```sh
npx wrangler secret put VIEWER_CLIENT_ID --config worker/archive.remote.jsonc
npx wrangler secret put VIEWER_CLIENT_SECRET --config worker/archive.remote.jsonc
```

- 在档案的“管理”中添加受邀 GitHub 数字 ID。受邀者在访客页面选择“受邀登录”。会话最多两小时，可主动退出。
- 新记录默认仅自己。编辑支持时间、正文、心情、地点、链接、分类、标签及附件。公开才可开启留言。每次最多 12 个附件，单个文件上限 20 MiB，整个请求上限 24 MiB。正文用纯文本展示。
- 勾选记录后可跨日期批量操作，每次上限 40 条。删除为逻辑删除，退出所有可见查询，底层对象保留供恢复。没有自动永久清除。
- 转随笔会复制到既有私人草稿箱，原记录保留。适配原编辑器，最多复制 9 张图片和 1 个视频，单个上限 8 MiB，总计上限 12 MiB。音频及放不下的附件保留在原记录，草稿中标明来源。发布前检查正文、隐私和封面。
- “管理 → 导出档案和附件”下载 ZIP，按记录 ID 存放 JSON，附件用 JSON 中的 key 对应，包含缩略图。导出在浏览器内组装，超大档案应改用 D1 和私有桶的独立备份。导出文件包含私密内容。
- 留言每个来源五分钟最多 3 条，先进入审核队列。按需通过或删除。公开接口每分钟每来源 180 次请求。不要开启记录请求正文、授权头或回调签名的日志。

## 微信公众号

核实了[消息与事件推送](https://developers.weixin.qq.com/doc/subscription/guide/dev/push/)、[普通消息格式](https://developers.weixin.qq.com/doc/subscription/guide/product/message/Receiving_standard_messages.html)、[加解密规则](https://developers.weixin.qq.com/doc/subscription/guide/dev/push/encryption.html)和[被动回复](https://developers.weixin.qq.com/doc/subscription/guide/product/message/Passive_user_reply_message.html)。这些是接口约定，不能证明某个个人号已经获权。

1. 在[微信公众平台](https://mp.weixin.qq.com/)完成注册和管理员验证。登录[微信开发者平台](https://developers.weixin.qq.com/platform)，进入“我的业务 → 公众号”，逐项查看消息与事件推送、接收普通消息、被动回复、[稳定版调用凭据](https://developers.weixin.qq.com/doc/subscription/api/base/api_getstableaccesstoken.html)与[获取临时素材](https://developers.weixin.qq.com/doc/subscription/api/material/temporary/api_getmedia.html)的实际权限。已有消息服务的账号先记录原配置，切换后消息流向会改变。
2. 准备公众号 AppID、随机 Token 和后台生成的 43 字符 EncodingAESKey。若获准使用媒体下载，再配置 AppSecret。用下面的命令分别输入，各值必须与公众号后台一致。

```sh
npx wrangler secret put WX_APPID --config worker/archive.remote.jsonc
npx wrangler secret put WX_TOKEN --config worker/archive.remote.jsonc
npx wrangler secret put WX_AES_KEY --config worker/archive.remote.jsonc
npx wrangler secret put WX_SECRET --config worker/archive.remote.jsonc
```

3. 服务器 URL 使用 `https://blog-api.1705021.xyz/archive/wechat`，HTTPS 443，选择 **XML、安全模式**。提交时微信发送 GET 校验。Worker 核对时间、nonce 和签名后原样返回 echostr。业务消息只接收签名有效且 AppID 匹配的 AES 密文。无需向公众号暴露 D1、R2 或 GitHub 密钥。
4. 关注该公众号，发送 `#我的ID` 获取本人在此公众号下的 OpenID。它只回显发送者自己的 ID，不创建记录。主人在档案管理中手动加入微信白名单。其他未授权消息一律不入档。
5. 先发送一条普通文字和一张照片，核对每条只入库一次，回复后主人能查看、匿名不能查看，再尝试其他媒体及指令。微信要求约 5 秒内完成响应，[临时素材](https://developers.weixin.qq.com/doc/subscription/api/material/temporary/api_uploadtempmedia.html)通常仅保留 3 天。当前实现同步拉取，慢网络或大文件可能超时。未收到成功提示时先查网站，再重新发送。遇到 40164 应核对微信 IP 白名单和实际出站地址。不要放宽白名单或把 AppSecret 交给第三方。需要固定出口时先配置受控出口。
6. 无媒体权限时，继续使用获准的文字回调，媒体通过手机网站上传。没有推送权限则使用网站记录，或用官方测试号在隔离环境验证。视频仅接受可信域名 HTTPS 下载地址。语音保留原文件和微信可选 Recognition 字段，未另接转写服务，浏览器不能播放 AMR 时可下载。微信图片缺少独立缩略图时按需加载原文件。

| 消息 | 作用范围 |
| --- | --- |
| 普通文字、图片、语音、视频、位置、链接 | 当前消息创建一条仅自己可见的记录 |
| `#日记 今天下雨`、`#灵感 内容`、`#旅行 内容` | 当前文字同时分类 |
| 单独发送 `#日记`、`#灵感`、`#旅行`、`#私人` | 同一 OpenID 最近一条未删除记录 |
| `#公开`、`#撤回` | 提示上一条记录摘要，两分钟内另发 `#确认公开` 或 `#确认撤回`。绑定记录 ID 和版本，记录改变即失效 |
| `#随笔` | 将上一条复制为人生随笔私人草稿 |
| `今日记录`、`随机回忆` | 只返回该发送者自己的微信记录，今日摘要最多十条 |

禁止接入个人微信机器人、聊天记录抓取或朋友圈抓取。新消息按公众号与 MsgId 去重。已接收的消息发生异常时不会冒充保存成功。
