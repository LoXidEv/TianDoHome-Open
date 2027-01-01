<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import config from '@/config'
import { blogPosts, loadBlogPosts } from '@/utils/blogPosts'
import { feedUrl } from '@/utils/api'

/**
 * 博客列表：完全沿用音乐页的全窗口模块化拼贴。
 * - 文章以 2×2 / 3×3 卡片密铺在可无限拖拽的墙面上；
 * - 刚进入页面时相机居中在世界原点，中心展示作者信息；
 * - 文章按绝对格子坐标分配，同一篇尽量分散，拖拽不会出现尽头；
 * - 点击卡片（非拖拽）进入文章详情。
 */
const { t } = useI18n()
const router = useRouter()

const assets = config.assets
// 作者信息卡封面单独使用站点横幅图
const bannerImage = (config.banner && config.banner.image) || assets.homeBackground
const currentYear = new Date().getFullYear()

const resolveText = (post, field) => {
    const key = post[`${field}Key`]
    return key ? t(key) : (post[field] || '')
}

// 文章来自 src/content/blog/*.md（见 utils/blogPosts.js），已按日期倒序
const allPosts = computed(() => blogPosts.value)

/* ===== 搜索：按标题 / 摘要 / 分类 / 标签 / 正文过滤墙面文章 ===== */
const searchQuery = ref('')
const searchFocused = ref(false)
const activeSuggestion = ref(-1)
// 自动补全提示最多展示的条数
const SUGGESTION_LIMIT = 6

// 正文 HTML 转纯文本，便于按正文内容搜索（同时保留中文分词外的原文匹配）
function plainTextFromHtml(html) {
    return String(html || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, ' ')
}

const posts = computed(() => {
    const keyword = searchQuery.value.trim().toLowerCase()
    if (!keyword) return allPosts.value
    return allPosts.value.filter((post) => {
        const haystack = [
            resolveText(post, 'title'),
            resolveText(post, 'excerpt'),
            resolveText(post, 'category'),
            ...(post.tags || []),
            plainTextFromHtml(post.html),
            String(post.content || ''),
        ].join('\n').toLowerCase()
        return haystack.includes(keyword)
    })
})

// 搜索自动补全：直接复用过滤结果，方便按标题快速前往文章
const suggestions = computed(() => {
    if (!searchQuery.value.trim()) return []
    return posts.value.slice(0, SUGGESTION_LIMIT)
})

// 关键词高亮：把文本拆成普通 / 命中片段（不区分大小写，保留原文大小写）
function highlightParts(text, keyword) {
    const source = String(text || '')
    const key = String(keyword || '').toLowerCase()
    if (!key) return [{ text: source, hit: false }]
    const lower = source.toLowerCase()
    const parts = []
    let start = 0
    let index = lower.indexOf(key, start)
    let guard = 0
    while (index >= 0 && guard < 30) {
        if (index > start) parts.push({ text: source.slice(start, index), hit: false })
        parts.push({ text: source.slice(index, index + key.length), hit: true })
        start = index + key.length
        index = lower.indexOf(key, start)
        guard += 1
    }
    if (start < source.length) parts.push({ text: source.slice(start), hit: false })
    return parts.length ? parts : [{ text: source, hit: false }]
}

// 截取关键词附近的上下文片段（前后带省略号）
function snippetAround(text, keyword, before = 18, after = 48) {
    const source = String(text || '').replace(/\s+/g, ' ').trim()
    const key = String(keyword || '').toLowerCase()
    if (!source || !key) return ''
    const index = source.toLowerCase().indexOf(key)
    if (index < 0) return ''
    const start = Math.max(0, index - before)
    const end = Math.min(source.length, index + key.length + after)
    return `${start > 0 ? '…' : ''}${source.slice(start, end)}${end < source.length ? '…' : ''}`
}

// 搜索命中片段：取摘要 / 分类 / 标签 / 正文中命中关键词的上下文并高亮
function buildMatchSnippet(post, keyword) {
    const key = String(keyword || '').toLowerCase()
    if (!key) return null
    const fields = [
        { label: t('blog.searchMatchExcerpt'), text: resolveText(post, 'excerpt') },
        { label: t('blog.searchMatchCategory'), text: resolveText(post, 'category') },
        { label: t('blog.searchMatchTags'), text: (post.tags || []).join(' · ') },
        { label: t('blog.searchMatchBody'), text: plainTextFromHtml(post.html) || String(post.content || '') },
    ]
    for (const field of fields) {
        const snippet = snippetAround(field.text, key)
        if (snippet) return { label: field.label, parts: highlightParts(snippet, key) }
    }
    return null
}

// 自动补全展示数据：标题高亮 + 命中位置片段高亮（关键词来自正文时同样定位到对应文本）
const suggestionViews = computed(() => {
    const keyword = searchQuery.value.trim().toLowerCase()
    return suggestions.value.map((post) => ({
        post,
        id: post.id,
        titleParts: highlightParts(resolveText(post, 'title'), keyword),
        match: buildMatchSnippet(post, keyword),
    }))
})

const showSuggestions = computed(() => (
    searchFocused.value && searchQuery.value.trim().length > 0 && suggestions.value.length > 0
))

