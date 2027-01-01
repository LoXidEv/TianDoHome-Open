# TianDoHome 设计文档

> 本文件记录全站重写后的设计约定，供后续维护与扩展长期参考。
> 页面已从「卡片式」改为「内嵌式极简排版」，动画统一为折叠展开 + 双向模糊。
> 配色、字体、主题均沿用原有配置，不做改动。

## 1. 设计目标

- **单页聚合**：全站内容集中在一个页面（`/`），按区块纵向排列，通过底部导航定位到对应区块。
- **卡片式**：内容使用浅色底 + 圆角卡片（标题卡、列表卡、组织卡、横版资源卡、关于资料卡），**无边框与阴影**；除首页卡片外统一使用 `--theme-color-2`，首页卡片为不透明白。
- **全站视差背景**：`SiteBackground.vue` 固定铺满窗口、位于所有内容之后（图层在 `parallax.layers` 配置）；未配置图层时页面保持纯白。
- **动效统一**：进入网站、切换页面、滚动显现与离开都使用同一套「模糊 + 折叠」语言；消失动画放慢至 1.2s。
- **配置驱动**：颜色、字体、动效参数、内容仍由 `src/config/theme.jsonc` 与 `src/config/website.jsonc` 控制。
- **保留核心**：`Navbar`（含菜单、语言切换、音乐播放器）保持原有结构，仅把站内跳转改为区块定位。

## 2. 视觉规范

### 2.1 不变项

| 项目 | 说明 |
| --- | --- |
| 颜色 | 全部来自 `theme.jsonc`，通过 `applyTheme()` 写入 `:root` CSS 变量 |
| 字体 | `GenSenRounded-B/R`、`Poppins Bold/Regular/SemiBold` 等，`main.css` 的 `@font-face` 未改动 |
| 背景 | 固定全站视差背景（`SiteBackground.vue`，`parallax.layers`）；未配置图层时为纯白 |

### 2.2 排版规则

- 内容列宽：`max-width: 880px`，居中，桌面左右留白 ≥ 24px。
- 页面标题（`Title.vue`）：恢复卡片式标题（浅色底、圆角、右侧 Logo 装饰），无外边框。
- 列表（`ShowList.vue`）：浅色卡片，圆角，悬停时底色加深、标题变色、箭头右移。
- 资源（`ResourceCard.vue`）：左侧 240px 封面、右侧信息的横版卡片，移动端封面置顶；操作以文字链接呈现。
- 卡片统一使用 `var(--theme-color-2)` 作为底色，悬停为 `var(--theme-color-3)`，仅保留圆角，不使用 `border` 与 `box-shadow`。
- 首页（`#home`）首屏为全屏信息展示（见 §4.1）：首屏背景使用与博客浏览页一致的 `var(--theme-color-3)` 纯色底，顶部即保留 0.3 透明度让全站视差背景透出，随下滑继续渐隐到 0；内容为原卡片除横幅图外的全部内容（头像、站名、标语、版权、装饰图），不使用卡片；排版严格沿用原个人资料卡的左对齐布局与字号（头像 100px、站名 Poppins Bold、标语 15px、版权 12px）；右下角人物形象按 `min(100vw, 100svh)` 自适应放大并贴住视口右下角，带轻微上下浮空动效。
- 按钮统一使用 `main.css` 的 `.loxi_button`（2px 描边）与 `.loxi_button--primary`（实心）：0.16s 位移、0.3s 渐变色，悬停时背景覆盖主题色渐变并上浮 1px，按下缩放 0.97，`focus-visible` 显示主题色描边环；不使用阴影。`main.js` 会检测鼠标与按钮的距离（64px 感应半径），写入 `--button-near`（0~1），让按钮在鼠标靠近但未悬停时就开始缓慢变色。
- 列表项图标（含友链）使用 6px 圆角。
- 页面内的区块间距由 `card_group` 的 8px 间隙与区块 `padding` 控制，不再使用 1px 分隔线。

## 3. 动效系统

### 3.1 参数来源

所有动画参数集中在 `src/config/theme.jsonc`，经 `src/config/index.js` 的 `THEME_VAR_MAP` 映射为 CSS 变量：

| 配置键 | CSS 变量 | 默认值 | 作用 |
| --- | --- | --- | --- |
| `motionDuration` | `--motion-duration` | `0.7s` | 单次显现 / 消失时长 |
| `motionBlur` | `--motion-blur` | `10px` | 初始 / 离开时的模糊强度 |
| `motionDistance` | `--motion-distance` | `20px` | 初始位移距离 |
| `foldAngle` | `--fold-angle` | `18deg` | 折叠展开角度 |
| `motionStagger` | `--motion-stagger` | `45ms` | 同一批进入可视区的元素的依次出现间隔 |

`main.css` 的 `:root` 提供同名默认值，即使配置缺失也能正常工作。

### 3.2 页面进入：折叠屏展开

`App.vue` 使用 `<Transition name="page" mode="out-in">`，对应 `main.css`：

- `page-fold-in`：`opacity 0 → 1`、`blur(var(--motion-blur)) → 0`、
  `perspective(1600px) rotateX(-foldAngle) translateY(24px) scale(0.975) → none`。
- `page-fold-out`：快速反向模糊 + 轻微上移。
- `transform-origin: top center`，模拟从顶部展开的折叠屏效果。

### 3.3 滚动显现 / 离开：`v-reveal`

指令实现位于 `src/main.js`：

- 使用 `scroll / resize / load` 事件 + `requestAnimationFrame`，通过 `offsetTop / offsetHeight` 的布局坐标判断，**不使用 IntersectionObserver**，避免元素自身 `transform` 影响相交判断造成反复弹跳。
- 可视区上下各留 10% 缓冲区：模糊显现 / 消失过程发生在窗口内可见区域。
- 元素进入可视区：按文档位置从上到下统一排序，依次设置 `transition-delay`（`index × motionStagger`，最多 8 个）后添加 `.is-visible` → 去模糊、折叠展开。若单帧滚动距离超过 40px（快速滚轮），本批元素取消错峰延迟，避免动画滞后于滚动。
- 元素离开可视区：清除延迟并移除 `.is-visible`，根据离开方向设置 `--reveal-shift`：
  - 向上滚出（元素在视口上方）→ 负向位移；
  - 向下滚出（元素在视口下方）→ 正向位移。
- 同一套过渡同时覆盖进入与离开，因此上下滚动完全对称。
- **顺序逻辑不区分组件**：不再在模板里写延迟，所有组件共用同一套「按文档位置依次出现」的规则；间隔由 `motionStagger` 统一控制。
- 用法：`v-reveal`（无参数）。页面标题、小标题卡片（`.group_title`）、列表项、组织卡、资源卡、艺术作品卡片均使用该指令，进入 / 离开视口时统一表现为「模糊 + 折叠」。
- 动画类在 `main.css` 中定义：`.reveal-item` / `.reveal-item.is-visible`。

### 3.4 无障碍与性能

- 系统开启「减弱动效」时，指令不注册任何类，`main.css` 同时强制极短动画时长。
- 滚动动效可手动关闭：导航栏上方有一个「动效设置」小胶囊（默认收起，悬停 / 键盘聚焦时向上展开完整询问），选择写入 `localStorage` 的 `tian:scroll-motion`（`on` / `off`）；关闭后在 `<html>` 上加 `.scroll-motion-off`，`v-reveal` 元素常显且停止计算，**只影响内容滚动动画**，页面切换与鼠标视差不受影响。移动端与桌面端一致，默认保留模糊动效。展开菜单工具栏提供「滚动动效 · 开/关」随时切换。
- 欣赏视差：展开菜单中的「欣赏视差 · 开/关」会在 `<html>` 上加 `.parallax-view`，淡出全部页面内容、仅保留背景与导航栏，并把背景不透明度恢复到 1；选择写入 `localStorage` 的 `tian:parallax-view`，通过导航跳转时自动退出。
- `will-change` 仅用于 `opacity / filter / transform / translate`，避免滥用。
- 未显现元素设置 `pointer-events: none`，防止点击不可见内容。
- 监听 `document.body` 的 `ResizeObserver`，图片或字体加载导致布局变化时重新计算位置。

### 3.5 鼠标视差

- `App.vue` 在 `window` 上全局监听 `pointermove`（仅鼠标），用 `requestAnimationFrame` 做缓动跟随。
- 归一化坐标写入根元素 CSS 变量：`--pointer-x` / `--pointer-y`，范围 `-1 ~ 1`；鼠标离开窗口或失焦时回中。
- 首页头像使用该变量产生 `+10px / +8px` 位移；全站视差背景（`SiteBackground.vue`）自带监听，按每层 `depth` 独立位移。
- 其余卡片、装饰图与内容保持静止。
- 系统开启「减弱动效」时不启用；触屏设备不参与。

