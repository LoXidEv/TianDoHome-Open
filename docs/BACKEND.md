# 后端与后台管理说明（Vercel 全自动部署）

站点已从纯静态站点升级为「前后端一体」：前端仍是 Vue 3 + Vite，后端 API 以 Vercel Serverless Functions 的形式放在仓库根目录的 `api/` 下，与前端一起推送即可自动部署，**不需要单独购买或部署服务器**。

同时移除旧版 `/editor` 浏览器草稿编辑器，改为全新的 `/dashboard` 后台管理系统。站点配置与语言包直接读取仓库内的 `src/config/*.jsonc` 与 `src/i18n/locales/*.json`（静态模式，进站不请求任何数据），仅进入博客页面时才请求 `GET /api/posts` 并显示「正在加载博客文章」顶部提示。

---

## 1. 全免费与存储服务选择

整套方案只使用免费额度，不需要信用卡、不需要额外服务器：

| 服务 | 用途 | 免费策略 |
| --- | --- | --- |
| Vercel Hobby | 前端静态托管 + Serverless API | 个人站点免费额度足够 |
| Upstash Redis（Vercel Marketplace 中的 Vercel KV 同为 Upstash） | 保存文章与后台用户 | 免费额度：每月 50 万次命令、256MB 存储，无需自建、无需信用卡 |
| 本地 JSON 文件（`.data/`） | 仅本地开发 / 自托管时的自动回退 | 免费，随项目运行 |

### 为什么选 Upstash Redis（Vercel KV）

- **全球可访问（包括中国大陆）**：Upstash 提供标准 HTTPS REST 接口，可全球访问；存储只由服务端 API 访问（浏览器不直连数据库），Vercel 边缘就近调用，中国大陆用户通过网站域名同样可以正常读取配置与文章。
- **无需额外部署**：本质是托管 Redis，不需要自己开机器、配置数据库或维护连接池；在 Vercel 项目中绑定后会自动注入环境变量。
- **Serverless 友好**：纯 HTTP REST 调用，天然适配 Vercel Functions 的短生命周期与多实例；不依赖长连接，不需要加额外 SDK（`server/storage.js` 直接使用 `fetch`）。
- **全免费**：免费额度对个人站点绰绰有余，不产生任何收费。

> 说明：Vercel 的 Serverless 文件系统是只读的，所以云端写入必须使用托管存储；在 Vercel 上未绑定 Upstash 时，站点仍可正常展示种子数据，但后台保存配置 / 文章会返回提示 `未配置存储服务`。

---

## 2. 目录结构

```text
api/
  [...path].js          # 根级接口入口：/api/health、/api/posts、/api/feed、/api/codetime、/api/signatures、/api/friends、/api/friend-links
  auth/[...path].js     # /api/auth/*（login / me / change-password / 2fa / 2fa-setup / 2fa-enable / 2fa-disable）
  auth/2fa/[...path].js # /api/auth/2fa/*（兼容深层路径 setup / enable / disable；每一级 catch-all 只承接该目录下一段路径）
  dashboard/[...path].js# /api/dashboard/*（总览、文章、签名令牌、活动奖励、邮件模板、签名管理、备份、数据库管理、朋友圈 RSS 订阅、友链管理）
  dashboard/friend-links/[...path].js # /api/dashboard/friend-links/*（review / applications）
  signatures/[...path].js # /api/signatures/*（verify / lottery）
  friend-links/[...path].js # /api/friend-links/*（apply）
                        # 说明：Vercel Hobby 计划单个部署最多 12 个 Serverless Functions，因此只保留这几个入口（共 7 个），
                        # 全部统一交给 server/handler.js 按路径分发；另外 Vercel 纯静态输出（Vite）项目中，
                        # 每一级 catch-all 只匹配该目录下的一段路径（如 api/auth/[...path].js 能接住
                        # /api/auth/2fa，但接不住 /api/auth/2fa/setup），更深的路径需再加一级目录 catch-all，
                        # 或改用单段别名（推荐，如 /api/auth/2fa-setup）；
                        # 新增多段路径接口时务必同步补齐对应目录的 catch-all 入口，否则线上会被 Vercel 直接 404
server/
  handler.js            # API 路由与响应处理（Vercel 与本地共用同一套逻辑）
  env.js                # 本地环境变量加载（.env.local / .env，不覆盖已有变量）
  storage.js            # 存储适配层：Upstash Redis REST / 本地 JSON 文件
  codetime.js           # CodeTime 数据代理与内存缓存
  mail.js               # Resend 邮件发送、抽奖邮件模板与友链审核通知邮件（默认 HTML 模板 / 占位符渲染）
  friendLinks.js        # 友链云配置：云端友链维护、访客申请提交与后台审核（通过 / 拒绝通知邮件）
  signatures.js         # 签名令牌 / 访客签名 / 活动奖励 / 抽奖记录存储与 SVG 净化
  database.js           # 后台数据库管理（集合概览、指定集合读取、清空）与总览统计
  rss.js                # 朋友圈 RSS 订阅：订阅源管理、RSS/Atom 抓取解析、聚合与自动刷新
  auth.js               # 简单用户与鉴权（前端 SHA-256 预哈希 + scrypt 密码哈希 + HMAC 令牌 + TOTP 双因素验证）
  site.js               # 提供 RSS 订阅流所需的静态站点信息
  posts.js              # Markdown frontmatter 解析 / 渲染 / 序列化、文章读写
  seed/
    site.js             # 自动生成的默认配置种子（website / theme / locales）
    posts.js            # 自动生成的默认文章种子
  dev-middleware.js     # Vite 开发 / 预览服务器中间件（本地挂载 /api）
  index.js              # 独立 Node API 服务（前后端分离部署）
scripts/
  sync-seed.mjs         # 从 src/config、src/i18n、src/content/blog 同步种子文件
src/views/DashboardPage.vue # 后台管理系统 /dashboard
src/utils/api.js        # 前端 API 请求封装（自动携带登录令牌）
```

