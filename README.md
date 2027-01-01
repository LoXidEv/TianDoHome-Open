![项目封面](https://static.loxi.work/retouch_2027010122492090.13mnnzw6es.webp)

# TianDoHome

一个用 Vue 3 写的个人站模板，配置驱动：站点内容、主题颜色、导航、项目、友链、博客、签名墙、音乐墙、朋友圈和后台管理都能直接在仓库里改，不用动组件代码。前端和 Serverless API 放在同一个仓库里，推到 Vercel 就能跑起来，也可以分离部署或自己托管。

当前仓库是去掉个人内容后的开源版本：站点 Logo（`TianDoSLogo.svg` / `TDSLogo.png`）保留为项目 Logo，其余图片是占位图，文案是示例文案，直接改成你自己的就行。

## 目录

- [功能](#功能)
- [技术栈](#技术栈)
- [本地运行](#本地运行)
- [部署](#部署)
- [配置文档](#配置文档)
- [主题配置](#主题配置)
- [多语言](#多语言)
- [博客](#博客)
- [后台管理](#后台管理)
- [环境变量](#环境变量)
- [接口与存储](#接口与存储)
- [目录结构](#目录结构)
- [关于 AI 参与](#关于-ai-参与)
- [协议与资源说明](#协议与资源说明)

## 功能

- **配置驱动**：站点信息、页面顺序、导航、项目、资源、友链、联系方式、音乐、计数器都在 `src/config/website.jsonc` 里，支持注释；主题颜色和动效在 `src/config/theme.jsonc`。
- **主页 + 独立页面**：主页是单页卡片排版，按 `layout` 从上到下排内容块；另有 `/blog` 博客墙、`/blog/:id` 文章页、`/music` 音乐墙、`/signatures` 签名墙、`/friends` 朋友圈、`/dashboard` 后台。
- **多语言**：内置简体中文、繁體中文、English。加一门语言只需要在 `src/i18n/locales/` 放一个 JSON，并在配置里加一行。
- **动效**：页面进入与切换是模糊折叠展开，滚动时内容用 `v-reveal` 做双向模糊显现；支持关闭滚动动效、单独的「欣赏视差」模式。
- **音乐**：导航栏播放器和 `/music` 音乐墙共用同一个音频状态，支持歌单、歌词、频谱、失败重试，切页不中断。依赖一个 NeteaseCloudMusicApi 服务，地址在配置里填。
- **朋友圈**：后台添加 RSS / Atom 订阅源，公开接口抓取聚合，`/friends` 用和博客一样的拼贴墙面展示。
- **博客**：文章可以是仓库里的 Markdown，也可以在后台新建；支持原创 / 转载 / 网络收集的来源标注、CC 许可卡片、搜索、RSS 订阅流（`/feed.xml`）、Twikoo 评论（可关）。
- **签名墙**：访客在导航栏画板上手写签名和留言，用站长发的令牌提交；支持活动奖励、兑换码池、签名抽奖（立即开奖 / 达到人数自动开奖 / 到时间自动开奖）、活动海报导出。
- **友链**：本地 `website.jsonc` 的友链 + 后台云端友链合并展示；访客可以在首页提交申请，后台审核，通过或拒绝都可以发邮件通知。
- **后台**：`/dashboard` 管理文章、活动奖励、邮件模板、朋友圈订阅、友链、签名令牌、签名、数据库，支持 Google Authenticator 双因素验证和整站数据备份。
- **邮件**：用 Resend 发送通知，模板按语言分组，一套 HTML 版式 + 每类邮件自己的主题、大标题和正文，后台可在线改和预览。
- **两种存储**：本地默认写 `.data/*.json`；线上绑定 Upstash Redis（Vercel KV）即可持久化，不配置也能读种子数据。

## 技术栈

- Vue 3 + Vite 5 + Vue Router 4 + Vue I18n 11
- ESLint + Prettier
- Node.js 18 及以上，包管理用 pnpm（npm / yarn 也行）
- 后端是 `server/` 里的纯 Node 代码，通过 Vercel Serverless Functions（`api/` 目录）对外提供，本地开发由 Vite 中间件挂载同一套逻辑
- 存储：Upstash Redis REST 或本地 JSON 文件
- 邮件：Resend HTTP API

## 本地运行

```bash
pnpm install
pnpm dev        # 开发服务器，默认 http://localhost:5173，接口由 Vite 中间件就地提供
pnpm build      # 生产构建，产物在 dist/
pnpm preview    # 预览构建产物（同样带本地接口）
pnpm lint       # ESLint 检查并自动修复
pnpm format     # Prettier 格式化 src/
pnpm seed:sync  # 重新生成 server/seed（改了 config / locales / 文章后执行）
```

如果想把 API 单独跑起来（比如做前后端分离）：

```bash
pnpm api        # 等价于 node server/index.js，默认端口 4000，可用 PORT 修改
```

本地想用后台和邮件，复制 `.env.example` 为 `.env.local` 按需填写即可，`server/env.js` 会在启动时读取 `.env.local` 和 `.env`。

## 部署

### Vercel（推荐）

1. 把仓库导入 Vercel，框架会自动识别为 Vite，`api/` 目录会被构建成 Serverless Functions。
2. 在项目的 Storage 里绑定 Upstash Redis（或 Vercel KV），这样后台保存的文章、友链、签名、邮件模板才会持久化。不绑定也能打开站点，只是写操作会提示未配置存储。
3. 在 Environment Variables 里设置 `AUTH_SECRET`、`DASHBOARD_USERNAME`、`DASHBOARD_PASSWORD`，需要发邮件再配 `RESEND_API_KEY` 等（见[环境变量](#环境变量)）。
4. 部署完访问 `/dashboard` 登录后台。

`vercel.json` 里已经配好了 `/feed.xml`、`/api/posts/:id`、`/api/dashboard/posts/:id` 的重写规则和 SPA 回退。

关于 API 路由有一个容易踩的点：Vercel 对非 Next 项目，每一级 `[...path].js` 只匹配该目录下的一段路径，所以多段路径需要单独目录的 catch-all 文件（例如 `/api/friend-links/apply` 对应 `api/friend-links/[...path].js`，`/api/dashboard/friend-links/review` 对应 `api/dashboard/friend-links/[...path].js`）。新增多段接口时记得补对应入口文件，否则线上会直接 404，本地开发看不出来。目前一共 7 个入口，离 Hobby 计划 12 个函数上限还有余量。

### 自托管

```bash
pnpm build
pnpm api   # 单独启动 API 服务；静态产物 dist/ 交给 Nginx 等托管，并配置 SPA 回退到 index.html
```

前端构建时用 `VITE_API_BASE=https://api.your-domain.com` 指向独立 API 地址；不填就走同源 `/api/*`。API 服务的跨域来源用 `CORS_ORIGIN` 控制，默认 `*`。

## 配置文档

全站内容在 **[`src/config/website.jsonc`](./src/config/website.jsonc)**，JSONC 格式，可以写 `//` 和 `/* */` 注释。开发模式下改完保存会热更新，构建时自动去掉注释。

下面按配置块说明，字段细节也可以直接看配置文件里的注释。

### site

```jsonc
"site": {
  "htmlLang": "zh-CN",        // <html lang>
  "favicon": "/favicon.ico",  // 站点图标
  "titleKey": "website.title",// 浏览器标题用的 i18n key
  "defaultLocale": "zh",      // 默认语言
  "fallbackLocale": "zh",     // 缺失翻译时的回退语言
  "locales": [
    { "code": "zh", "name": "简体中文" },
    { "code": "tc", "name": "繁體中文" },
    { "code": "en", "name": "English" }
  ]
}
```

站名、标语、版权这类需要随语言变化的文字放在 `src/i18n/locales/*.json` 的 `website` 字段里。

### assets

图片和图标路径，以 `/` 开头表示 `public/` 下的文件，也可以写完整的 `https://` 地址。

| 字段 | 用途 |
| --- | --- |
| `logo` | 站点 Logo（导航栏菜单、页脚、播放器兜底封面、后台） |
| `titleLogo` | 标题卡片右下角装饰图，留空不显示 |
| `avatar` | 主页横幅头像 |
| `runner` | 彩蛋小游戏的角色图，建议透明底 PNG |
| `homeBackground` | 主页横幅资料区背景 |
| `footerCharacters` | 页脚飘落的小图数组，留空则页脚不飘落 |
| `homeBackgroundArtist` / `homeBackgroundArtistAvatar` / `homeBackgroundArtistNoteKey` / `homeBackgroundArtistNote` / `homeBackgroundArtistDetail` | 首页右下角画师署名与约稿信息，全部留空则不显示 |
| `pageBackground` | 全站页面背景图 |
| `signatureBackground` | 签名墙全屏背景图 |
| `menuIcon` / `langIcon` | 菜单与语言切换图标 |
| `notFoundLeft` / `notFoundRight` | 404 页面两侧插图，留空不显示 |

项目自带 Logo 在 `public/img/logo/TianDoSLogo.svg`（矢量）与 `TDSLogo.png`（位图，邮件 / 海报用），`assets.logo`、`titleLogo`、`avatar` 默认指向它们；`/img/placeholder/` 下的其它图片只是占位图，换成自己的图片后改对应路径即可。

### banner

```jsonc
"banner": {
  "enabled": true,
  "image": "/img/placeholder/banner.svg",
  "alt": "Banner",
  "overlays": [
    { "text": "一句话", "top": "10px", "left": "10px", "hideOnMobile": false }
  ]
}
```

`overlays` 是早期版本叠加在横幅上的文字，当前首页卡片不渲染，保留字段兼容。

### parallax

全站视差背景，固定铺满窗口。默认关闭，准备好多层透明图片后打开：

```jsonc
"parallax": {
  "enabled": true,
  "opacity": 0.45,      // 背景整体不透明度
  "blur": 6,            // 模糊半径（px）
  "mouseStrength": 24,  // 鼠标移动时最大位移（px）
  "layers": [
    { "id": "sky", "src": "/img/parallax/sky.webp", "depth": 0.1, "z": 1 },
    { "id": "tree", "src": "/img/parallax/tree.webp", "depth": 0.3, "z": 2 }
  ]
}
```

每层支持 `id / src / depth / z / scale / position / opacity / enabled`。`layers` 为空或 `enabled: false` 时不渲染背景。

### gallery

层叠卡片画廊，用来放插画、摄影之类的图片。默认关闭，打开后还要在 `layout` 的 blocks 里加 `{ "type": "gallery" }` 才会显示。支持给画廊配 `artist`（头像 / 名称 / 介绍）和 `notice` 版权说明，留空则用 i18n 的 `gallery.notice`。`layout` 里可以用 `source` 指向其它顶层配置键，做多个画廊。

### navGroups 与 layout

`navGroups` 是底部导航的分类（首页 / 关于 / 作品 / 交流 / 支持），底部只显示首尾分类和当前相邻分类，随滚动高亮。

`layout` 决定主页从上到下的结构：数组顺序就是区块顺序，`blocks` 决定区块里内容块的顺序，可以随手调、跨区块移动，也可以新增或拆分区。

```jsonc
"layout": [
  { "type": "home", "id": "home" },
  {
    "type": "section",
    "id": "works",
    "titleKey": "title.works",
    "subtitleKey": "title.worksSub",
    "blocks": [
      { "type": "projects", "id": "projects", "titleKey": "title.projects" },
      { "type": "resources", "id": "resources", "titleKey": "title.resources" },
      { "type": "posts", "id": "posts", "titleKey": "title.posts", "limit": 5 }
    ]
  }
]
```

可用内容块：`about`、`gallery`、`organization`、`projects`、`resources`、`posts`、`contact`、`friend`、`donate`、`custom`。任何区块或内容块写 `enabled: false` 就不显示。

### navbar

```jsonc
"navbar": [
  { "id": "about", "nameKey": "navbar.about", "path": "/about", "type": "internal", "menuOnly": false },
  { "id": "blog", "nameKey": "navbar.blog", "path": "/blog", "type": "page", "menuOnly": false },
  { "id": "github", "name": "GitHub", "path": "https://github.com/yourname", "type": "external", "menuOnly": true }
]
```

- `type`：`internal` 站内区块（`/about` 定位到主页 `#about`）、`page` 独立页面（`/blog`、`/music`、`/signatures`、`/friends`，会出现在底部「切换页面」滑轨里）、`external` 站外链接。
- `menuOnly: true` 只出现在展开菜单里。
- `nameKey` 用语言包里的文案；站外链接可以直接写 `name`。

### projects

`/projects` 投影到主页的「项目」区块，`projects.sections` 是区块数组，每块要么用内置卡片 `card: "organization"`（组织大卡片）或 `card: "showlist"`（通用列表），要么用自定义组件：

```jsonc
{
  "id": "activeProjects",
  "card": "showlist",
  "titleKey": "title.activeProjects",
  "subtitleKey": "title.activeProjectsSub",
  "items": [
    {
      "titleKey": "projects.exampleOneTitle",
      "contentKey": "projects.exampleOneContent",
      "logo": "/img/placeholder/logo.svg",
      "link": "https://example.com/project-one"
    }
  ]
}
```

条目文案可以用 `titleKey` / `contentKey` 走多语言，也可以直接写 `title` / `content`。

### resources

资源卡片，带「访问 / 下载 / 查看信息」三个按钮：

```jsonc
{
  "id": "my-resource",
  "title": "我的资源",
  "summary": "一句话简介",
  "description": ["第一段", "第二段"],
  "cover": "/img/resources/cover.webp",
  "images": ["/img/resources/1.webp"],
  "logo": "/img/resources/logo.png",
  "version": "v1.0.0",
  "updated": "2026-01-01",
  "size": "12.5 MB",
  "license": "MIT",
  "platform": "Windows / macOS",
  "tags": ["Web", "Vue"],
  "link": "https://example.com",
  "download": "/downloads/my-resource.zip"   // 本地文件放 public/downloads/
}
```

`link` 和 `download` 留空就不显示对应按钮，`enabled: false` 保留配置但不显示。

### about

`about.cards` 里用 `component: "AboutProfile"` 聚合个人简介，文本字段支持字符串或 `{ zh, tc, en }` 三语对象：

- `desktopImage` / `mobileImage`：桌面端和 ≤640px 时用的封面
- `ocArtist` / `ocArtistAvatar` / `ocArtistDetail`：封面画师署名（可省略）
- `skillsImage`：技能图标条
- `heading` / `roles` / `intro`：标题、身份、简介段落
- `ocTitle` / `ocSubtitle` / `ocFields` / `placeholder`：资料卡面板，每项 `{ label, value, wide? }`，`value` 留空显示 `placeholder`

同一张卡数组里还能放 `component: "CodeTimeCard"`（需要 `CODETIME_UID`），默认关闭。

### contact / friend / donate / organization

- `contact.links`：`{ id?, title, link, logo, desc? }`
- `friend.links`：`{ title, content, logo, link }`；`friend.shuffle` 控制随机排序；`friend.self` 是「本站友链信息」卡片的内容，留空会自动取站点名、标语、Logo 和当前域名
- `donate.image`：收款码图片；`donate.stats` 是统计卡片数组，`{ value, labelKey }` 或 `{ value, label }`
- `organization.avatars`：组织卡片上的装饰头像，留空只显示内容

### blog / music / features

`blog.comments` 接 Twikoo，填 `envId` 后把 `enabled` 改为 `true`。

`music` 填一个 NeteaseCloudMusicApi 地址和歌单 ID：

```jsonc
"music": {
  "apiBase": "https://your-music-api.example.com",
  "playlistId": "你的歌单 ID",
  "level": "standard",
  "limit": 1000,
  "maxAttempts": 3,
  "retryDelay": 1200
}
```

`features.moeCounter` 是萌萌计数器，把 `src` 换成你自己的计数地址后再启用。

### 自定义组件

`src/components/custom/` 里的 `.vue` 文件会自动注册，文件名就是组件名（比如 `NoticeCard.vue` → `component: "NoticeCard"`），在 `projects.sections`、`about.cards` 或 `layout` 的 custom 块里用 `component` + `props` 引用，不需要改其它代码。组件内部可以正常用 `useI18n`、props 和 scoped 样式。配置里有一个默认关闭的 `customDemo`，把 `enabled` 改成 `true` 就能看到效果。

## 主题配置

颜色、圆角、动效参数都在 `src/config/theme.jsonc`，由 `src/config/index.js` 的 `applyTheme()` 写成 `:root` 的 CSS 变量，组件里用 `var(--xxx)` 引用：

| 字段 | 说明 |
| --- | --- |
| `textColor` / `themeColor` / `themeColor2` / `themeColor3` | 文字色、主题色、浅色卡片底、分隔线 |
| `logoBackground` | Logo 头像块底色（页脚、菜单、博客作者卡） |
| `borderColor` / `backgroundColor` / `backgroundColorNavbar` / `backgroundColorOc` | 边框、页面底色、导航栏和卡片半透明底色 |
| `navbarHover` / `navbarHover2` | 导航项与图标按钮悬停背景 |
| `borderRadius` | 全站圆角 |
| `easeOut` / `easeInOut` / `durationFast` / `durationBase` / `durationSlow` | 缓动曲线与动画时长 |
| `motionDuration` / `motionBlur` / `motionDistance` / `foldAngle` / `motionStagger` | 滚动显现和页面折叠的参数 |

## 多语言

1. 在 `src/i18n/locales/` 新建 `<code>.json`（可以复制 `zh.json` 照着翻译）；
2. 在 `website.jsonc` 的 `site.locales` 里加 `{ "code": "<code>", "name": "语言名" }`。

语言包由 `import.meta.glob` 自动加载。后台自己的界面文案在 `src/i18n/builtin.js`，不依赖语言包。邮件模板也分语言，在后台「邮件模板」里切语言编辑。

## 博客

文章有两个来源：

- 仓库里的 Markdown：`src/content/blog/*.md`，仓库自带一篇 `hello-world.md` 示例，frontmatter 字段在文件里写着；
- 后台「文章管理」新建 / 上传的 Markdown，存在存储里，优先于本地文件。

文章 frontmatter 支持 `title / excerpt / date / category / tags / cover / coverAlt / readingTime / origin / source / sourceUrl / enabled`。`origin` 是来源类型（`original` 原创、`repost` 转载、`collected` 网络收集），文章底部会显示对应的来源说明、来源链接和 CC BY-NC-SA 4.0 许可卡片。

首页「最近文章」内容块由 `layout` 里 `type: "posts"` 控制，`limit` 控制条数。改完本地 Markdown 后执行一次 `pnpm seed:sync`，让没有存储时的种子数据同步更新。

## 后台管理

访问 `/dashboard`，用 `DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD` 登录（默认 `dashboard / tiandohome2026`，上线前一定改掉）。

- **总览**：文章、签名、令牌、活动、抽奖等统计，存储与邮件配置状态，最近的签名 / 抽奖记录。
- **文章管理**：新建、编辑、上传 Markdown、删除。
- **活动奖励**：配签名后能领到的奖励——指向链接、兑换码池、说明，或者开启签名抽奖。抽奖支持配置奖品概率、中奖人数上限、开奖方式（立即开奖 / 达到参与人数自动开奖 / 到时间自动开奖）和持续时间（按小时，或跟随绑定令牌的到期时间）。活动卡片可以一键生成 PNG 海报。
- **邮件模板**：简体 / 繁體 / English 各一套统一 HTML 版式和四类邮件（抽奖中奖、抽奖未中奖、友链通过、友链拒绝）的主题、大标题、正文，支持占位符、在线预览、恢复默认。
- **朋友圈订阅**：添加 RSS / Atom 源，启用或停用、刷新、删除。
- **友链管理**：审核访客申请（通过 / 拒绝并可写原因，填了邮箱会发通知），维护云端友链；下方只读显示 `website.jsonc` 里的本地友链。
- **签名令牌**：生成、复制、停用、启用、删除访客令牌，设置有效期、次数上限和绑定活动。
- **签名管理**：查看和删除访客签名（访客不能自己删）。
- **数据库管理**：查看各集合内容和记录数，支持清空；需要先绑定双因素验证器并在请求头带 6 位验证码。
- **账号安全**：改密码、Google Authenticator 双因素绑定 / 启用 / 关闭。
- 顶栏的「下载备份」会导出文章、签名、令牌、活动、抽奖记录的 JSON。

## 环境变量

完整示例见 `.env.example`，这里挑常用的：

| 变量 | 用途 |
| --- | --- |
| `AUTH_SECRET` | 后台登录令牌签名密钥，生产环境必须改成随机长字符串 |
| `DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD` | 管理员账号密码 |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN`（或 `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`） | Upstash Redis 存储，不配则用本地 `.data/*.json` |
| `DATA_DIR` | 本地 JSON 存储目录，默认 `./.data` |
| `PUBLIC_SITE_URL` | 站点对外地址，用于 RSS 绝对链接、邮件 Logo 拼接等 |
| `CORS_ORIGIN` | 分离部署时允许的前端来源，默认 `*` |
| `RESEND_API_KEY` | Resend 邮件 Key，不配则邮件相关功能不发送但其它功能照常 |
| `RESEND_FROM` | 发件人，域名需在 Resend 验证；默认 `TianDoHome <onboarding@resend.dev>` |
| `RESEND_REPLY_TO` | 回复地址 |
| `SITE_NAME` / `SITE_LOGO` | 邮件里的站点名和 Logo（Logo 建议公网绝对地址） |
| `CODETIME_UID` | codetime.dev 用户 ID，启用编程时长卡片时需要 |
| `VITE_API_BASE` | 前端构建时的 API 地址，留空表示同源 `/api/*` |
| `SIGNATURE_DEMO=0` | 关闭开发环境的签名示例数据 |

## 接口与存储

后端统一在 `server/handler.js` 分发，Vercel 的 `api/` 目录只放入口文件；本地 Vite 中间件、`node server/index.js` 和线上走的是同一套逻辑。

- 接口清单（方法、路径、鉴权、参数、返回）见 [docs/BACKEND.md](./docs/BACKEND.md)。
- 存储键都在 `tiandohome:` 前缀下（本地是 `.data/` 里的同名 JSON）：`posts`、`signature_store`、`rss_store`、`friend_links`、`users`、`email_template`。
- 后台接口用 `Authorization: Bearer <token>` 鉴权，数据库管理接口额外需要 `X-2FA-Code`。

设计规范、动效参数、组件约定见 [docs/DESIGN.md](./docs/DESIGN.md)。

## 目录结构

```
TianDoHome/
├─ api/                     # Vercel Serverless 入口（每个目录一个 [...path].js，转发给 server/handler.js）
├─ public/                  # 静态资源
│  ├─ font/                 # 字体
│  ├─ img/placeholder/      # 占位图，换成自己的图片
│  ├─ img/icon/ img/logo/   # 菜单图标、平台图标
│  └─ favicon.ico
├─ server/                  # 后端逻辑（路由、存储、邮件、签名、友链、RSS、文章）
│  ├─ seed/                 # 由 scripts/sync-seed.mjs 从本地配置和文章生成的种子数据
│  └─ index.js              # 独立 API 服务入口
├─ scripts/sync-seed.mjs
├─ src/
│  ├─ config/website.jsonc  # 站点内容配置
│  ├─ config/theme.jsonc    # 主题配置
│  ├─ content/blog/         # 本地 Markdown 文章
│  ├─ i18n/                 # 语言包与后台内置文案
│  ├─ views/                # Home / Blog / BlogPost / MusicWall / Signatures / Friends / Dashboard / NotFound
│  ├─ components/           # 通用组件、custom 自定义组件、UI 组件
│  ├─ composables/          # 音乐播放器状态、签名状态
│  ├─ utils/                # 接口封装、提示、博客数据、海报绘制
│  ├─ router/ main.js App.vue
├─ docs/                    # DESIGN.md（设计与动效）、BACKEND.md（接口与部署）
├─ vercel.json vite.config.js package.json index.html
```

## 关于 AI 参与

这个项目大约 **60% 由人写，40% 由 AI 辅助**。

人工负责的部分：整体设计和视觉规范、页面结构和交互、大部分前端组件与动效、颜色和排版取舍、配置结构、本地调试和上线，以及逐段检查和修改 AI 写出来的东西。

AI 参与的部分：一些重复性的页面和表单、后台里的增删改查、部分接口和邮件模板、文档初稿和样式整理。AI 写出来的代码都经过人工阅读、测试和改写，不是直接丢进去的。

写文档的说明：README 和 `docs/` 是在人工给出的结构提纲上整理成文的，示例内容也是人工确认过的。

## 协议与资源说明

- 代码以 [MIT License](./LICENSE) 开源。
- 站点 Logo 是项目自带的 `TianDoSLogo.svg` / `TDSLogo.png`，可以随项目一起使用；`public/img/placeholder/` 里是简单的 SVG 占位图，也可以随便替换。换成自己的图片时请确认版权，不要把别人的作品直接放进来。
- 字体来自 `public/font/`，各自遵循原作者的许可（GenSenRounded、Poppins、Monaspace、HooskaiChamferedSquare），使用前可以看一下原字体仓库的协议。
- 音乐播放器只是客户端，不包含音源；需要自己准备 NeteaseCloudMusicApi 服务和可用的歌单。
- 外部服务（Vercel、Upstash、Resend、codetime.dev、Twikoo 等）都有各自的免费额度和使用条款，按需查看。