### 3.6 单页导航与滚动定位

- 路由包含 `/`（单页）、`/music`（音乐墙面）、`/signatures`（签名墙）、`/blog`（文章墙）与 `/blog/:id`（文章详情）、`/dashboard`（后台管理系统）与兜底 404；旧的 `/about` 等路径会重定向到 `/#about`。
- 页面内容默认归为 5 个分类：`home / about / works / community / support`；`projects`、`resources`、`contact`、`friend`、`donate` 作为分类内的子锚点保留。
- 底部导航由 `website.jsonc` 的 `navGroups` 驱动，只显示「首尾分类 + 当前分类与相邻分类」。例如在「作品」时显示全部五项，在「支持」时显示 首页 / 交流 / 支持。
- 底部导航的链接分区：可滚动的区块分类（仅首页）在分割线左侧；会跳转路由的站内链接（`type: "page"`，包含 `menuOnly` 的 `/music` 与 `/blog`）统一合并成一个「切换页面」按钮（`.nav_route_switch`）：
  - 「切换页面」滑轨始终显示三个路由：首页、音乐、博客；可滚动的区块分类仅在首页显示，独立页面不显示分割线与左侧区块分类，只保留「切换页面」按钮；
  - 点击「切换页面」按钮在 navbar 上方（与其它弹窗一致距导航栏 16px）展开操作面板，内含轨道式文字滑块：各路由文字始终排在浅色轨道内，透明主题色描边滑块覆盖在选中档位上，拖动 / 点击滑轨或键盘左右键移动滑块并松手即切换路由，当前档位文字高亮为主题色；点击外部、打开菜单或完成跳转后面板收起。
- 展开菜单的「站内」只保留会改变路由的入口（首页 `/`、独立页面如 `/music`）；每个路由下的分类标题（来自 `layout` 的 section 标题）以折叠形式展示，点击直接前往 `/#section` 并收起菜单；打开菜单时自动展开当前路由的分类。站外链接单独一列。
- 展开菜单底部提供「滚动动效 / 欣赏视差」两个滑块开关：文字包在浅色小卡片内，右侧为矩形轨道 + 矩形滑块（开启时主题色填充、滑块右移）；仅滑块可点击，点击文字不触发切换。
- 展开菜单与音乐播放器面板都支持点击卡片以外区域自动收起（菜单按钮 / 播放器按钮与卡片内部不触发），卡片右上角保留关闭按钮。
- 进入网站时由 `App.vue` 主动调用 `loadPlaylist()` 预热歌单（详情 + 曲目），播放器与 `/music` 音乐页共享同一份状态，首次打开无需等待；点击导航栏音乐图标先展开二级选择：「只打开播放器」打开迷你播放器面板；「前往音乐页」跳转 `/music`。已在 `/music` 时跳过选择，直接打开播放器；点击外部、打开菜单或完成跳转后选择面板收起。
- 所有 navbar 弹窗（展开菜单、音乐选择 / 播放器面板、路由切换面板、动效设置提醒）统一在导航栏上方居中显示，底部与导航栏距离统一为 `--navbar-popup-gap`（16px），高度随内容自适应；动效提醒面板为完整圆角浮层。
- 已登录后台（`utils/api.js` 的响应式 `authToken` 非空）时，导航栏在「切换页面」旁额外展示「后台」入口（`.nav_route_switch.nav_dashboard_btn`，沿用同一按钮样式），点击进入 `/dashboard`；在后台页、退出登录或令牌失效时自动隐藏（`storage` 事件同步其它标签页的登录状态）。
- `router/index.js` 的 `scrollBehavior` 对 hash 返回 `{ el, top: 24, behavior: 'smooth' }`，区块自带 `scroll-margin-top: 24px`。
- 底部导航在滚动时通过 `requestAnimationFrame` 节流，以视口 40% 位置判断当前分类并高亮（仅首页；独立页面按路由命中导航项）；滚动到页面底部时直接高亮最后一个分类（末尾 support 区块顶端无法到达 40% 锚点），并在 `$route.hash` 变化时同步刷新高亮。
- 底部导航的高亮呈现为一个滑动块（`.navbar_indicator`）：滚动切换分类时在导航项之间平滑移动（`transform` + `width` 过渡 0.36s），导航项自身不再填色，只做文字反色；首帧就位后才启用过渡，语言切换、字体加载或换行导致宽度变化时用 `ResizeObserver` 重新贴合。

### 3.7 图片点击预览

- `App.vue` 在文档上监听 `click`，命中带 `data-preview` 的 `<img>` 时打开全屏预览层（`Teleport` 到 `body`，`z-index: 3000`，高于资源详情弹窗）。
- 预览层为半透明黑底 + 背景模糊，点击任意位置或按 `Esc` 关闭；打开时锁定页面滚动，关闭后还原打开前的滚动状态（兼容详情弹窗内再次预览）。
- 需要预览的图片只需添加 `data-preview` 属性，自动获得 `cursor: zoom-in`。当前覆盖：首屏头像、收款码，关于区 OC 图与技能图，资源详情图集。
- 资源卡封面已绑定「打开详情」，不参与预览；装饰图（首页 `hero_deco`）不加。

### 3.8 萌萌计数器气泡

- 计数器由独立组件 `MoeCounter.vue`（挂在 `App.vue` 顶层）渲染，不再绑定在导航栏上；图片只渲染一次（避免重复请求导致多计一次访问），容器默认 `v-show` 隐藏，图片照常加载。
- 页面 `load` 且计数器图片就绪后，在**网站顶部居中**的浮层中展示 `features.moeCounter.showDuration`（默认 5000ms）；随后模糊渐隐，每次访问只展示一次。
- 浮层固定 `top: 16px`、水平居中（`width: fit-content; margin: 0 auto`，最大宽度 `min(92vw, 420px)`，单边内边距 12px / 14px）；鼠标悬停时放大到 1.12 倍，因此保留指针事件；减弱动效时由全局样式处理。

### 3.9 彩蛋小游戏（PageRunner）

- 触发：仅在首页（`/`）挂载，桌面端（精确指针、非触屏、宽度 ≥ 768px）键盘输入 Konami 指令 `↑↑↓↓←→←→BA`；输入框 / 文本域聚焦时不触发；切换到其它路由时组件卸载并自动退出游戏。
- 提示：任意键盘输入都会在左下角弹出「彩蛋指令」卡片，展示完整按键序列与当前进度，3s 无输入自动模糊淡出；游戏开始后提示关闭。
- 玩法：页面内所有带文字的元素（标题、段落、列表、资料卡字段等）以及图片 / 链接 / 按钮都会转换为可站立平台（高度 > 240px 的容器不作平台）；角色为透明底人物图（`assets.runner`，无圆形底与描边），`A D` / `← →` 移动，`W` / `空格` / `↑` 跳跃（长按更高），`S` / `Ctrl` 下蹲并从当前元素掉落，`Esc` 退出。
- 动态碰撞箱：`ResizeObserver`（图片 / 字体 / 换行引起的尺寸变化）、`MutationObserver`（插入或移除节点）与窗口 `resize` 都会触发平台重建，碰撞箱始终与页面元素一致。
- 物理：水平加速 / 摩擦惯性、重力、跳跃输入缓冲（120ms）与土狼时间（90ms）；起跳时优先计算角色正上方（水平重叠）最近平台的距离，没有正上方平台时再取水平 ±60px 内可达的最近平台，用 `v = √(2gh)` 动态换算跳跃高度（仅保留 9 的最小初速度，不做上限截断），确保一定能跳上已有元素；起跳拉伸、落地压缩，形变用弹簧回弹（以脚底为原点）形成 Q 弹手感。
- 星星按页面纵向分布放置，直接坐在元素表面上（不悬空），收集全部星星即通关（显示 2.6s 后自动退出）；HUD 显示进度与按键提示。
- 镜头随角色逐帧滚动（游戏中临时关闭 `scroll-behavior: smooth`、暂停滚动显现并拦截滚轮与方向键的默认行为），全程键盘操作，不需要鼠标；移动端不加载该玩法（仅保留极轻量的按键监听）。

## 4. 文件结构与职责