---

## 3. 环境变量

在 Vercel 项目 Settings → Environment Variables 中配置（本地开发可写在 `.env.local`，不要提交到 Git）：

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `KV_REST_API_URL` | 推荐 | Upstash / Vercel KV 的 REST 地址（绑定 Upstash 后自动注入） |
| `KV_REST_API_TOKEN` | 推荐 | Upstash / Vercel KV 的 REST Token（绑定后自动注入） |
| `UPSTASH_REDIS_REST_URL` | 可选 | 直连 Upstash 时使用（与 `KV_REST_API_URL` 二选一） |
| `UPSTASH_REDIS_REST_TOKEN` | 可选 | 直连 Upstash 时使用 |
| `AUTH_SECRET` | 生产必填 | 登录令牌签名密钥，请设置为随机长字符串 |
| `DASHBOARD_USERNAME` | 可选 | 默认管理员用户名，默认 `dashboard` |
| `DASHBOARD_PASSWORD` | 可选 | 默认管理员密码，默认 `tiandohome2026`（首次上线请务必修改） |
| `PUBLIC_SITE_URL` | 可选 | 订阅流（RSS）中的站点绝对地址，如 `https://your-domain.com`；不填则自动取请求的 Host |
| `CORS_ORIGIN` | 可选 | 前后端分离部署时允许的前端来源，默认 `*` |
| `CODETIME_UID` | 可选 | CodeTime 用户 UID，不填写时 `/api/codetime` 返回 502，需启用编程时长卡片时配置 |
| `RESEND_API_KEY` | 抽奖必填 | Resend 邮件服务的 API Key，用于发送抽奖中奖 / 未中奖通知；未配置时抽奖仍会记录结果，但 `emailSent` 为 `false` |
| `RESEND_FROM` | 抽奖推荐 | 发件人，如 `My Site <noreply@your-domain.com>`（域名需在 Resend 验证）；默认 `TianDoHome <onboarding@resend.dev>` |
| `RESEND_REPLY_TO` | 可选 | 通知邮件的回复地址 |
| `SITE_NAME` | 可选 | 通知邮件标题 / 落款中的站点名，默认 `TianDoHome` |
| `SITE_LOGO` | 可选 | 通知邮件 Logo 图片地址，默认 `/img/logo/TDSLogo.png`；站内相对路径会在配置了 `PUBLIC_SITE_URL`（或 Vercel 自动注入的域名变量）时拼成绝对地址，也可直接填写绝对 URL |
| `DATA_DIR` | 可选 | 本地文件存储目录，默认 `./.data` |
| `VITE_API_BASE` | 可选 | **前端构建时**变量：API 服务地址。留空表示同源 `/api/*`（Vercel 一体部署）；分离部署时填后端域名，如 `https://api.example.com` |