watch(searchQuery, () => {
    activeSuggestion.value = -1
})

function onSearchInput() {
    searchFocused.value = true
}

function onSearchFocusOut(event) {
    if (event.currentTarget.contains(event.relatedTarget)) return
    searchFocused.value = false
    activeSuggestion.value = -1
}

function moveSuggestion(step) {
    const total = suggestions.value.length
    if (!total) return
    searchFocused.value = true
    activeSuggestion.value = (activeSuggestion.value + step + total) % total
}

function closeSearch() {
    searchQuery.value = ''
    searchFocused.value = false
    activeSuggestion.value = -1
}

function openSuggestion(post) {
    if (!post) return
    const link = postLink(post)
    closeSearch()
    router.push(link)
}

function goActiveSuggestion() {
    const list = suggestions.value
    if (!list.length) return
    const index = activeSuggestion.value >= 0 ? activeSuggestion.value : 0
    openSuggestion(list[index])
}

const emptyText = computed(() => {
    if (!allPosts.value.length) return t('blog.empty')
    if (!posts.value.length) return t('blog.searchEmpty')
    return ''
})

// 文章序号：用于卡片右上角的编号（按全部文章固定编号，搜索时不变化）
const postOrder = computed(() => {
    const map = new Map()
    allPosts.value.forEach((post, index) => map.set(post.id, index + 1))
    return map
})

const formatDate = (value) => String(value || '').replaceAll('-', '.')
const tagsOf = (post) => (post.tags || []).filter(Boolean).slice(0, 3)
const readingTime = (post) => {
    if (post.readingTime) return post.readingTime
    const length = resolveText(post, 'excerpt').length || 40
    return Math.max(1, Math.ceil(length / 160))
}
const postLink = (post) => `/blog/${encodeURIComponent(post.id)}`

/* ===== 视口与墙面基础单位（同音乐页：2×2 / 3×3 个基础格） ===== */
const view = ref({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
})
const unit = computed(() => (view.value.w < 640 ? 84 : 104))
const MODULE_UNITS = 6
const moduleSize = computed(() => unit.value * MODULE_UNITS)

// 作者信息卡占用墙面中央的整块格子（偶数格保证以世界原点为中心对齐）
const authorCells = computed(() => (view.value.w < 640 ? 4 : 6))

/* ===== 随机模块排布 ===== */
function mulberry32(seed) {
    let t = seed >>> 0
    return () => {
        t = (t + 0x6d2b79f5) >>> 0
        let r = Math.imul(t ^ (t >>> 15), 1 | t)
        r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296
    }
}

const patternCache = new Map()
// 每次进入页面都换一套拼贴种子（同一次访问内保持稳定，拖拽不会变图）
const MODULE_SALT = Math.floor(Math.random() * 0x7fffffff)

function packModulePattern(mx, my, hole) {
    const holeKey = hole ? `${hole.c0},${hole.r0},${hole.c1},${hole.r1}` : ''
    const key = `${mx}:${my}:${holeKey}`
    const cached = patternCache.get(key)
    if (cached) return cached

    const seed = (Math.imul(mx, 73856093) ^ Math.imul(my, 19349663) ^ MODULE_SALT) >>> 0
    const random = mulberry32(seed)
    const tiles = []
    // 每个模块要么全用 2×2、要么全用 3×3，避免出现细碎的小卡片
    // 中央作者卡所在的模块跟随预留区域尺寸，保证刚好铺满
    const size = hole
        ? (hole.c1 - hole.c0 >= 3 ? 3 : 2)
        : (random() < 0.38 ? 3 : 2)

    for (let r = 0; r < MODULE_UNITS; r += size) {
        for (let c = 0; c < MODULE_UNITS; c += size) {
            if (hole && c < hole.c1 && c + size > hole.c0 && r < hole.r1 && r + size > hole.r0) continue
            tiles.push({ c, r, s: size })
        }
    }

    // 拖着墙走会不断产生新模块，控制缓存大小，超出后清空（结果仍由坐标决定）
    if (patternCache.size > 400) patternCache.clear()
    patternCache.set(key, tiles)
    return tiles
}

// 渲染窗口：以绝对模块坐标描述当前需要挂载的文章卡片范围
const windowRange = ref({ minMx: 0, minMy: 0, cols: 0, rows: 0 })

// 相机偏移（非响应式，拖拽时逐帧直接写入 transform）
// 初始把世界原点放在视口中心：刚进页面时中心是作者信息
const offset = {
    x: typeof window !== 'undefined' ? -window.innerWidth / 2 : 0,
    y: typeof window !== 'undefined' ? -window.innerHeight / 2 : 0,
}
let dragMoved = false
let dragging = false
let lastX = 0
let lastY = 0

const positiveMod = (value, mod) => ((value % mod) + mod) % mod

// 渲染范围比视口多出的一圈（px），与重建步长配合保证拖动时不露白
const RENDER_MARGIN = 520
const REBUILD_STEP = 420