```
src/
├─ App.vue                 # 全站视差背景挂载、页面容器、页面切换（折叠展开）
├─ main.js                 # 主题注入、v-reveal 指令
├─ assets/main.css         # 字体、全局排版、动效关键帧、减弱动效兜底
├─ config/
│  ├─ index.js             # 解析 website.jsonc / theme.jsonc，写入 CSS 变量
│  ├─ website.jsonc        # 站点内容（navGroups、导航、项目、资源、友链、联系方式等）
│  └─ theme.jsonc          # 颜色、圆角、缓动、滚动动效参数
├─ composables/
│  └─ useMusicPlayer.js    # 全站唯一播放状态：单 <audio>、歌单、进度、重试、歌词解析
├─ api/music.js            # 歌单 / 播放地址 / 歌词接口封装
├─ router/index.js         # 单页路由 + hash 滚动定位
├─ components/
│  ├─ UI/Navbar.vue        # 菜单 / 语言 / 音乐播放器入口 + 区块滚动与高亮
│  ├─ UI/MusicPlayer.vue   # 导航栏迷你播放器（歌单 / 进度 / 歌词状态均来自共享 store）
│  ├─ UI/Title.vue         # 卡片式区块标题
│  ├─ ShowList.vue         # 卡片式通用列表项
│  ├─ Organization.vue     # 组织大卡片
│  ├─ SiteBackground.vue   # 全站视差背景（固定铺满窗口）
│  ├─ GalleryFan.vue       # 艺术作品层叠卡片（艺术家卡片可点击展开折叠介绍）
│  ├─ ResourceCard.vue     # 横版资源卡片 + 详情面板
│  ├─ PageRunner.vue       # 彩蛋小游戏（页面元素即平台，键盘操作）
│  ├─ CommentBoard.vue     # 文章评论区（Twikoo，进入视口后懒加载）
│  ├─ MoeCounter.vue       # 萌萌计数器（顶部居中浮层，展示数秒后渐隐）
│  ├─ SiteFooter.vue       # 全站页脚（触底继续下滑升起，人物形象飘落 + 站点信息）
│  ├─ CustomSection.vue    # 自定义组件挂载点
│  └─ custom/
│     ├─ AboutProfile.vue  # 关于区块资料 + OC 设定（内容保留，样式重写）
│     └─ NoticeCard.vue    # 提示块（引用式左边线）
└─ views/
   ├─ Home.vue             # 单页：home / about / projects / resources / contact / friend / donate
   ├─ MusicWallPage.vue    # 音乐页（/music，Bravais 墙面风格）
   ├─ BlogPage.vue         # 博客文章墙（/blog，模块化拼贴 + 搜索）
   ├─ BlogPostPage.vue     # 博客文章详情（/blog/:id）
   ├─ FriendsPage.vue      # 朋友圈（/friends，聚合后台订阅的 RSS 文章）
   ├─ DashboardPage.vue        # 后台管理系统（/dashboard，全屏侧边栏布局：总览 / 文章 / 活动 / 邮件模板 / 朋友圈订阅 / 友链管理 / 令牌 / 签名 / 数据库管理 / 账号与双因素）
   └─ NotFound.vue         # 极简 404（背景插画淡化）
```

## 5. 单页区块说明

区块顺序与区块内的内容块顺序完全由 `website.jsonc` 的 `layout` 决定（见 6.6），下表仅描述默认配置：

| 分类 id | 内容 |
| --- | --- |
| `home` | 全屏首屏（`min-height: 100svh`，横向铺满视口）：头像 / 站名 / 标语 / 版权 + 右下角人物形象；内容列保持 1040px 居中、排版沿用原个人资料卡（左对齐，头像 100px、站名 Poppins Bold `clamp(40px, 5vw + 8px, 56px)`、标语 15px、版权 12px，移动端头像 80px）；首屏背景为与博客浏览页一致的 `theme-color-3` 半透明层（`position: fixed`，顶部最大不透明度 0.3，保留背景透视），随滚动在 1 屏内渐隐到 `0`；右下角人物形象高度 `min(100vw, 100svh)`、贴视口右下角，带轻微浮空动效；头像保留鼠标视差。全站视差背景由 `App.vue` 中的 `SiteBackground.vue` 固定铺满窗口渲染（图层在 `parallax.layers` 配置）。 |
| `about` | 标题卡 → `AboutProfile` 资料卡（头像、简介、技能、OC 设定栅格）+ `CodeTimeCard` 编程时长卡（请求站内 `/api/codetime` 代理 codetime.dev 并缓存 5 分钟，只展示累计时长；浅色卡片 + 圆角，标题与主题色数字排版与打赏统计一致，右上角为 `codetime.dev ↗` 来源链接）+ 艺术作品（`GalleryFan.vue`：艺术家头像 / 名称 / 介绍 + 作品层叠卡片 + 禁止使用个人图片说明，卡片仅显示图片）+ 小猫最好的朋友（`source: "boss"` 的层叠卡片，只展示稿子，不显示艺术家信息）+ 组织卡 |
| `works` | 标题卡「作品」→ 子锚点 `projects`（项目标题卡 + 组织卡/列表卡）、`resources`（横版资源卡）与 `posts`（最近文章：按日期取最新 `limit` 篇（默认 5），卡片沿用站内列表样式，显示标题 / 日期 / 分类 / 阅读时长，点击进入 `/blog/:id`；首页挂载时静默拉取 `/api/posts`，不弹顶部加载提示） |
| `community` | 标题卡「交流」→ 子锚点 `contact`（联系列表卡）与 `friend`（友链列表卡，本地 `friend.links` 与云端友链合并去重后展示；友链申请卡含可展开的申请表单（站点名称 / 链接 / 简介 / 头像 / 邮箱 / 留言），提交后进入后台审核，填写邮箱可收到审核结果邮件；本站友链信息卡，信息可一键复制） |
| `support` | 标题卡「支持」→ 子锚点 `donate`（感谢语 + 收款码卡片，桌面横版、移动端竖版） |
| 404 | 左右插画淡化作为背景，文字与返回链接内嵌居中 |

## 6. 配置扩展点

### 6.1 资源项（`website.jsonc` → `resources.items`）

```jsonc
{
  "id": "my-resource",
  "title": "我的资源",                    // 或 titleKey
  "summary": "一句话简介",                // 或 summaryKey
  "description": ["第一段", "第二段"],    // 或 descriptionKey
  "cover": "/img/resources/cover.webp",   // 列表缩略图 + 详情回退图
  "images": ["/img/resources/1.webp"],    // 详情图集，留空则使用 cover
  "logo": "/img/resources/logo.png",
  "version": "v1.0.0",
  "updated": "2026-11-14",
  "size": "12.5 MB",
  "license": "MIT",
  "platform": "Windows / macOS",
  "tags": ["Web"],
  "link": "https://example.com",           // 「访问」
  "download": "/downloads/my-resource.zip",// 「下载」，留空隐藏
  "enabled": true
}
```

### 6.2 动效调节

- 只想更克制：降低 `foldAngle`、`motionDistance`、`motionBlur`，或缩短 `motionDuration`。
- 想完全关闭滚动消失：可将 `.reveal-item:not(.is-visible)` 规则改为常显（需谨慎）。
- 单元素延迟：无需手动设置，指令会按元素在文档中的位置自动排序。

### 6.3 新增区块（推荐）

1. 在 `src/views/Home.vue` 中新增 `<section id="xxx" class="section">`，顺序即页面滚动顺序。
2. 区块顶部使用 `Title.vue`，内容元素按需加 `v-reveal`，出现顺序由文档位置自动决定。
3. 在 `website.jsonc` 的 `navbar` 增加项，`path` 写 `/xxx`，Navbar 会自动映射到 `#xxx` 并加入滚动高亮。
4. 在 `src/i18n/locales/*.json` 补充标题与导航文案。

### 6.4 新增独立页面（可选）

单页是当前默认形态。若确实需要独立页面：

1. 在 `src/views/` 新建页面，根元素使用普通块级容器（不要加卡片样式）。
2. 在 `src/router/index.js` 注册路由，并为需要定位的内容保留 hash 逻辑。
3. 在 `website.jsonc` 的 `navbar` 增加 `type: "internal"` 项，并在语言包补充文案。

### 6.5 新增自定义组件

将 `.vue` 文件放入 `src/components/custom/`，即可在 `website.jsonc` 中通过 `component` 名称引用，无需改动页面代码。组件内部同样遵循：无卡片背景、用分隔线组织内容。

### 6.6 页面内容顺序（`layout`）

`layout` 是页面渲染的唯一结构来源，`Home.vue` 不再写死区块顺序：

```jsonc
"layout": [
  { "type": "home", "id": "home" },
  {
    "type": "section",
    "id": "works",
    "titleKey": "title.works",
    "subtitleKey": "title.worksSub",
    "blocks": [
      { "type": "resources", "id": "resources", "titleKey": "title.resources" },
      { "type": "projects", "id": "projects", "titleKey": "title.projects" }
    ]
  }
]
```