> 本地开发不配置任何变量也能直接运行：自动使用 `.data/` 文件存储与默认管理员 `dashboard / tiandohome2026`。
>
> **本地环境变量文件**：仓库提供 `.env.example` 作为完整变量清单；本地复制为 `.env.local`（或 `.env`）填写即可。API 启动时会由 `server/env.js` 自动读取 `.env.local`、`.env`（已存在的进程环境变量优先，不覆盖），因此本地开发 / 预览 / `node server/index.js` 都能直接使用 Resend 抽奖邮件（填入 `RESEND_API_KEY`）、自定义管理员账号等能力，无需手动导出变量。`.env` 与 `.env.*` 已加入 `.gitignore`，仅 `.env.example` 会提交。

---

## 4. Vercel 全自动部署

### 4.1 一体部署（推荐）

1. 把仓库推送到 GitHub / GitLab / Gitee。
2. 打开 Vercel → **Add New… → Project** → 选择该仓库。
3. Framework Preset 会自动识别为 **Vite**，构建命令 `pnpm build`，输出目录 `dist`；无需修改。
4. 在 Vercel 项目的 **Storage**（或 Marketplace）中搜索 **Upstash Redis**，选择免费 Free 计划并 **Connect** 到项目，环境变量 `KV_REST_API_URL` / `KV_REST_API_TOKEN` 会自动注入（One-click，免费）。
5. 在 Settings → Environment Variables 中补充 `AUTH_SECRET`（推荐同时设置自己的 `DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD`）。
6. 点击 **Deploy**。之后每次 `git push`，Vercel 会自动重新构建并部署前端与 `api/` 函数，**无需任何手动步骤**。

部署完成后：

- 站点：`https://<your-project>.vercel.app/`
- 后台管理：`https://<your-project>.vercel.app/dashboard`
- RSS 订阅：`https://<your-project>.vercel.app/feed.xml`
- API 健康检查：`https://<your-project>.vercel.app/api/health`

`vercel.json` 已配置：

- `/feed.xml` → `/api/feed` 的友好订阅地址重写；
- 非 API、非静态资源的路径回退到 `/index.html`，保证 `/blog/:id`、`/dashboard` 等前端路由直接访问不 404。

### 4.2 首次上线操作

1. 访问 `/dashboard`，使用默认管理员 `dashboard / tiandohome2026` 登录。
2. 立即进入「账号安全」修改密码（或事先通过 `DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD` 指定）。
3. 站点内容 / 主题 / 多语言文案均为仓库静态配置：直接编辑 `src/config/*.jsonc` 与 `src/i18n/locales/*.json` 后重新构建部署（后台已移除「配置管理」）。
4. 在「文章管理」中新建 / 编辑 / 删除文章，或点击「下载 MD」导出文章。
   - 文章与 RSS 订阅流会同步更新；用户进入博客页面时由 `/api/posts` 拉取（期间顶部提示加载）。
   - 下载的 `<id>.md` 与 `src/content/blog/*.md` 格式一致（frontmatter + Markdown 正文），可直接放入本地仓库并把种子同步后重新部署，即可把云端文章迁移回本地静态站点。
   - 也可点击「上传 MD」选择本地配置好的 `.md` 文件，后台会解析 frontmatter 并自动填写到文章表单（ID 默认取文件名），确认后保存即可把本地文章迁移到云端。

### 4.3 种子数据与同步

`server/seed/site.js` 与 `server/seed/posts.js` 是仓库内默认配置 / 文章的初始种子（用于 API 存储为空时兜底）。如果你直接修改了 `src/config/*.jsonc`、`src/i18n/locales/*.json` 或新增了 `src/content/blog/*.md`，请执行：

```bash
pnpm seed:sync
```

然后提交生成的 `server/seed/*` 文件。运行时以后台保存的存储数据为准；后台点击「恢复默认」会清除存储覆盖，重新使用种子数据。

---

## 5. 本地开发

```bash
pnpm install
pnpm dev
```

Vite 开发服务器（默认 `http://localhost:5173`）会通过内置中间件直接挂载同一套 API（`/api/*` 与 `/feed.xml`），无需另开进程：

- 本地 API 数据默认保存到项目根目录的 `.data/`（已加入 `.gitignore`）；
- 本地默认管理员：`dashboard / tiandohome2026`；
- 访问 `http://localhost:5173/dashboard` 即可进入后台。

如需单独运行后端（例如调试前后端分离）：

```bash
# 终端 1：启动独立 API 服务，默认监听 4000
pnpm api

# 终端 2：前端指向该 API
VITE_API_BASE=http://localhost:4000 pnpm dev
```

---

## 6. 前后端分离部署

API 服务本身不依赖 Vercel 专用 API，核心逻辑在 `server/` 目录下，可在任意 Node.js 18+ 环境运行。

### 方案 A：API 仍由 Vercel 托管，前端放其它静态托管