/* ===== 文章分配 =====
 * 文章 ≥ 5 篇时重复铺满：
 *   index = (a*cellX + b*cellY) mod 文章数
 * 系数 (a, b) 在文章变化时挑选，保证同一篇文章的格子尽量分散。
 * 文章少于 5 篇时不重复：每篇只在原点附近固定展示一张卡片。
 */
const REPEAT_THRESHOLD = 5
let deckSource = null
let deck = []
let postA = 1
let postB = 0
let uniqueSlots = new Map()
let uniqueSlotKey = ''

function gcd(a, b) {
    let x = Math.abs(a)
    let y = Math.abs(b)
    while (y) {
        const t = x % y
        x = y
        y = t
    }
    return x
}

/** 挑选一组系数：让同篇卡片的重复点尽量分布在远处（≥ 5 张卡片） */
function pickPostCoefficients(total) {
    if (total < 2) {
        postA = 1
        postB = 0
        return
    }
    const limit = Math.min(total - 1, 60)
    const radius = 8
    let best = null
    for (let a = 1; a <= limit; a += 1) {
        for (let b = 1; b <= limit; b += 1) {
            if (gcd(gcd(a, b), total) !== 1) continue
            let minSq = Number.POSITIVE_INFINITY
            for (let dx = -radius; dx <= radius; dx += 1) {
                for (let dy = -radius; dy <= radius; dy += 1) {
                    if (!dx && !dy) continue
                    if ((a * dx + b * dy) % total !== 0) continue
                    const distance = dx * dx + dy * dy
                    if (distance < minSq) minSq = distance
                }
            }
            if (minSq === Number.POSITIVE_INFINITY) minSq = Number.MAX_SAFE_INTEGER
            if (!best || minSq > best.minSq) best = { a, b, minSq }
        }
    }
    if (best) {
        postA = best.a
        postB = best.b
    }
}

function ensureDeck() {
    const list = posts.value
    if (deckSource === list && deck.length === list.length) return
    deckSource = list
    deck = Array.from({ length: list.length }, (_, index) => index)
    for (let i = deck.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1))
        const temp = deck[i]
        deck[i] = deck[j]
        deck[j] = temp
    }
    pickPostCoefficients(deck.length)
    // 文章集合变化后重新为每篇挑选唯一展示位置
    uniqueSlotKey = ''
}

/** 文章少于 REPEAT_THRESHOLD 篇时不重复：在原点附近为每篇各固定一张卡片 */
function ensureUniqueSlots() {
    const total = deck.length
    const key = `${total}:${authorCells.value}`
    if (uniqueSlotKey === key) return
    uniqueSlotKey = key
    uniqueSlots = new Map()
    if (!total || total >= REPEAT_THRESHOLD) return

    let slot = 0
    for (let ring = 0; ring <= 3 && slot < total; ring += 1) {
        for (let my = -ring; my <= ring && slot < total; my += 1) {
            for (let mx = -ring; mx <= ring && slot < total; mx += 1) {
                if (Math.max(Math.abs(mx), Math.abs(my)) !== ring) continue
                const packed = packModulePattern(mx, my, moduleHole(mx, my))
                for (const tile of packed) {
                    if (slot >= total) break
                    const cx = mx * MODULE_UNITS + tile.c
                    const cy = my * MODULE_UNITS + tile.r
                    uniqueSlots.set(`${cx},${cy}`, deck[slot])
                    slot += 1
                }
            }
        }
    }
}

function postIndexFor(cellX, cellY) {
    const total = deck.length
    if (!total) return 0
    return deck[positiveMod(postA * cellX + postB * cellY, total)]
}

/** 作者信息卡在某个模块内占用的格子范围（模块内局部坐标，无交集时返回 null） */
function moduleHole(mx, my) {
    const half = authorCells.value / 2
    const c0 = Math.max(0, -half - mx * MODULE_UNITS)
    const r0 = Math.max(0, -half - my * MODULE_UNITS)
    const c1 = Math.min(MODULE_UNITS, half - mx * MODULE_UNITS)
    const r1 = Math.min(MODULE_UNITS, half - my * MODULE_UNITS)
    if (c1 <= c0 || r1 <= r0) return null
    return { c0, r0, c1, r1 }
}

/* ===== 当前挂载的文章卡片 ===== */
// 按格子 key 生成稳定的伪随机参数，让卡片出现时以随机延迟 / 时长 / 初始缩放渐显
function tileFadeVars(key) {
    let hash = 2166136261
    for (let i = 0; i < key.length; i += 1) {
        hash ^= key.charCodeAt(i)
        hash = Math.imul(hash, 16777619)
    }
    const ratio = (hash >>> 0) / 4294967295
    return {
        fadeDelay: `${(ratio * 0.42).toFixed(3)}s`,
        fadeDuration: `${(0.38 + ((ratio * 5.3) % 1) * 0.28).toFixed(3)}s`,
        fadeScale: (0.9 + ((ratio * 11.7) % 1) * 0.07).toFixed(3),
    }
}