- `section.type`：`home`（全屏首屏，忽略 `blocks`）或 `section`（标题 + 内容块）。
- `block.type`：`about` / `organization` / `gallery` / `projects` / `resources` / `posts` / `contact` / `friend` / `donate` / `custom`；`organization` 取 `projects.sections` 中 `card: "organization"` 的卡片（默认放在关于下方），`projects` 只渲染其余项目卡片；`gallery` 渲染 `website.jsonc` 中 `source` 指定键的层叠卡片（默认 `gallery`，可指向 `boss` 等）；`posts` 渲染最近文章列表（`limit` 默认 5，数据来自 `utils/blogPosts.js`，首页挂载时静默请求 `/api/posts` 不显示顶部加载提示）；`custom` 需提供 `component` 与 `props`。
- 可自由调整、拆分、合并区块，内容块可在任意 `section` 间移动或重复使用。
- `id` 作为锚点；`projects`、`resources`、`contact`、`friend`、`donate` 供导航定位，`home`/`about`/`works`/`community`/`support` 与 `navGroups` 对应。
- `enabled: false` 可隐藏区块或内容块；`titleKey` 可替换为 `title` 直接写文本。

### 6.7 全站视差背景（`parallax`）

`SiteBackground.vue` 由 `App.vue` 渲染，`position: fixed` 铺满整个窗口 / body、位于所有页面内容之后（全站共用，不属于首页横幅），**始终以窗口为准、不随内容滚动**。图层完全由配置驱动：

```jsonc
"parallax": {
  "enabled": true,
  "opacity": 0.45,
  "blur": 6,
  "mouseStrength": 24,
  "layers": [
    { "id": "sky", "src": "/img/parallax/sky.webp", "depth": 0.1, "z": 1 },
    { "id": "tree", "src": "/img/parallax/tree.webp", "depth": 0.3, "z": 2 },
    { "id": "character", "src": "/img/parallax/character.webp", "depth": 0.6, "z": 3 },
    { "id": "petals", "src": "/img/parallax/petals.webp", "depth": 0.8, "z": 4 }
  ]
}
```

- `opacity`：背景整体不透明度（默认 0.45），降低可提升内容可读性；欣赏视差模式下自动恢复为 1。
- `blur`：背景模糊半径（px，默认 6），让背景退到内容之后；欣赏视差模式下自动变为 0（清晰）。
- `depth`：鼠标视差强度（0~1），越靠前位移越大；`mouseStrength` 控制最大像素位移。
- 其余字段：`z` 层级、`scale` 缩放（默认 1.05，防止位移露边）、`position`（object-position）、单层 `opacity`、`enabled`。
- 背景固定在窗口，不监听滚动；桌面由鼠标移动产生分层位移，触屏设备改用陀螺仪：以首次读数为中性姿态，倾斜约 25° 达到最大位移，按屏幕旋转角度换算横竖屏，并用低通滤波抑制抖动；iOS 13+ 在首次触摸时申请 `DeviceOrientationEvent.requestPermission()` 授权，拒绝授权则保持静态。
- `layers` 为空或 `parallax.enabled: false` 时不渲染背景，页面保持纯白（`.loxi_page` 背景透明，留白区域透出该背景）。
- 导航栏「欣赏视差」开启时（`html.parallax-view`），`.loxi_page` 淡出并禁用交互，仅保留背景与导航栏。
- 系统开启「减弱动效」时只保留静态图层，不监听滚动 / 鼠标。

### 6.8 艺术作品（`gallery`）

`GalleryFan.vue` 用「扑克牌摊开」的层叠方式展示作品，默认排在「关于我」与「所在组织」之间，配置位于 `website.jsonc`：

```jsonc
"gallery": {
  "artist": { "avatar": "/img/...", "name": "作者", "intro": "一句话介绍" },
  "images": [
    { "src": "/img/gallery/01.webp", "alt": "作品 1" }
  ]
}
```

- 整块内容由卡片（`.group_card`）包裹，与站内其他卡片同一底色（`var(--theme-color-2)`）与圆角；内容块小标题同样使用 `var(--theme-color-2)` 背景卡片（`.group_title`）。
- 卡片只显示图片，不显示文字；`alt` 仅用于无障碍与图片预览。
- 行数由静态排布预先决定（同一行卡片 `offsetTop` 相同）；悬停时同一行的后续卡片整体右移一个层叠量（`transform` 位移，不改布局、不换行），只把悬停卡片完全露出，其余卡片之间的层叠关系保持不变；空间不足时只推可用距离；点击图片走全站图片预览。
- 卡片用 `3px` 的 `--theme-color-2` 描边区分层叠关系（与站内其他卡片底色一致）。
- 顶部显示艺术家头像 / 名称 / 介绍，底部显示「私人稿件」版权说明：`gallery.notice` 直接写文案 > `gallery.noticeKey` 指向 i18n > 默认取 i18n 的 `gallery.notice`。
- **艺术家卡片展开介绍（仅稿件位置）**：只有设置在单张稿件/人物形象位置上的艺术家卡片（首页人物形象 `@Verlan`、关于我 OC 形象的 `@玄水-Chern`）支持点击展开约稿信息，内容来自配置中的 `homeBackgroundArtistDetail` / `ocArtistDetail`（字符串数组或按空行分段的字符串）；画廊顶部展示多张作品的艺术家信息仅作展示、不可点击展开。是否展开由卡片所在位置/配置决定，不按艺术家身份判断。展开为 `grid-template-rows: 0fr → 1fr` 折叠过渡；桌面端（`@media (hover: hover) and (pointer: fine)`）悬停时有上浮 + 阴影/高亮的悬浮效果再点击，移动端仅点击触发。
- `images` 为空时卡片内显示「稿子整理中」提示（i18n `gallery.empty`）；`gallery.enabled: false` 关闭整个区块（含艺术家信息），单张作品可用 `enabled: false` 隐藏。
- **加载性能**：稿件卡片直接使用 `src` 指向的原图并设置 `loading="lazy" decoding="async"`；点击图片走全站图片预览（`App.vue` 读取 `currentSrc || src`）。
- **多份数据复用**：`layout` 中的 `gallery` 块可用 `source` 指向 `website.jsonc` 的其它顶层键（默认 `gallery`）。例如「小猫最好的朋友」使用 `source: "boss"`，数据写在 `boss` 下：不写 `artist` 时顶部不显示艺术家信息，只展示层叠稿子卡片（在 `boss.images` 中添加稿子即可）。
- **装饰背景**：数据里可选的 `background` 会在卡片右下角显示一张装饰图（`position: absolute`、圆角裁切、不拦截点击），位于层叠卡片与说明文字之后；留空不显示。

### 6.9 后台管理系统与后端 API（`/dashboard`、`/api/*`）

旧版 `/editor` 浏览器草稿编辑器已移除，改为前后端一体的后台管理系统（详细部署与接口说明见 [BACKEND.md](./BACKEND.md)）：