1. 将本仓库部署到 Vercel（同上，绑定免费 Upstash）。
2. 前端在另一处静态托管（Nginx、Cloudflare Pages、对象存储 CDN 等）构建时设置：
   ```bash
   VITE_API_BASE=https://<your-project>.vercel.app pnpm build
   ```
3. 在 Vercel 设置 `CORS_ORIGIN` 为前端域名（如 `https://blog.example.com`）。
4. 订阅流地址会自动变为 `https://<your-project>.vercel.app/api/feed`（博客页右下角 RSS 链接与前端逻辑已自动适配）。

### 方案 B：前后端都在自己的服务器

```bash
# 后端：Node.js 18+，设置环境变量后启动 API 服务
PORT=4000 \
AUTH_SECRET=your-random-secret \
DASHBOARD_USERNAME=dashboard \
DASHBOARD_PASSWORD=your-password \
DATA_DIR=/var/lib/tiandohome \
node server/index.js

# 前端：构建时指向后端地址
VITE_API_BASE=https://api.example.com pnpm build
```

- 使用 Upstash 时设置 `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` 即可多实例共享数据；不设置则使用 `DATA_DIR` 下的 JSON 文件（需保证磁盘持久化）。
- 用 Nginx / Caddy 反向代理并配置 HTTPS；设置 `CORS_ORIGIN` 为前端域名。
- 前端 `dist/` 交给任意静态服务器 / CDN，并配置 SPA 回退到 `index.html`。

---

## 7. API 一览