const tiles = computed(() => {
    const { minMx, minMy, cols, rows } = windowRange.value
    const size = unit.value
    const mod = moduleSize.value
    ensureDeck()
    ensureUniqueSlots()
    const total = posts.value.length
    const repeat = total >= REPEAT_THRESHOLD
    const list = []
    if (!total || !cols || !rows) return list

    for (let my = minMy; my < minMy + rows; my += 1) {
        for (let mx = minMx; mx < minMx + cols; mx += 1) {
            packModulePattern(mx, my, moduleHole(mx, my)).forEach((tile, order) => {
                const cellX = mx * MODULE_UNITS + tile.c
                const cellY = my * MODULE_UNITS + tile.r
                // 少于 5 篇时只展示唯一位置上的卡片，其余格子留空
                const index = repeat ? postIndexFor(cellX, cellY) : uniqueSlots.get(`${cellX},${cellY}`)
                if (index === undefined) return
                const post = posts.value[index]
                if (!post) return
                const key = `${mx}:${my}:${order}`
                list.push({
                    key,
                    mx,
                    my,
                    s: tile.s,
                    x: mx * mod + tile.c * size,
                    y: my * mod + tile.r * size,
                    edge: tile.s * size - 2,
                    post,
                    order: postOrder.value.get(post.id) || index + 1,
                    ...tileFadeVars(key),
                })
            })
        }
    }
    // 只挂载与视口（含缓冲）相交的卡片，控制 DOM 数量
    const left = offset.x - RENDER_MARGIN
    const top = offset.y - RENDER_MARGIN
    const right = offset.x + view.value.w + RENDER_MARGIN
    const bottom = offset.y + view.value.h + RENDER_MARGIN
    return list.filter(tile =>
        !(tile.x > right || tile.y > bottom || tile.x + tile.edge < left || tile.y + tile.edge < top)
    )
})

/* ===== 相机 ===== */
const wallEl = ref(null)

function applyTransform() {
    if (wallEl.value) {
        wallEl.value.style.transform = `translate3d(${-offset.x}px, ${-offset.y}px, 0)`
    }
}

/** 相机移动超过步长时按当前视口 + 缓冲重建挂载范围 */
let builtX = Number.NaN
let builtY = Number.NaN

function syncWindow(force = false) {
    if (
        !force &&
        Math.abs(offset.x - builtX) < REBUILD_STEP &&
        Math.abs(offset.y - builtY) < REBUILD_STEP
    ) {
        return
    }
    builtX = offset.x
    builtY = offset.y
    const size = moduleSize.value
    const minMx = Math.floor((offset.x - RENDER_MARGIN) / size)
    const maxMx = Math.floor((offset.x + view.value.w + RENDER_MARGIN) / size)
    const minMy = Math.floor((offset.y - RENDER_MARGIN) / size)
    const maxMy = Math.floor((offset.y + view.value.h + RENDER_MARGIN) / size)
    windowRange.value = {
        minMx,
        minMy,
        cols: maxMx - minMx + 1,
        rows: maxMy - minMy + 1,
    }
}

/* ===== 拖拽（指针位置按帧合并，避免高频 pointermove 触发重渲染） ===== */
const draggingState = ref(false)
let moveFrame = null
let pendingX = 0
let pendingY = 0

function applyDrag() {
    moveFrame = null
    if (!dragging) return
    const dx = pendingX - lastX
    const dy = pendingY - lastY
    lastX = pendingX
    lastY = pendingY
    if (Math.abs(dx) + Math.abs(dy) > 8) {
        dragMoved = true
        draggingState.value = true
    }
    offset.x -= dx
    offset.y -= dy
    applyTransform()
    syncWindow()
}

function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    dragging = true
    dragMoved = false
    lastX = event.clientX
    lastY = event.clientY
    pendingX = lastX
    pendingY = lastY
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
}

function onPointerMove(event) {
    if (!dragging) return
    pendingX = event.clientX
    pendingY = event.clientY
    if (moveFrame === null) moveFrame = requestAnimationFrame(applyDrag)
}

function onPointerUp() {
    if (moveFrame !== null) {
        cancelAnimationFrame(moveFrame)
        moveFrame = null
        applyDrag()
    }
    dragging = false
    draggingState.value = false
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
}

/* ===== 点击卡片：进入文章详情（拖拽后的点击忽略） ===== */
function onTileClick(tile) {
    if (dragMoved) {
        dragMoved = false
        return
    }
    router.push(postLink(tile.post))
}

/* ===== 作者信息卡：嵌入墙面中央的格子区域，进入页面即居中展示 ===== */
const authorRect = computed(() => {
    const half = authorCells.value / 2
    return {
        x: -half * unit.value,
        y: -half * unit.value,
        size: authorCells.value * unit.value - 2,
    }
})

/* ===== 浏览器标题 ===== */
watchEffect(() => {
    if (typeof document !== 'undefined') {
        document.title = `${t('blog.title')} · ${t('website.name')}`
    }
})

onBeforeUnmount(() => {
    if (typeof document !== 'undefined') document.title = t('website.title')
})

/* ===== 视口变化 ===== */
function onResize() {
    const prev = view.value
    view.value = { w: window.innerWidth, h: window.innerHeight }
    // 保持视口中心对应的世界坐标不变
    offset.x += (prev.w - view.value.w) / 2
    offset.y += (prev.h - view.value.h) / 2
    applyTransform()
    syncWindow(true)
}