- **架构**：Vercel Serverless Functions（`api/` 下 7 个 catch-all 入口：`[...path].js`、`auth/[...path].js`、`auth/2fa/[...path].js`、`dashboard/[...path].js`、`dashboard/friend-links/[...path].js`、`signatures/[...path].js`、`friend-links/[...path].js`，满足 Hobby 计划 12 个函数上限）与 Vue 3 前端同仓库自动部署；`server/handler.js` 为统一路由处理，本地由 Vite 中间件挂载同一套逻辑，也支持 `node server/index.js` 独立运行实现前后端分离。
- **静态配置**：站点配置与语言包直接读取仓库内的 `src/config/*.jsonc` 与 `src/i18n/locales/*.json`（以及代码内置的 `src/i18n/builtin.js`），进站不再请求任何数据；仅当用户进入 `/blog` 或 `/blog/:id` 时才请求 `GET /api/posts` 并显示「正在加载博客文章」顶部提示。
- **页面切换与数据加载**：切换页面立即跳转，不因数据请求卡住——`router/index.js` 的 `prefetchRouteViews()` 在首屏空闲时预取各独立页面代码块（后台页仅在已登录时预取），避免按需加载等待；各页面的接口请求都在挂载后异步进行，请求期间只通过顶部面包屑（`tone: 'loading'`）告知「正在加载…」，页面本身先渲染（博客先用本地 Markdown 回退数据，文章详情在数据未返回前显示「正在加载文章…」而不是「文章不存在」，后台先展示面板与各自的加载占位，音乐歌单 / 签名墙 / 朋友圈加载时同样有面包屑提示）。加载提示带归属 `id`（`blog-posts` / `friends` / `music-playlist` / `signatures-page` / `dashboard-loading`），`hideNotice(id)` 只收起自己的提示，页面切换时不会误关新页面刚显示的加载提示。
- **顶部面包屑提示**：全站所有提示（页面数据加载、后台保存、错误、退出等）统一走 `utils/notice.js` + `TopNotice.vue`：固定顶部居中、浅色毛玻璃、面包屑 `站点名 / 分区 / 消息`，成功 / 错误换主题色，加载态带转圈与进度线；展示时给 `<html>` 加 `.has-top-notice`，萌萌计数器自动下移到 `top: 76px` 避免重叠。不再有进站首屏加载条。
- **全站页脚**：`App.vue` 在 `.loxi_page` 之后以正常文档流挂载 `SiteFooter.vue`（不做滚动劫持，整个页面正常向上滚动即可看到页脚，就像原本就存在）。页脚为半屏高度（`50vh`，`min-height: 320px`），容器内按配置 `assets.footerCharacters` 的人物小图像下雪一样旋转飘落（留空则不飘落），居中展示站点 Logo、站名与设计版权声明（i18n `footer.designCredit`）。Logo 为 72px（移动端 64px）头像块：底色由主题配置 `theme.jsonc` 的 `logoBackground`（CSS 变量 `--logo-background`）控制，10px 内边距留白、圆角 `--border-radius`；博客作者卡头像（`assets.avatar`，100px、移动端 80px，内边距 12px / 10px）与导航栏菜单 Logo（40px、内边距 5px）采用同样处理，首页头像不加背景。（Paper Shaders 液态金属背景已暂时移除，依赖保留在 `package.json` 中备用；标题卡片装饰图使用 `assets.titleLogo`（留空不显示）。）全窗口展示的页面（`/music`、`/blog` 列表页）通过路由 `meta.hideFooter: true` 隐藏页脚。
- **存储**：`server/storage.js` 适配层优先使用免费的 Upstash Redis REST（Vercel KV 环境变量），全球 HTTPS 可访问；本地/自托管回退 `.data/*.json`。Vercel 上未绑定存储时读取仍走种子数据，写入会返回提示。
- **鉴权**：`server/auth.js` 提供管理员登录（`scrypt` 加盐哈希 + HMAC-SHA256 令牌，默认 7 天），支持修改密码；默认账号通过 `DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD` 配置（默认 `dashboard / tiandohome2026`）。支持 Google Authenticator 双因素验证（RFC 6238 TOTP，HMAC-SHA1 / 6 位 / 30 秒，密钥存 `tiandohome:users`）：**只有先在「账号安全」中扫码绑定并启用双因素验证器，才能操作数据库**——未绑定时 `GET/POST /api/dashboard/database` 返回 403 `totp_not_enabled`，数据库管理页会提示并引导去绑定；绑定后每次读取与清理都要求携带 `X-2FA-Code` 验证码，登录与其他后台接口不受影响。
- **后台界面**：`/dashboard` 不在导航显示，采用**全屏桌面端后台布局**（路由 `meta.fullscreen: true` 时 `App.vue` 隐藏萌萌计数器与页脚，但**保留站点视差背景与底部悬浮导航栏**，后台根容器背景透明以透出站点背景；全屏分支同样套用 `page` 折叠页面切换动效；侧边栏底部仅保留常规内边距使账号信息贴近底部，内容区底部预留空间避免被导航栏遮挡）：左侧固定侧边栏（站点 Logo `assets.logo` + 站名、分组导航「概览 / 内容 / 访客 / 系统」、底部账号信息与退出登录），右侧为顶栏（当前页标题、当前账号、下载备份与查看站点按钮）与可滚动内容区（`height: 100vh`）；移动端（≤900px）折叠为顶部区域、导航横向滑动、页面自然滚动，≤640px 进一步紧凑间距与双列统计卡；登录页保持元素内嵌居中式。后台全部内置文案（登录、导航、表单、提示等）以及 `notice.*`、`api.requestFailed` 均直接内置于 `src/i18n/builtin.js`（不可被后台或远程覆盖）；博客加载提示与 `api.js` 请求失败兜底同样跟随 i18n 当前语言显示。i18n 语言检测顺序：`localStorage.lang` → 浏览器语言（`navigator.language` / `navigator.languages`）→ 站点默认语言 `site.defaultLocale`。「总览」展示 6 张统计卡（文章 / 访客签名 / 签名令牌 / 活动奖励 / 抽奖参与 / 中奖人数，可点击跳转）、系统信息条（存储方式、Resend 邮件配置、双因素状态、数据占用）与最近签名 / 抽奖 / 文章列表；「文章管理」支持 Markdown 文章增删改；「活动奖励」维护签名后可领取的活动奖励；「邮件模板」采用**按语言分组的统一版式 + 各邮件专属文案**：简体中文 / 繁體中文 / English 三种语言各有一套可编辑的 HTML 版式（`layoutHtml`，含 Logo / 站名 / 页脚，用 `{heading}` `{content}` 插入内容），再按邮件类型（抽奖中奖 / 抽奖未中奖 / 友链申请通过 / 友链申请拒绝）分别配置主题、大标题与正文 HTML，支持占位符与在线预览、恢复默认；外发邮件按访客在站点选择的语言自动选用对应模板（未设置的语言回退简体中文），后台模板页提供语言切换按钮；「朋友圈订阅」管理 RSS / Atom 订阅源（添加、启用 / 停用、刷新、删除，展示最后检查时间、抓取文章数与错误信息）；「友链管理」审核访客提交的友链申请（通过 / 拒绝并填写拒绝原因，填写了邮箱则通过 Resend 发送对应通知邮件），并维护云端友链；云端友链与本地 `website.jsonc` 的 `friend.links` 合并去重后展示在首页友链中，后台同时以只读列表展示本地配置的友链（`localLinksTitle` 分区）；点击云端友链「编辑」时表单切换为编辑状态（`is_editing` 高亮）并自动滚动定位到编辑表单、聚焦第一个输入框；「签名令牌」管理访客许可令牌并分配所属活动；「签名管理」查看并删除访客签名（访客不能自行删除）；「数据库管理」仅对已绑定双因素验证器的账号开放（未绑定时显示引导提示与「前往账号安全绑定」按钮），验证通过后展示各存储集合的记录数 / 体积与存储键，可「查看数据」（JSON 预览 + 关键字过滤 + 下载 JSON）与「清空集合」（`signatures / tokens / campaigns / lottery / email_template`，`posts` 与 `users` 受保护）；「账号安全」支持修改密码与 Google Authenticator 双因素验证（二维码绑定、启用、关闭）；顶栏「下载备份」调用 `GET /api/dashboard/backup` 将文章（含原始 Markdown）、签名与签名令牌导出为 `tiandohome-backup-<时间>.json` 便于本地存档；「活动奖励」卡片提供「生成海报」按钮，调用 `src/utils/campaignPoster.js` 用 Canvas 在浏览器本地绘制 1080×1620 极简风活动海报（暖白背景 + 白色圆角卡片，含站点 Logo（站内 Logo `/img/logo/TDSLogo.png`）与站名、活动名、抽奖奖品（最多展示 2 个）与中奖名额 / 截止时间或奖励信息、该活动启用中的签名许可令牌（最多展示 2 个，方便访客直接输入）、主题色「前往签名墙参与」按钮与站点签名墙地址），弹出预览后一键下载 PNG，无需后端；所有操作结果统一使用顶部面包屑提示。
- **博客数据源**：公开文章由 `GET /api/posts` 提供，前端 `utils/blogPosts.js` 在进入博客页时按需拉取（顶部提示「正在加载博客文章」）并替换本地 Markdown 回退数据；后台文章存于存储键 `tiandohome:posts`，支持 `enabled` 隐藏。
- **订阅流**：`GET /api/feed`（友好地址 `/feed.xml`）输出 RSS 2.0，`index.html` 带 `<link rel="alternate">`，博客主岛卡片带「订阅 RSS」入口。
- **朋友圈（`/friends`）**：导航「切换页面」包含「朋友圈」入口，页面**沿用博客页的全窗口模块化拼贴布局**（路由 `meta.hideFooter: true`，固定铺满视口、位于导航栏之下）：卡片按 6×6 模块密铺（2×2 / 3×3）、按文章数选择重复铺满或唯一位置，可无限拖拽；墙面中央预留格子嵌入朋友圈信息卡（封面毛玻璃 + 站点 Logo + 标题 / 副标题 / 说明 + 版权、订阅源数、文章数与更新时间）；卡片展示来源 + 日期、标题、摘要、3×3 大卡的来源头像与「阅读原文」外链，点击卡片新窗口打开原文（拖拽后的点击忽略）；顶部固定悬浮毛玻璃来源筛选与刷新按钮。页面调用公开接口 `GET /api/friends`；后端 `server/rss.js` 内置轻量 RSS 2.0 / Atom 解析（标题、链接、摘要、发布时间、封面图），每个源保留最近 20 篇、总计最多 400 篇；访客打开页面时自动刷新超过 30 分钟未更新的源（单次请求最多刷新 2 个），后台「朋友圈订阅」可添加 / 停用 / 刷新 / 删除订阅源并查看抓取状态。
- **友链云配置与审核通知**：`server/friendLinks.js` 用存储键 `friend_links` 保存 `{ links, applications }`，公开接口 `GET /api/friend-links`、`POST /api/friend-links/apply`，后台接口 `/api/dashboard/friend-links*` 维护云端友链与审核（`approve` 通过并加入云端友链、`reject` 记录 `reason`；若申请填写了邮箱，通过 / 拒绝都会通过 `sendFriendReviewEmail` 发送通知邮件，拒绝邮件附带原因，邮件失败不回滚审核结果）。首页友链合并本地 `website.jsonc` 的 `friend.links` 与云端友链并按链接去重。
- **邮件页脚**：默认模板的页脚为「此邮件由 {siteName} 自动发送，请勿直接回复。收件邮箱：{email}」（繁体 / 英文各对应一套），需要署名或赞助信息时可在后台「邮件模板」里按语言自行添加。
- **邮件语言**：抽奖结果邮件（`POST /api/signatures/lottery` 携带站点语言 `lang`，延迟开奖时记录在参与记录 `locale` 上、开奖时按记录语言发送）与友链审核邮件（申请时记录 `locale`，通过 / 拒绝邮件按该语言发送）都会跟随访客在站点选择的语言（简体 / 繁體 / English），未匹配的语言回退简体中文。
- **种子数据**：`server/seed/site.js`、`server/seed/posts.js` 由 `scripts/sync-seed.mjs` 从 `src/config`、`src/i18n`、`src/content/blog` 生成；后台保存后以存储数据为准。