所有接口均返回 JSON（订阅流除外），统一响应头带 CORS。需要登录的接口通过 `Authorization: Bearer <token>` 鉴权。

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/api/health` | 否 | 健康检查与当前存储驱动（`upstash` / `file`） |
| `GET` | `/api/posts` | 否 | 获取公开文章列表（已渲染 HTML，按日期倒序） |
| `GET` | `/api/posts/:id` | 否 | 获取单篇公开文章 |
| `GET` | `/api/feed` / `/feed.xml` | 否 | RSS 2.0 订阅流（含全文 `content:encoded`） |
| `GET` | `/api/friends` | 否 | 朋友圈聚合：返回启用中订阅源的最新文章 `{ sources: [{ id, name, siteUrl, avatar, itemCount }], items: [{ id, sourceId, sourceName, title, link, excerpt, cover, publishedAt }], updatedAt }`；支持 `?limit=`（1~200，默认 60）与 `?sourceId=` 过滤；读取时自动刷新超过 30 分钟未更新的订阅源（单次请求最多刷新 2 个） |
| `GET` | `/api/friend-links` | 否 | 获取已审核通过的云端友链 `{ links: [{ id, title, desc, url, avatar }] }`（前端与本地 `website.jsonc` 的 `friend.links` 合并去重展示） |
| `POST` | `/api/friend-links/apply` | 否 | 提交友链申请（待后台审核），body `{ title, desc, url, avatar?, email?, message?, lang? }`；`title` ≤ 60、`desc` ≤ 200、`url` 自动补全协议并限制 http/https、`email` 选填但需格式合法、`message` ≤ 500；`lang` 为访客在站点选择的语言（`zh / tc / en`），会记录在申请记录 `locale` 上，审核结果邮件即按该语言发送；站点已在友链中返回 409 `friend_exists`，已有待审核申请返回 409 `friend_pending` |
| `GET` | `/api/dashboard/friend-links` | 是 | 后台获取云端友链与申请列表 `{ links, applications, mailConfigured }`（`applications` 含 `status: pending / approved / rejected`、`reason`、`email` 等，按时间倒序） |
| `POST` | `/api/dashboard/friend-links` | 是 | 手动添加云端友链，body `{ title, desc, url, avatar? }`（同名校验、重复链接返回 409） |
| `PUT` | `/api/dashboard/friend-links?id=` | 是 | 编辑云端友链（body 同上） |
| `DELETE` | `/api/dashboard/friend-links?id=` | 是 | 删除云端友链（不影响本地配置的友链） |
| `POST` | `/api/dashboard/friend-links/review` | 是 | 审核友链申请，body `{ id, decision: 'approve' \| 'reject', reason? }`；通过时自动加入云端友链，拒绝时记录 `reason`；若申请填写了邮箱，通过 / 拒绝均按申请记录的语言（`application.locale`，缺省简体中文）发送对应邮件（拒绝邮件含原因）；返回 `{ application, link, mailSent, mailError, mailSkipped }`（邮件失败不回滚审核结果） |
| `DELETE` | `/api/dashboard/friend-links/applications?id=` | 是 | 删除申请记录 |
| `GET` | `/api/codetime` | 否 | 代理 codetime.dev 累计编程时长，返回 `{ minutes, hours, updatedAt }`（服务端缓存 5 分钟） |
| `GET` | `/api/signatures` | 否 | 分页获取签名列表（`?page=&pageSize=`，默认 12，最大 30，按时间倒序，不返回令牌信息）；开发环境会追加 14 条 `demo: true` 示例签名用于预览（`SIGNATURE_DEMO=0` 可关闭，生产环境不返回） |
| `POST` | `/api/signatures` | 令牌 | 提交签名，body `{ token, message, svg }`；校验令牌状态 / 有效期 / 次数并净化 SVG 后保存，同时消耗一次令牌使用次数；返回 `{ signature, reward }`，`reward` 为令牌所属活动的奖励 `{ campaign, title, link, code, note, lottery }`（未分配活动时为 `null`；`lottery` 为 `{ enabled, prizes: [{ id, name, probability }], noWinProbability, winnerLimit, winnersCount, remainingWinners, endsAt, drawMode, drawCount, drawn, ended, joinDeadline, joinWindowMinutes }` 或 `null`；`drawMode` 为 `instant / count / time`，`drawn` 表示是否已开奖）。签名草稿仅保存在访客浏览器本地（`localStorage`），不上传云端数据库，也没有后端草稿接口 |
| `POST` | `/api/signatures/verify` | 否 | 校验签名令牌，body `{ token }`，返回 `{ valid, reason?, remainingUses?, expiresAt?, campaign? }`；令牌已分配活动时 `campaign` 为 `{ id, name, lotteryEnabled }`（签名页会提示绑定的项目） |
| `POST` | `/api/signatures/lottery` | 否（凭签名 ID） | 参加活动抽奖，body `{ signatureId, email, lang? }`（`lang` 为访客站点语言 `zh / tc / en`，用于结果邮件；立即开奖时直接按该语言发送，延迟开奖时记录到参与记录、开奖时按记录语言发送）；三种开奖方式由活动的 `lotteryDrawMode` 决定：`instant` 参加时立即开奖（服务端按奖品概率随机抽取，概率之和的剩余部分为未中奖，结果随响应返回并立即发邮件）；`count` 达到 `lotteryDrawCount` 人自动开奖、`time` 到达截止时间自动开奖（两者都先记录参与、返回 `pending: true`，开奖由下一次参与 / 访问签名墙 / 后台查看活动时触发批量开奖，人数模式到期后也会自动开奖）。**提交签名后 15 分钟内必须填写邮箱参加**，超过时限返回 400 `lottery_forfeit`；活动已开奖或到期返回 400 `lottery_ended`；中奖人数达到上限 `lotteryWinnerLimit` 后不再随机中奖；同一个签名只能参加一次（409 `lottery_joined`），同一个邮箱在同一活动也只能参加一次（409 `lottery_email_joined`，不区分大小写）；返回 `{ result: { lotteryId, won, pending, campaign, prize, email, emailSent, message? } }`（`prize` 为中奖奖品名，未中奖为空；`pending` 为 `true` 表示已成功参与、等待开奖） |
| `GET` | `/api/dashboard/signature-tokens` | 是 | 获取全部签名许可令牌（含令牌原文、使用次数、有效期与状态） |
| `POST` | `/api/dashboard/signature-tokens` | 是 | 生成令牌，body `{ label?, expiresInDays?, expiresAt?, maxUses?, campaignId? }`（`maxUses=0` 不限次数；`campaignId` 分配活动，留空表示无奖励）；若令牌有到期时间且绑定的活动「持续时间与令牌到期时间一致」，会同步活动的 `lotteryEndsAt` |
| `PUT` | `/api/dashboard/signature-tokens?id=` | 是 | 更新令牌：`status`（`active` / `revoked`）、`label`、`maxUses`、`expiresInDays`（`0` 清除有效期）、`campaignId`（`""` 取消活动分配）；到期时间 / 状态 / 绑定活动变化后同步相关活动的 `lotteryEndsAt`（仅 `lotteryDurationMode = token` 的活动，取绑定令牌中最晚的到期时间） |
| `GET` | `/api/dashboard/signature-campaigns` | 是 | 获取全部签名活动奖励（`{ campaigns }`，含名称、奖励标题 / 链接 / 兑换码池 `rewardCodes`（`[{ id, code, used, usedAt, signatureId }]`）与统计 `rewardCodesTotal` / `rewardCodesUsed` / `rewardCodesRemaining`、抽奖配置 `lotteryEnabled` / `prizes`（`[{ id, name, probability }]`）/ `lotteryWinnerLimit` / `lotteryDurationHours` / `lotteryDurationMode`（`hours / token`）/ `lotteryEndsAt` / `lotteryDrawMode`（`instant / count / time`）/ `lotteryDrawCount` / `lotteryDrawnAt` / `lotteryDrawTrigger` / `lotteryEnded` 与统计 `lotteryEntries` / `lotteryWinnersCount` / `lotteryRemainingWinners`、抽奖参与记录 `lotteryList`（`[{ id, email, won, prize, createdAt, emailSent, pending }]`，按时间倒序，供后台展示参与邮箱与中奖名单）；读取时会检查并执行满足条件的自动开奖） |
| `POST` | `/api/dashboard/signature-campaigns` | 是 | 新建活动，body `{ name, rewardTitle?, rewardLink?, rewardCodes?, rewardNote?, lotteryEnabled?, prizes?, lotteryWinnerLimit?, lotteryDurationHours?, lotteryDurationMode?, lotteryDrawMode?, lotteryDrawCount? }`；`rewardCodes` 为兑换码池（字符串数组或按行分隔的字符串，自动去重去空，最多 200 个、单个 ≤ 120 字符），访客提交签名时发放一个未使用的码并立即标记已使用（自动移出可用池），返回列表含 `rewardCodes`、`rewardCodesTotal` / `rewardCodesUsed` / `rewardCodesRemaining`；保存编辑时按码匹配保留已使用状态。未开启抽奖时至少填写链接 / 兑换码 / 说明之一（链接需以 `http://`、`https://` 或 `/` 开头）；开启抽奖时不再需要链接与兑换码，`prizes` 至少 1 项（最多 10 项，每项 `name` + `probability` 为 0~100，概率之和不超过 100%，剩余为未中奖），且必须配置 `lotteryWinnerLimit`（中奖人数上限，整数 ≥ 1，达到后其余参加者均为未中奖）；`lotteryDrawMode` 默认 `instant`（参与即开奖），`count` 时需配置 `lotteryDrawCount`（达到参与人数自动开奖，到期后也会自动开奖），`time` 为到期自动开奖；`lotteryDurationMode` 默认 `hours`（需配置 `lotteryDurationHours` 1~8760 小时，保存时据此计算截止时间 `lotteryEndsAt`），设为 `token` 时持续时间与绑定令牌的到期时间一致（保存后随令牌到期时间同步）。`PUT /api/dashboard/signature-campaigns?id=` 更新、`DELETE ?id=` 删除同理 |
| `PUT` | `/api/dashboard/signature-campaigns?id=` | 是 | 更新活动（body 同上，支持部分字段） |
| `DELETE` | `/api/dashboard/signature-campaigns?id=` | 是 | 删除活动，并解除令牌对该活动的分配（令牌仍可提交） |
| `DELETE` | `/api/dashboard/lottery-entries?id=` | 是 | 删除单个抽奖参与记录（后台删除参与邮箱，方便活动管理）；删除后该签名与邮箱可重新参加，中奖名额同步释放（已发送的邮件不会撤回） |
| `DELETE` | `/api/dashboard/signature-tokens?id=` | 是 | 删除令牌（删除后该令牌无法再用于提交签名） |
| `GET` | `/api/dashboard/signatures` | 是 | 获取访客提交的全部签名（`{ items, total }`，含 SVG、留言与提交时间）。访客不能自行删除签名，删除仅在此后台接口进行 |
| `GET` | `/api/dashboard/email-template` | 是 | 获取邮件模板 `{ template, defaults }`：`template = { locales: { zh, tc, en } }`，每种语言含 `{ layoutHtml, emails: { lotteryWin, lotteryLose, friendApproved, friendRejected } }`，每类邮件含 `{ subject, heading, body }`；`layoutHtml` 为该语言所有邮件共用的统一版式（用 `{heading}` 放标题、`{content}` 放正文），未自定义时返回默认模板。外发邮件按访客在站点选择的语言（`zh / tc / en`）自动选用对应模板，未配置的语言回退到 `zh`（简体中文） |
| `PUT` | `/api/dashboard/email-template` | 是 | 保存邮件模板，body 为 `{ locales: { zh, tc, en } }`（三种语言均需提供；每种的 `layoutHtml` 非空且 ≤ 30000 字符，四类邮件均需填写 `subject / heading / body`，`subject`、`heading` ≤ 200、`body` ≤ 20000 字符）；body `{ reset: true }` 恢复默认模板；旧版单语言模板（`{ layoutHtml, emails }`）读取时自动迁移为 `zh`，其余语言使用默认模板。版式占位符：`{logo}`（Logo 地址，默认 `/img/logo/TDSLogo.png`，可用 `SITE_LOGO` 覆盖）`{siteName}` `{heading}` `{content}` `{email}`；专属文案占位符：`{siteName}` `{campaign}` `{prize}` `{friendName}` `{friendUrl}` `{reason}` `{email}` `{logo}`；HTML 中的占位符值会做 HTML 转义，未填写拒绝原因时会自动移除包含 `{reason}` 的整段 |
| `GET` | `/api/dashboard/backup` | 是 | 导出数据备份 JSON：`{ app, version, exportedAt, posts, signatures, signatureTokens, signatureCampaigns, lotteryEntries }`（文章含原始 Markdown；抽奖记录含 `won` / `prize`）；不含管理员账号（密码哈希 / 双因素密钥） |
| `DELETE` | `/api/dashboard/signatures?id=` | 是 | 在后台删除指定签名 |
| `GET` | `/api/dashboard/overview` | 是 | 后台总览统计（不需要双因素验证）：存储驱动、各集合记录数与占用字节 `collections`、功能统计 `stats`（文章 / 签名 / 令牌 / 活动 / 抽奖 / 邮件）、最近记录 `recent` |
| `GET` | `/api/dashboard/database?action=overview` | 登录 + 已绑定双因素 | 数据库管理概览（同总览统计）；必须已绑定（启用）双因素验证器并带 `X-2FA-Code: <6 位验证码>` 请求头，否则返回 403 且 `reason` 为 `totp_not_enabled`（未绑定）、`totp_required`（缺失）或 `totp_invalid`（错误 / 过期） |
| `GET` | `/api/dashboard/database?action=collection&name=` | 登录 + 已绑定双因素 | 读取指定集合完整数据，`name` ∈ `posts / signatures / tokens / campaigns / lottery / email_template / users`（`users` 已脱敏，不含密码哈希与 TOTP 密钥）；权限校验同上 |
| `POST` | `/api/dashboard/database` | 登录 + 已绑定双因素 | 清空集合，body `{ action: 'clear', name }`；支持 `signatures / tokens / campaigns / lottery / email_template`（`email_template` 为恢复默认模板），`posts` 与 `users` 受保护不可清空；返回 `{ ok, removed, name }`；权限校验同上 |
| `GET` | `/api/dashboard/rss` | 是 | 获取朋友圈 RSS 订阅源列表 `{ sources, totalItems, updatedAt }`（含 `url / siteUrl / avatar / enabled / lastFetchedAt / lastError / itemCount`） |
| `POST` | `/api/dashboard/rss` | 是 | 添加订阅源，body `{ name?, url, siteUrl?, avatar? }`（`url` 必须为 http/https，重复地址返回 409）；添加后立即抓取一次（失败只记录 `lastError`，仍可保存）；body `{ action: 'refresh', id? }` 刷新全部启用的订阅源或指定订阅源，返回 `{ sources, refreshed, failed, totalItems }` |
| `PUT` | `/api/dashboard/rss?id=` | 是 | 更新订阅源 `name / url / siteUrl / avatar / enabled`；地址变更时清空该源已抓取文章；启用时自动刷新一次 |
| `DELETE` | `/api/dashboard/rss?id=` | 是 | 删除订阅源，并移除其已抓取的文章 |
| `POST` | `/api/auth/login` | 否 | 登录，body `{ username, passwordHash }`，返回 `{ token, user }`（启用双因素后登录仍只需账号密码；`user.twoFactorEnabled` 表示是否启用）。`passwordHash` 为前端预哈希值 `sha256('tiandohome:v1:' + password)` 的 64 位小写十六进制串，不接受明文密码 |
| `GET` | `/api/auth/me` | 是 | 获取当前登录用户 |
| `POST` | `/api/auth/change-password` | 是 | 修改密码，body `{ currentPasswordHash, newPasswordHash }`（同样为前端预哈希值，非明文密码） |
| `GET` | `/api/auth/2fa` | 是 | 查询双因素状态 `{ enabled, pending, user }` |
| `POST` | `/api/auth/2fa-setup`（别名 `/api/auth/2fa/setup`） | 是 | 生成 TOTP 绑定密钥（未启用前可重复生成），返回 `{ secret, otpauthUrl, issuer, account, digits, period }`，前端用 `qrcode` 生成二维码供 Google Authenticator 扫描。前端统一调用单段别名 `2fa-setup / 2fa-enable / 2fa-disable`（Vercel 每一级 catch-all 只承接一段路径，深层路径由 `api/auth/2fa/[...path].js` 兼容） |
| `POST` | `/api/auth/2fa-enable`（别名 `/api/auth/2fa/enable`） | 是 | 输入 6 位验证码确认启用，body `{ code }`，返回 `{ user }` |
| `POST` | `/api/auth/2fa-disable`（别名 `/api/auth/2fa/disable`） | 是 | 输入当前 6 位验证码关闭双因素，body `{ code }`，返回 `{ user }` |
| `GET` | `/api/dashboard/posts` | 是 | 获取全部文章（含隐藏文章、Markdown 正文 `content` 及站点格式的原始 Markdown 文件 `markdown`） |
| `POST` | `/api/dashboard/posts` | 是 | 新建文章，body 含 `id/title/excerpt/date/category/tags/cover/coverAlt/readingTime/enabled/content` |
| `PUT` | `/api/dashboard/posts?id=:id` | 是 | 更新文章（body 同上；`/api/dashboard/posts/:id` 经 Vercel 重写等价） |
| `DELETE` | `/api/dashboard/posts?id=:id` | 是 | 删除文章（`/api/dashboard/posts/:id` 经 Vercel 重写等价） |