onMounted(() => {
    applyTransform()
    syncWindow(true)
    window.addEventListener('resize', onResize)
    // 进入博客页时才加载后端文章（期间显示顶部加载提示）
    loadBlogPosts()
})

onBeforeUnmount(() => {
    onPointerUp()
    window.removeEventListener('resize', onResize)
})
</script>

<template>
    <div class="blog_wall_page" :class="{ is_dragging: draggingState }" @pointerdown="onPointerDown"
        @dragstart.prevent>
        <!-- 搜索框：固定悬浮在墙面上方，不参与拖拽；输入时给出自动补全提示 -->
        <div class="blog_search" role="search" @pointerdown.stop
            @focusin="searchFocused = true" @focusout="onSearchFocusOut">
            <div class="blog_search_bar">
                <svg class="blog_search_icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    stroke-width="2" stroke-linecap="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="7"></circle>
                    <path d="m20 20-3.5-3.5"></path>
                </svg>
                <input v-model="searchQuery" type="search" class="blog_search_input"
                    :placeholder="$t('blog.searchPlaceholder')" :aria-label="$t('blog.searchPlaceholder')"
                    autocomplete="off" role="combobox" :aria-expanded="showSuggestions"
                    aria-controls="blog_search_suggest" aria-autocomplete="list"
                    @input="onSearchInput" @keydown.down.prevent="moveSuggestion(1)"
                    @keydown.up.prevent="moveSuggestion(-1)" @keydown.enter.prevent="goActiveSuggestion"
                    @keydown.esc.prevent="closeSearch">
                <button v-if="searchQuery" type="button" class="blog_search_clear"
                    :aria-label="$t('blog.clearSearch')" @click="closeSearch">
                    ×
                </button>
            </div>

            <Transition name="blog_fade">
                <ul v-if="showSuggestions" id="blog_search_suggest" class="blog_search_suggest" role="listbox">
                    <li v-for="(item, index) in suggestionViews" :key="item.id">
                        <button type="button" role="option" :aria-selected="index === activeSuggestion"
                            :class="['blog_search_suggest_item', { is_active: index === activeSuggestion }]"
                            @pointerdown.prevent @click="openSuggestion(item.post)"
                            @mouseenter="activeSuggestion = index">
                            <span class="blog_search_suggest_row">
                                <span class="blog_search_suggest_title">
                                    <template v-for="(part, partIndex) in item.titleParts" :key="'t-' + partIndex">
                                        <mark v-if="part.hit" class="blog_search_mark">{{ part.text }}</mark>
                                        <template v-else>{{ part.text }}</template>
                                    </template>
                                </span>
                                <span class="blog_search_suggest_meta">
                                    <span v-if="item.post.date">{{ formatDate(item.post.date) }}</span>
                                    <span v-if="item.post.category">{{ item.post.category }}</span>
                                </span>
                            </span>
                            <span v-if="item.match" class="blog_search_suggest_match">
                                <span class="blog_search_suggest_label">{{ item.match.label }}</span>
                                <template v-for="(part, partIndex) in item.match.parts" :key="'m-' + partIndex">
                                    <mark v-if="part.hit" class="blog_search_mark">{{ part.text }}</mark>
                                    <template v-else>{{ part.text }}</template>
                                </template>
                            </span>
                        </button>
                    </li>
                </ul>
            </Transition>
        </div>

        <!-- 无限墙面：文章卡片按绝对格子坐标摆放，容器整体平移 -->
        <div ref="wallEl" class="blog_wall_plane">
            <button v-for="tile in tiles" :key="tile.key" type="button"
                :class="['blog_tile', { is_large: tile.s >= 3 }]"
                :style="{
                    left: `${tile.x}px`, top: `${tile.y}px`, width: `${tile.edge}px`, height: `${tile.edge}px`,
                    '--tile-in-delay': tile.fadeDelay, '--tile-in-duration': tile.fadeDuration, '--tile-in-scale': tile.fadeScale,
                }"
                :aria-label="resolveText(tile.post, 'title')" draggable="false"
                @click="onTileClick(tile)">
                <img v-if="tile.post.cover" class="blog_tile_cover" :src="tile.post.cover" alt=""
                    loading="lazy" decoding="async" draggable="false">
                <span class="blog_tile_index" aria-hidden="true">
                    {{ String(tile.order).padStart(2, '0') }}
                </span>
                <span class="blog_tile_body">
                    <span class="blog_tile_meta">
                        <span>{{ formatDate(tile.post.date) }}</span>
                        <span v-if="tile.post.category">{{ tile.post.category }}</span>
                    </span>
                    <span class="blog_tile_title">{{ resolveText(tile.post, 'title') }}</span>
                    <span v-if="tile.s >= 2" class="blog_tile_excerpt">
                        {{ resolveText(tile.post, 'excerpt') }}
                    </span>
                    <span v-if="tile.s >= 3" class="blog_tile_footer">
                        <span class="blog_tile_tags">
                            <span v-for="tag in tagsOf(tile.post)" :key="tag" class="blog_tile_tag">{{ tag }}</span>
                        </span>
                        <span class="blog_tile_more">
                            {{ $t('blog.readingTime', { count: readingTime(tile.post) }) }}
                            <span aria-hidden="true">→</span>
                        </span>
                    </span>
                </span>
            </button>

            <!-- 作者信息：占据墙面中央的格子区域，随墙面一起拖动 -->
            <div class="blog_author" :style="{
                width: `${authorRect.size}px`,
                height: `${authorRect.size}px`,
                left: `${authorRect.x}px`,
                top: `${authorRect.y}px`,
            }">
                <img class="blog_author_cover" :src="bannerImage" alt="" draggable="false">
                <!-- 排版沿用首页个人资料卡：头像 / 站名 / 标语 / 简介 / 版权与文章数 -->
                <div class="blog_author_body">
                    <img class="blog_author_avatar" :src="assets.avatar" alt="Logo" draggable="false">
                    <h1 class="blog_author_title">{{ $t('website.name') }}</h1>
                    <p class="blog_author_slogan">{{ $t('website.slogan') }}</p>
                    <p class="blog_author_intro">{{ $t('blog.intro') }}</p>
                    <div class="blog_author_footer">
                        <span>{{ $t('website.copyright', { year: currentYear }) }}</span>
                        <span>{{ $t('blog.posts', { count: allPosts.length }) }}</span>
                        <a class="blog_author_feed" :href="feedUrl" target="_blank" rel="noopener noreferrer"
                            @pointerdown.stop>
                            <svg class="blog_feed_icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                                stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                                <path d="M5 11.2a7.8 7.8 0 0 1 7.8 7.8" />
                                <path d="M5 4.8a14.2 14.2 0 0 1 14.2 14.2" />
                                <circle cx="5.4" cy="18.6" r="1.5" fill="currentColor" stroke="none" />
                            </svg>
                            <span>{{ $t('blog.subscribe') }} RSS</span>
                        </a>
                    </div>
                </div>
            </div>
        </div>

        <Transition name="blog_fade">
            <p v-if="emptyText" class="blog_state">{{ emptyText }}</p>
        </Transition>
    </div>