### 6.10 开发模式热更新

`src/config/index.js` 与 `src/i18n/i18n.js` 在 `import.meta.hot` 下接受 `website.jsonc`、`theme.jsonc` 与 `locales/*.json`：

- 修改配置或语言包后 Vite 只下发 `js-update`，不整页刷新；回调里重新解析、就地更新 `config`、重写主题变量并让组件重建。
- JSONC 解析失败时保留上一次配置并在控制台提示，方便边改边看。
- 该行为仅开发模式生效，生产构建不包含 HMR 代码。

### 6.11 音乐页（`/music`，Bravais 墙面）

全窗口、可无限拖拽的音乐墙面，不提供播放器界面，与导航栏迷你播放器共用 `useMusicPlayer` 提供的同一份播放状态（单 `<audio>`、单曲目、单进度、歌词），配置仍来自 `music.apiBase` / `playlistId` / `level` / `limit`：

- **整屏墙面**：页面固定铺满视口（`position: fixed; inset: 0`，位于导航栏之下），以 6×6 基础格模块密铺（基础格桌面 96px / 移动端 76px，2px 窄缝）；卡片全部为正方形，只有 `1×1` / `2×2` / `3×3` 三种大小。每个模块用「模块坐标」做随机种子独立拼贴（`mulberry32`，稳定可复现），模块之间排布互不重复。
- **曲目分配与同曲间距**：曲目顺序随机洗牌后，按卡片所在的绝对格子坐标分配 `index = (a·x + b·y) mod 曲目数`；系数 `(a, b)` 在加载时遍历挑选，使同一个余数类（同一首歌）在平面上的最小间距最大（当前 42 首歌时约 6.7 格，实测任意两张同曲卡片中心距离 ≥ 5 格），因此同一首歌不会在 5 张卡片距离内重复出现。
- **轻量策略**：只挂载与视口 + 520px 缓冲相交的卡片（约 100~150 个）；封面使用网易 CDN 的 `?param=480y480` 缩略图；指针位移按 `requestAnimationFrame` 合并；拖拽期间关闭悬停反馈与过渡；卡片开启 `contain: paint`；毛玻璃只加在悬停 / 选中卡片的信息条与浮层上，避免整墙合成层开销。
- **无限拖拽**：封面按绝对格坐标摆放（`模块:序号` 作为 key，内容由格子坐标决定），拖拽只平移容器 `transform`；相机移动超过 420px 时重建挂载范围，因此没有边界、来回拖动不会变图。鼠标 / 触屏统一走 Pointer Events，拖拽后的点击会被忽略。
- **点击即居中播放**：点击任意封面，相机在 620ms 内缓动到该封面正中，并播放对应曲目；再次点击当前封面切换播放 / 暂停；曲目结束自动下一首。
- **选中卡片放大 + 歌词上卡**：当前曲目的封面在原位占据 4×4 个基础格（桌面 382px / 移动端 302px），歌词（当前行 + 前后各两行）直接叠在封面下半部的深色渐变上；所在 6×6 模块先挖掉这块区域，其余格子用 2×2 卡片重新铺满，四周严丝合缝、不重叠也不会被放大卡片压住。重排只是重新计算格子坐标，只在切歌 / 选中时执行一次，不逐帧计算。
- **同曲卡片统一播放态**：当前曲目在墙面上出现的所有重复卡片都会覆盖一层「正在播放 / 已暂停」提示（深色渐变 + 跳动指示 + 文案），右上角附带操作提示：播放时为「再点一次暂停」，暂停时为「再点一次播放」，并带主题色呼吸描边；暂停时指示停止、描边常亮。已放大的那张卡片不叠加遮罩，但在右上角用同一张半透明小卡片显示操作提示，并排在跳动指示下方、互不重叠。
- **拖拽跟随**：拖拽时按各同曲卡片与屏幕中心的距离选出最近的一张，放大卡片与歌词随之移动过去（`100px²` 滞回避免在两张卡片之间抖动）；跟随切换时关闭缩放过渡，避免闪动。
- **动效**：卡片挂载淡入 + 轻微缩放、播放态与放大卡片的主题色呼吸描边、跳动指示、放大卡片底部真实音频频谱（从右往左渐隐）、歌词当前行上移淡入、信息条滑出并淡入；全部只动 `opacity` / `transform` / 颜色，并自动遵循系统「减弱动效」偏好。
- **与导航栏联动**：两侧共用同一播放状态。在音乐页切歌 / 暂停，导航栏迷你播放器同步显示；在导航栏切歌或暂停，音乐页会把放大卡片放到离屏幕中心最近的同曲封面处并同步歌词。
- **加载提示与重试**：选择曲目后立即显示与导航栏一致的转圈提示（顶部胶囊 + 当前封面遮罩）；单次加载 15s 超时、按 `music.maxAttempts` / `music.retryDelay` 自动重试并提示进度，避免长时间卡住。
- **歌词**：`/lyric` 接口随切歌自动请求并解析 LRC，在放大卡片上展示当前行与前后各两行，按播放时间自动切换（二分查找）；无歌词 / 加载中各有对应文案。
- **真实频谱**：仅放大卡片底部展示，`useMusicPlayer` 用 Web Audio `AnalyserNode` 读取当前音频频段能量，16 根竖条逐帧更新高度并从右往左渐隐；只在播放中更新，暂停 / 加载时归位，不做随机动画。分析器只对支持 CORS 的网易 CDN 音源启用，失败时保持静态基线且不影响播放。
- 导航入口：`website.jsonc` 的 `navbar` 使用 `type: "page"`（站内独立页面，不映射为首页锚点），菜单中显示「音乐」；迷你播放器面板右上角也可直接进入该页。

### 6.12 博客页（`/blog`）

文章改为 Markdown 文件：新增 `src/content/blog/<id>.md` 即可，不需要改组件与 `website.jsonc`：

```md
---
title: 标题
excerpt: 摘要
date: 2026-12-08
category: 设计
tags: [动效, 设计]
cover: /img/...          # 可选，卡片与详情封面
coverAlt: 图片说明
readingTime: 6           # 可选，缺省按正文长度估算
origin: original         # 可选：original 原创 / repost 转载 / collected 网络收集（缺省 original）
source: 原作者或来源站点  # 可选，转载 / 网络收集时展示
sourceUrl: https://...   # 可选，来源链接
enabled: true            # 可选，false 时跳过该篇
---

正文支持 Markdown（标题、列表、引用、代码块、图片、链接）。
```

- **数据加载**：进入 `/blog` 或 `/blog/:id` 时 `src/utils/blogPosts.js` 通过 `GET /api/posts` 获取后台管理的文章，期间顶部显示加载提示（后端解析 frontmatter 并用 `marked` 转 HTML，图片自动补 `data-preview`）；API 不可用时回退到 `src/content/blog/*.md` 打包数据。文件名（或 frontmatter 的 `id`）即文章 id，按 `date` 倒序。