### 存储键

| 键 | 内容 |
| --- | --- |
| `tiandohome:posts` | `[{ id, markdown }]` |
| `tiandohome:signature_store` | 签名墙主存储：`{ tokens, signatures, campaigns, lottery }`（令牌、签名、活动奖励与兑换码池、抽奖记录） |
| `tiandohome:rss_store` | 朋友圈 RSS 订阅主存储：`{ sources, items }`（订阅源与聚合后的文章，每个源最多 20 篇、总计最多 400 篇） |
| `tiandohome:friend_links` | 友链云配置：`{ links, applications }`（云端友链与访客申请，状态 `pending / approved / rejected`） |
| `tiandohome:users` | 管理员用户列表（前端预哈希值的 scrypt 盐与哈希；启用双因素后含 `totpSecret` / `totpEnabled` / `totpEnabledAt`） |
| `email_template` | 自定义邮件模板：`{ locales: { zh, tc, en } }`，每语言 `{ layoutHtml, emails: { lotteryWin, lotteryLose, friendApproved, friendRejected } }`（按语言分组的统一版式 + 各邮件专属主题 / 大标题 / 正文；未设置时使用内置默认模板，旧版单语言或 `winSubject` 等字段会自动迁移为简体中文） |

---

## 8. 博客 RSS 订阅流