</template>

<style scoped>
/* 全窗口墙面：固定铺满视口，位于导航栏（z-index 1000）之下 */
.blog_wall_page {
    position: fixed;
    inset: 0;
    z-index: 1;
    overflow: hidden;
    background-color: var(--theme-color-3);
    touch-action: none;
    user-select: none;
    cursor: grab;
}

.blog_wall_page.is_dragging {
    cursor: grabbing;
}

.blog_wall_plane {
    position: absolute;
    top: 0;
    left: 0;
    will-change: transform;
}

/* ===== 搜索框：固定悬浮在墙面上方，沿用站内浅色卡片样式 ===== */
.blog_search {
    position: fixed;
    top: 24px;
    left: 50%;
    z-index: 3;
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: min(320px, calc(100vw - 36px));
    transform: translateX(-50%);
    touch-action: auto;
    cursor: default;
}

/* 毛玻璃拟态：半透明白底 + 模糊 + 2px 透明白描边 + 柔和投影 */
.blog_search_bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 9px 12px;
    background-color: rgba(255, 255, 255, 0.55);
    border: 2px solid rgba(255, 255, 255, 0.65);
    border-radius: var(--border-radius);
    box-shadow:
        0 8px 24px rgba(71, 68, 64, 0.12),
        inset 0 1px 0 rgba(255, 255, 255, 0.85);
    -webkit-backdrop-filter: blur(14px) saturate(1.25);
    backdrop-filter: blur(14px) saturate(1.25);
    transition:
        background-color 0.3s var(--ease-out),
        border-color 0.3s var(--ease-out),
        box-shadow 0.3s var(--ease-out);
}

/* 悬停 / 聚焦时略微提亮并切换主题色描边 */
.blog_search_bar:hover,
.blog_search_bar:focus-within {
    background-color: rgba(255, 255, 255, 0.75);
    border-color: color-mix(in srgb, var(--theme-color) 45%, transparent);
    box-shadow:
        0 10px 30px rgba(71, 68, 64, 0.16),
        inset 0 1px 0 rgba(255, 255, 255, 0.95);
}

.blog_search_icon {
    flex-shrink: 0;
    width: 16px;
    height: 16px;
    color: #9a9a9a;
    pointer-events: none;
}

.blog_search_input,
.blog_search_input:hover,
.blog_search_input:focus {
    flex: 1;
    min-width: 0;
    padding: 0;
    font-family: inherit;
    font-size: 13px;
    line-height: 1.4;
    color: var(--text-color);
    background-color: transparent;
    border: 0 !important;
    border-radius: 0;
    box-shadow: none !important;
    outline: none;
    appearance: none;
    -webkit-appearance: none;
    user-select: text;
}

.blog_search_input::placeholder {
    color: #9a9a9a;
}

.blog_search_input::-webkit-search-cancel-button {
    display: none;
}

.blog_search_clear {
    flex-shrink: 0;
    width: 20px;
    height: 20px;
    padding: 0;
    font-family: inherit;
    font-size: 16px;
    line-height: 1;
    color: #9a9a9a;
    background-color: transparent;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    transition: var(--transition-base);
}