- **列表排布**：`/blog` 完全沿用音乐页的全窗口模块化拼贴——卡片按 6×6 模块密铺、绝对坐标定位，相机可无限拖拽（视口缓冲裁剪 + rAF 合并拖拽）；每个模块统一使用 2×2 或 3×3 卡片（不再出现细碎的 1×1），同一篇文章按格子坐标分散在墙面各处。文章达到 5 篇及以上才重复铺满；少于 5 篇时不重复，每篇只在原点附近固定展示一张卡片。
- **作者信息**：刚进入页面时相机居中在世界原点；作者信息卡直接嵌入墙面——在中央预留 6×6（移动端 4×4）格子区域，周围卡片按模块重新拼贴、不会与卡片重叠。卡片封面单独使用站点横幅图（`banner.image`），从右下往左上渐变，并覆一层半透明白 + `backdrop-filter` 毛玻璃；排版严格沿用首页个人资料卡的左对齐样式，内容整体靠卡片左下角排列：头像 100px（移动端 80px）、站点名 Poppins Bold、标语 15px、简介 14px、底部版权与文章数；主岛不再展示许可协议说明，主岛上可交互的链接（如「订阅 RSS」）统一为纸片卡片（`var(--background-color)` 白底、`10px` 圆角、悬停变 `var(--theme-color-2)`，见 `.blog_author_feed`）；墙面始终展示全部文章。
- **搜索**：墙面上方固定悬浮一个毛玻璃拟态搜索框（半透明白底 + `backdrop-filter: blur(14px) saturate(1.25)` + 2px 透明白描边 + 柔和投影，悬停 / 聚焦时描边切换为主题色；内部 `input` 用 `border: 0 !important` 排除全站输入框 2px 描边），输入时按标题 / 摘要 / 分类 / 标签 / **正文**（`html` 去标签后的纯文本与 `content`）过滤墙面文章，并在下方弹出最多 6 条同样毛玻璃样式的自动补全提示（标题 + 日期 / 分类，标题与命中位置的关键词均用 `<mark>` 高亮；命中来自摘要 / 分类 / 标签 / 正文时，在对应文章下方额外展示命中上下文片段并标注来源类型，正文命中同样定位显示对应文本；悬停或方向键高亮，点击 / 回车直接前往文章详情）；清空按钮与 `Esc` 可复位，无结果时显示 `blog.searchEmpty`；搜索框禁止触发墙面拖拽。
- **卡片**：无边框、无阴影，白色卡片（`var(--background-color)`）+ 圆角（悬停变 `var(--theme-color-2)`）；封面只占右下角、不铺满整卡（其余卡片不加毛玻璃）；2×2 显示编号、标题与摘要，3×3 追加标签与阅读时间；点击（非拖拽）进入文章详情。
- **阅读页**：不使用卡片容器，内容直接浮在背景之上；进入 `/blog/:id` 时给 `<html>` 加 `is-reading`，全站背景图不透明度降到 0.1（`html.is-reading:not(.parallax-view) .site_background`），离开时恢复；封面移到标题上方，封面 / 标题区 / 正文 / 许可协议 / 上下篇 / 评论区依次以「模糊 + 折叠」动画进入（`postContentIn`，每段错开 0.08s）。
- **内容来源说明**：每篇文章的 frontmatter 支持 `origin`（`original` 原创 / `repost` 转载 / `collected` 网络收集，缺省 `original`）与 `source` / `sourceUrl`（转载或网络收集时的来源名称与链接）；后台「文章管理」表单同步提供下拉与输入框（仅非原创时显示来源字段），文章详情页在元信息行显示来源徽标（原创用主题色淡底，其余为浅灰底）并在标签下方给出对应说明文字与来源链接。API（`server/posts.js`）与本地 Markdown 回退（`utils/blogPosts.js`）均解析这些字段。
- **许可卡片**：文章正文下方单独放置一张 CC BY-NC-SA 4.0 许可卡片（`max-width: 720px`、与正文同宽、`var(--background-color)` 白色卡片 + 圆角，不加边框与阴影），右下角以半透明主题色大号 CC 图标（旋转 -10°、`opacity: .14`）作为背景装饰，卡内为「版权许可」小标签、可点击的许可名称与箭头、以及许可说明文案；链接到 creativecommons.org。
- **详情**：`/blog/:id` 用 `v-html` 渲染 Markdown 转换后的 HTML，样式经 `.post_body :deep(...)` 映射到站内排版（标题 / 段落 / 引用 / 列表 / 代码块 / 图片）；电脑端正文与许可卡片左对齐标题（`margin: 34px 0 0`，正文额外 `padding: 0 10px`，不再在 860px 容器内居中显得靠里），移动端（≤640px）保持原来正文宽度与无额外内边距；图片带 `data-preview`；底部提供上一篇 / 下一篇（白色卡片，悬停变 `var(--theme-color-2)`）。文章不存在时显示兜底文案与返回入口。
- **评论**：`blog.comments` 沿用之前一言板的 Twikoo 服务（`envId` / `cdn`），每篇文章用 `/blog/<id>` 作为独立评论串；进入可视区后才加载脚本，样式沿用站内卡片语言，加载失败时显示兜底文案。
- **导航与标题**：`navbar` 的博客项为 `type: "page"`、`menuOnly: false`，会进入底部导航；路由 meta 提供 `blog.title` / `blog.detailTitle`，详情页同时把浏览器标题设为文章标题。
- **订阅流**：`/api/feed` 与 `/feed.xml` 输出 RSS 2.0（标题、链接、日期、分类、摘要与全文 HTML），主岛卡片底部提供白底纸片卡片样式的「订阅 RSS」链接，`index.html` 也声明了订阅链接。
- 空数据、分类无结果、文章不存在都有对应 i18n 文案。

### 6.13 签名墙与手写画板（`/signatures`）

全窗口（`meta.hideFooter: true`，`position: fixed; inset: 0; overflow: hidden`）的文艺弹幕式访客签名页：全屏背景图来自配置 `assets.signatureBackground`（默认占位图 `/img/placeholder/background.svg`，`object-fit: cover` 铺满视口），其上覆盖一层毛玻璃（`backdrop-filter: blur(10px) saturate(1.05)` + 半透明白色渐变，移动端模糊降为 8px），柔化背景并保持通透的白色调；页面不渲染标题、介绍与返回主页。字体与卡片沿用站内设计规范（GenSenRounded / Poppins，与网站其他页面一致）。