- 页面 `<head>` 已加入 `<link rel="alternate" type="application/rss+xml" href="/feed.xml">`；
- 博客页主岛卡片底部提供「订阅 RSS」入口；
- 订阅地址：同源部署为 `/feed.xml`，分离部署为 `<VITE_API_BASE>/api/feed`；
- 内容来源为后台保存的文章（隐藏文章不会进入订阅流），包含标题、链接、日期、分类、摘要与全文 HTML。

---

## 9. 安全提示

- 默认管理员密码仅用于本地体验，**上线前务必修改**：通过 `DASHBOARD_PASSWORD` 环境变量或 `/dashboard` 的「账号安全」页面修改。
- 登录与修改密码均不明文传输密码：前端先做 SHA-256 预哈希（`src/utils/password.js`），请求体只携带哈希值；服务端仅接受该哈希格式（否则返回 400），再经 scrypt 加盐后写入 `tiandohome:users`。生产环境仍应全程使用 HTTPS。
- 生产环境请设置足够随机的 `AUTH_SECRET`；修改后已签发的旧令牌会立即失效，需要重新登录。
- 所有写入操作都要求有效登录令牌；公开读取接口仅暴露站点配置与已启用文章。
- 「账号安全」中绑定 Google Authenticator 双因素验证后才可操作数据库：未绑定时 `GET/POST /api/dashboard/database` 一律返回 403 `totp_not_enabled`；绑定后每次读取与清空都必须携带有效的 6 位 TOTP 验证码（`X-2FA-Code` 请求头），其他后台接口与登录流程不受影响；密钥仅保存在 `tiandohome:users` 中，不会出现在备份与数据库浏览结果里。
- 访客签名草稿只保存在浏览器本地 `localStorage`，不会上传到云端数据库。
- 如需限制后台访问来源，可在 Vercel / 反向代理层添加 IP 白名单，或通过环境变量自定义 `CORS_ORIGIN`。