.blog_search_clear:hover,
.blog_search_clear:focus-visible {
    color: var(--theme-color);
    background-color: var(--theme-color-2);
    outline: none;
}

/* 自动补全提示面板：与搜索框同一套毛玻璃拟态 */
.blog_search_suggest {
    padding: 6px;
    overflow: hidden;
    list-style: none;
    background-color: rgba(255, 255, 255, 0.68);
    border: 2px solid rgba(255, 255, 255, 0.6);
    border-radius: var(--border-radius);
    box-shadow: 0 10px 28px rgba(71, 68, 64, 0.12);
    -webkit-backdrop-filter: blur(14px) saturate(1.2);
    backdrop-filter: blur(14px) saturate(1.2);
}

.blog_search_suggest_item {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
    width: 100%;
    padding: 10px;
    font-family: inherit;
    text-align: left;
    color: var(--text-color);
    background-color: transparent;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    transition:
        background-color 0.3s var(--ease-out),
        color 0.3s var(--ease-out);
}

.blog_search_suggest_row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
}

.blog_search_suggest_item.is_active,
.blog_search_suggest_item:hover {
    background-color: var(--theme-color-2);
}

.blog_search_suggest_item:focus-visible {
    outline: 2px solid var(--theme-color);
    outline-offset: -2px;
}

.blog_search_suggest_title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 14px;
    line-height: 1.4;
    white-space: nowrap;
    text-overflow: ellipsis;
    transition: color 0.3s var(--ease-out);
}

.blog_search_suggest_item.is_active .blog_search_suggest_title,
.blog_search_suggest_item:hover .blog_search_suggest_title {
    color: var(--theme-color);
}

.blog_search_suggest_meta {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    font-size: 10px;
    line-height: 1.2;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #9a9a9a;
}

/* 命中位置片段：显示关键词所在文本并高亮（正文命中同样定位显示） */
.blog_search_suggest_match {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    font-size: 12px;
    line-height: 1.55;
    color: #7a7a7a;
    word-break: break-word;
}

.blog_search_suggest_label {
    display: inline-block;
    margin-right: 6px;
    padding: 0 6px;
    font-size: 10px;
    line-height: 1.6;
    color: var(--theme-color);
    background-color: var(--theme-color-2);
    border-radius: 4px;
    vertical-align: 1px;
}

.blog_search_mark {
    padding: 0 2px;
    color: var(--theme-color);
    font-weight: 600;
    background-color: color-mix(in srgb, var(--theme-color) 18%, transparent);
    border-radius: 4px;
}

/* ===== 文章卡片 ===== */
.blog_tile {
    position: absolute;
    padding: 0;
    overflow: hidden;
    font-family: inherit;
    text-align: left;
    background-color: var(--background-color);
    border: none;
    cursor: pointer;
    outline: none;
    contain: paint;
    animation: blogTileIn var(--tile-in-duration, 0.36s) var(--ease-out) var(--tile-in-delay, 0s) both;
    transition: background-color 0.3s var(--ease-out);
}

.blog_tile:hover {
    background-color: var(--theme-color-2);
}

.blog_tile:focus-visible {
    outline: 2px solid var(--theme-color);
    outline-offset: -2px;
    z-index: 2;
}

/* 新挂载的卡片在缓冲区内完成淡入，进入视口时已经稳定 */
@keyframes blogTileIn {
    from {
        opacity: 0;
        transform: scale(var(--tile-in-scale, 0.94));
    }
}

/* 文章封面：只占右下角，不铺满整张卡片 */
.blog_tile_cover {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 74%;
    height: 74%;
    object-fit: cover;
    pointer-events: none;
    user-select: none;
    -webkit-mask-image: radial-gradient(ellipse farthest-side at 100% 100%,
            #000 0%, rgba(0, 0, 0, 0.55) 46%, transparent 82%);
    mask-image: radial-gradient(ellipse farthest-side at 100% 100%,
            #000 0%, rgba(0, 0, 0, 0.55) 46%, transparent 82%);
    transition: transform 0.5s var(--ease-out);
}

.blog_tile:hover .blog_tile_cover {
    transform: scale(1.04);
}

.blog_tile_index {
    position: absolute;
    top: 10px;
    right: 12px;
    z-index: 1;
    font-family: 'Poppins SemiBold';
    font-size: 10px;
    letter-spacing: 0.12em;
    color: #b0aca6;
}

.blog_tile_body {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 6px;
    height: 100%;
    padding: 14px 16px;
}

.blog_tile_meta {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-right: 26px;
    font-size: 10px;
    line-height: 1.2;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #9a9a9a;
}

.blog_tile_title {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    font-family: 'GenSenRounded-B';
    font-size: 15px;
    font-weight: 400;
    line-height: 1.34;
    color: var(--text-color);
}

.blog_tile_excerpt {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    font-size: 12px;
    line-height: 1.65;
    color: #7a7a7a;
}

.blog_tile_footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: auto;
    padding-top: 4px;
}

.blog_tile_tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    min-width: 0;
}

.blog_tile_tag {
    padding: 3px 7px;
    font-size: 9px;
    line-height: 1;
    color: #7a7a7a;
    background-color: rgba(71, 68, 64, 0.06);
    border-radius: 999px;
}