- **数据**：进入网站时 `App.vue` 主动调用 `preloadSignatures()` 预热签名墙全部内容（分页拉取并共享状态），打开签名页时直接使用已加载数据（未完成 / 失败时由页面继续或重试）；首屏后自动分页加载全部签名进入弹幕池
- **签名交互**：`Navbar.vue` 在 `/signatures` 时于导航栏内固定吸附显示「去签名」按钮（`.nav_signature_btn`，样式与「切换页面」一致），点击后 `SignatureStudio.vue` 从导航栏正上方向上划入（面板位于 `.navbar_body` 内、紧贴导航栏，随导航栏悬停一起上移）。画板支持鼠标 / 触摸 / 触控笔（Pointer Events + 指针捕获），逻辑坐标 600×240（`aspect-ratio: 5/2`），使用二次贝塞尔平滑，支持撤销与清除；画板下方依次为留言（最多 200 字）、签名令牌与确认提交按钮。
- **草稿自动保存**：仅保存在浏览器本地存储 `tian:signature-draft`（实时写入 `{ strokes, message, token, updatedAt }`），**不会上传到云端数据库**，后端也移除了草稿存储与接口；重新打开或刷新页面自动恢复笔迹、留言与令牌并提示「已恢复上次未完成的草稿」，提交成功后清除本地草稿。
- **令牌与提交**：令牌在后台 `/dashboard` 的「签名令牌」标签生成 / 复制 / 停用 / 启用 / 删除，支持有效期（天）、使用次数上限与所属活动（「无奖励」表示不分配）；访客输入令牌后自动调用 `POST /api/signatures/verify` 校验并显示剩余次数与绑定的项目名称（`tokenBoundCampaign`）。提交时前端把笔画转为 `<svg>`（仅 `<path>`，`stroke` 为 `--text-color`），后端校验令牌状态、净化 SVG 白名单后持久化到存储键 `signature_store`，同时累加令牌使用次数。
- **活动奖励**：后台「活动奖励」标签维护活动（名称、奖励标题、指向链接、兑换码池、说明），每个令牌分配一个活动。兑换码支持一次配置多个（每行一个），保存时自动去重；访客提交签名成功后由后端发放一个未使用的兑换码并立即标记已使用（自动移出可用池，池中存在记录不再重复发放，编辑保存时按码匹配保留已使用状态），避免单个兑换码泄露后被重复使用；活动列表展示「兑换码：剩余 X / 共 Y」。`POST /api/signatures` 在提交成功时返回 `{ signature, reward }`（`reward: { campaign, title, link, code, note, lottery }`，未分配活动为 `null`）；`SignatureStudio.vue` 提交成功后不立即收起，而是切换为成功视图展示活动奖励：兑换码可一键复制、指向链接以 `前往领取` 新窗口打开，点击「完成」或关闭按钮后收起面板。校验令牌接口与令牌列表接口不返回奖励内容，奖励仅在成功提交后可见。
- **抽奖参与时限**：提交签名后进入成功视图，若所属活动开启抽奖，会显示 15 分钟倒计时（`lotteryCountdown`），需在时限内填写邮箱参加；提交成功的待办（签名 ID / 奖励 / 已填邮箱 / 截止时间）保存在 `localStorage` 的 `tian:signature-pending`，误关闭窗口后在 15 分钟内重新打开签名面板会自动恢复到填写邮箱页面（签名墙页面也会自动展开面板），倒计时结束即视为放弃资格（`lotteryForfeit`，服务端也会在 `POST /api/signatures/lottery` 校验签名创建时间超过 15 分钟返回 `lottery_forfeit`）；完成抽奖或失效后清除该待办。
- **活动抽奖**：活动可在后台开启抽奖（开启后无需填写指向链接与兑换码），配置奖品与概率 `prizes: [{ name, probability }]`（默认 1 个奖品，可增删最多 10 个，概率之和不超过 100%，剩余为未中奖），并必须配置**中奖人数上限** `lotteryWinnerLimit`（整数 ≥ 1）；**开奖方式** `lotteryDrawMode` 三种：立即开奖 `instant`（访客填写邮箱即抽，默认）、达到参与人数自动开奖 `count`（配合 `lotteryDrawCount`，达到人数时立即开奖，到期后也会自动开奖）、到时间自动开奖 `time`（到达截止时间后自动开奖）；**持续时间** 支持两种方式 `lotteryDurationMode`：按小时数 `hours`（`lotteryDurationHours` 1~8760，保存时计算截止时间 `lotteryEndsAt`，之后仅编辑其他字段不重置倒计时，修改时长或重新开启才重新计时）与**与令牌到期时间一致** `token`（取绑定到该活动且未停用的令牌中最晚的到期时间，令牌新增 / 修改到期时间 / 删除后自动同步，尚无带期限令牌时截止时间留空并提示）。延迟开奖（`count` / `time`）的参与只记录邮箱与当时站点语言，开奖时在下一次参与、访问签名墙或后台查看活动时统一批量抽取（随机顺序 + 奖品概率 + 中奖人数上限），先落库开奖结果再按记录语言逐批发邮件，避免重复开奖或重复中奖；中奖人数达到上限后其余参加者直接判为未中奖，超过截止时间或已开奖后接口返回 `lottery_ended` 不再接受参加，确保不会一直有人中奖也不会永久抽奖。访客在成功视图填写邮箱后调用 `POST /api/signatures/lottery`（凭提交返回的签名 ID，每个签名仅可参加一次；同一个邮箱在同一活动也只能参加一次，不区分大小写——一个令牌可被多人使用，但同一个人用多个签名重复参加也无法多次占用中奖名额，中奖人数按中奖邮箱去重计数），由**服务端**按概率用 `Math.random()` 开奖（前端不参与判定），结果通过 Resend（`RESEND_API_KEY` / `RESEND_FROM`）发送 HTML 邮件通知（默认模板为极简设计：白底窄栏、顶部站点 Logo（默认站内 Logo `/img/logo/TDSLogo.png`，可用 `SITE_LOGO` 覆盖为绝对地址；带与站点 Logo 相同的浅灰圆角背景 `#f3f3f3`，取自 `theme.jsonc` 的 `logoBackground`）+ 站名、主标题与活动 / 奖品等主要信息、底部灰色落款与收件邮箱；可在后台「邮件模板」标签按语言自定义版式、主题与 HTML，支持 `{logo}` / `{siteName}` / `{campaign}` / `{prize}` / `{email}` 占位符）；成功视图展示奖品概率、剩余中奖名额、截止时间与开奖方式提示（「达到 N 人后自动开奖」/「到截止时间后自动开奖」），延迟开奖参与后显示「已成功参与，开奖结果将通过邮件通知至 …」；名额用完或到期后改为显示「本次抽奖已结束」；立即开奖模式下无论邮件是否送达，成功视图都会即时展示中奖奖品 / 未中奖与邮件发送状态，后台活动列表展示奖品概率摘要、已参与 / 已中奖人数、中奖人数上限、开奖方式（达到人数自动开奖）、截止时间（到期或已开奖显示「抽奖已结束」/「已开奖：时间」）；抽奖活动卡片还提供「查看抽奖记录（N 人 · 中奖 M）」折叠面板，展开后单独列出「中奖名单」（邮箱、中奖标签、奖品名、邮件是否已通知、时间），并列出「全部参与邮箱」（邮箱、中奖 / 未中奖 / 待开奖、时间），每条参与记录（中奖名单与全部参与列表）都带「删除」按钮，确认后调用 `DELETE /api/dashboard/lottery-entries?id=` 删除该参与邮箱并刷新活动统计，释放该签名 / 邮箱的参与资格与中奖名额。
- **展示页（全屏弹幕）**：`SignaturesPage.vue` 自建 rAF 弹幕引擎，不使用第三方 3D / 动画库。全部签名分页加载完成后开始循环播放：按视口高度划分泳道（桌面 76px / 移动端 62px，上下为计数器与导航栏预留空间），每条泳道在右侧留出 `64px` 间距后才会生成下一条弹幕；初始每条泳道预铺一条并分布在屏幕不同位置，之后按签名数量动态调整生成间隔（约 0.76–2.8s）并循环队列。弹幕从右向左匀速移动（桌面过屏约 20–32s、移动端 14–22s），`translate3d` 逐帧位移；内容为「手写 SVG + 留言 + 日期」的半透明白色卡片（毛玻璃、细描边，hover 描边加粗为 2px 并自动补偿 1px 内边距避免跳动）；点击弹幕在贴近该弹幕的位置浮出详情悬浮卡片，视觉与交互完全沿用艺术家悬浮卡片（宽 `min(320px, calc(100vw - 24px))`、`padding: 12px 14px`、`GenSenRounded-R` 12px/1.8、导航栏半透明底色、`backdrop-filter: blur(6px)`、`rgba(0, 0, 0, 0.12) 0 1px 6px` 轻阴影、无模态遮罩；再次点击同一弹幕 / 点击外部 / Esc 关闭，按空间自动向上 / 向下避让并限制在视口内，窗口尺寸变化自动收起），打开期间暂停弹幕；新提交的签名会优先进入队列。窗口尺寸变化防抖后重新划分泳道并预铺，切换语言实时刷新日期格式。
- **详情与删除**：点击弹幕在贴近该弹幕的位置浮出详情悬浮卡片（导航栏半透明底色 + 毛玻璃 + 轻阴影，无模态遮罩），仅展示完整 SVG、留言与提交时间；访客不能自行删除签名，删除只在后台 `/dashboard` 的「签名管理」标签进行（`GET/DELETE /api/dashboard/signatures`，展示 SVG 预览、留言、提交时间与删除按钮）。
- **导航入口**：`navbar` 中签名墙为 `type: "page"` 项（可在展开菜单「站内」进入），并加入底部「切换页面」滑轨（首页 / 音乐 / 博客 / 签名墙）；滑轨面板按条目自动加宽（最小 300px、不超过视口）。
- **开发环境预览**：非生产环境且未设置 `SIGNATURE_DEMO=0` 时，`GET /api/signatures` 会在真实签名之后追加 14 条示例签名（`demo: true`，固定历史时间，不写入存储），用于预览卡片排布、视差与分页。生产环境（`NODE_ENV=production` 或 Vercel）不返回示例数据。

## 7. 验证方式

本项目约定**不使用浏览器自动化验证**。改动后执行：

```bash
pnpm build   # 必须通过
pnpm lint    # 允许存在项目原有的 multi-word 组件名等历史告警
```

构建产物位于 `dist/`，可部署到任意静态托管。

## 8. 维护约定

- 颜色、字体、动效参数只改 `src/config/*.jsonc`，不要散落在组件里硬编码。
- 新增样式优先复用 `main.css` 中的公共排版类，以及 `Home.vue` 的 `.card_group` 间距约定。
- 保持「无边框、无阴影」原则：卡片只用半透明白底 + 圆角 + 间距区分，不新增 `border` 或 `box-shadow`（Navbar 与音乐播放器除外）。
- `Navbar.vue` 与 `MusicPlayer.vue` 属于保留模块，修改前需确认不影响播放与菜单行为。
- AI 协作时使用项目技能 `.trae/skills/tiandohome-design/`，使用方式见 `docs/SKILLS-GUIDE.md`；设计规则以本文件为准，技能是它的派生。