.blog_tile_more {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    font-size: 10px;
    white-space: nowrap;
    color: var(--theme-color);
    background-color: rgba(255, 255, 255, 0.62);
    border-radius: 999px;
    -webkit-backdrop-filter: blur(2px);
    backdrop-filter: blur(2px);
}

.blog_tile_more span {
    transition: transform 0.3s var(--ease-out);
}

.blog_tile:hover .blog_tile_more span {
    transform: translateX(4px);
}

/* 3×3 大卡：标题与摘要更醒目 */
.blog_tile.is_large .blog_tile_body {
    gap: 8px;
    padding: 18px 20px;
}

.blog_tile.is_large .blog_tile_title {
    -webkit-line-clamp: 3;
    font-size: 20px;
}

.blog_tile.is_large .blog_tile_excerpt {
    -webkit-line-clamp: 3;
    font-size: 13px;
}

/* 拖拽期间关闭悬停反馈，减少逐帧开销 */
.blog_wall_page.is_dragging .blog_tile,
.blog_wall_page.is_dragging .blog_tile_cover {
    transition: none;
}

/* ===== 作者信息卡（嵌入墙面中央的格子区域，进入页面即居中） ===== */
.blog_author {
    position: absolute;
    overflow: hidden;
    background-color: var(--background-color);
    border-radius: var(--border-radius);
}

/* 封面：从右下往左上渐变，左侧信息区保持白色便于阅读 */
.blog_author_cover {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
    user-select: none;
    -webkit-mask-image: linear-gradient(to top left,
            #000 0%, rgba(0, 0, 0, 0.6) 42%, rgba(0, 0, 0, 0.15) 68%, transparent 82%);
    mask-image: linear-gradient(to top left,
            #000 0%, rgba(0, 0, 0, 0.6) 42%, rgba(0, 0, 0, 0.15) 68%, transparent 82%);
}

/* 毛玻璃：只给居中的作者信息卡加一层磨砂，让封面柔化 */
.blog_author::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 1;
    background-color: rgba(255, 255, 255, 0.3);
    -webkit-backdrop-filter: blur(10px) saturate(1.1);
    backdrop-filter: blur(10px) saturate(1.1);
    pointer-events: none;
}

/* 排版与首页个人资料卡一致：内容整体固定在卡片左下角 */
.blog_author_body {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: flex-end;
    height: 100%;
    padding: 24px 20px 20px;
    overflow: hidden;
}

.blog_author_avatar {
    box-sizing: border-box;
    width: 100px;
    height: 100px;
    padding: 12px;
    object-fit: contain;
    background-color: var(--logo-background);
    border-radius: var(--border-radius);
    user-select: none;
}

.blog_author_title {
    margin-top: 14px;
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: clamp(40px, 5vw + 8px, 56px);
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: -0.02em;
}

.blog_author_slogan {
    margin-top: 6px;
    max-width: 560px;
    font-size: 15px;
    line-height: 1.6;
    color: #7a7a7a;
}

.blog_author_intro {
    display: -webkit-box;
    max-width: 560px;
    margin-top: 6px;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    font-size: 14px;
    line-height: 1.6;
    color: #7a7a7a;
}

.blog_author_footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    margin-top: 40px;
    font-size: 12px;
    line-height: 1.6;
    color: #9a9a9a;
}

/* 订阅入口：白底纸片卡片，主岛上所有可交互链接统一用它 */
.blog_author_feed {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 5px 10px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--theme-color);
    text-decoration: none;
    background-color: var(--background-color);
    border-radius: 10px;
    transition: background-color 0.3s var(--ease-out);
}

.blog_author_feed:hover {
    background-color: var(--theme-color-2);
}

.blog_feed_icon {
    width: 12px;
    height: 12px;
    flex-shrink: 0;
}

/* ===== 空状态提示 ===== */
.blog_state {
    position: fixed;
    left: 50%;
    bottom: 120px;
    z-index: 2;
    padding: 10px 16px;
    font-size: 13px;
    color: #7a7a7a;
    background-color: var(--background-color);
    border-radius: 999px;
    transform: translateX(-50%);
    pointer-events: none;
}

.blog_fade-enter-active,
.blog_fade-leave-active {
    transition: opacity 0.24s var(--ease-out);
}

.blog_fade-enter-from,
.blog_fade-leave-to {
    opacity: 0;
}

@media screen and (max-width: 640px) {
    .blog_search {
        top: 16px;
    }

    /* 与首页资料卡移动端一致：收紧内边距与头像尺寸 */
    .blog_author_body {
        padding: 22px 16px 18px;
    }

    .blog_author_avatar {
        width: 80px;
        height: 80px;
        padding: 10px;
    }

    .blog_author_footer {
        margin-top: 28px;
    }

    /* 小屏卡片隐藏简介，避免固定尺寸卡片内内容被裁切 */
    .blog_author_intro {
        display: none;
    }

    .blog_tile.is_large .blog_tile_body {
        padding: 14px 14px;
    }

    .blog_tile.is_large .blog_tile_title {
        font-size: 17px;
    }
}
</style>
