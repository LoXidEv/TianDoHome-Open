<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import config from '@/config'
import { fetchJson } from '@/utils/api'
import { hideNotice, showNotice } from '@/utils/notice'

/**
 * 朋友圈页面（/friends）：
 * - 沿用博客页的全窗口模块化拼贴布局：卡片按 6×6 模块密铺、可无限拖拽，中心为朋友圈信息卡；
 * - 展示后台订阅的 RSS 源聚合出的最新文章，点击卡片跳转原文；
 * - 顶部悬浮来源筛选与刷新按钮；后端读取时自动刷新超过 30 分钟未更新的订阅源。
 */
const { t } = useI18n()
const assets = config.assets
const bannerImage = (config.banner && config.banner.image) || assets.homeBackground
const currentYear = new Date().getFullYear()

/* ===== 数据 ===== */
const loading = ref(false)
const error = ref('')
const sources = ref([])
const items = ref([])
const updatedAt = ref('')
const activeSourceId = ref('')
let loadedOnce = false

const visibleItems = computed(() => {
    if (!activeSourceId.value) return items.value
    return items.value.filter((item) => item.sourceId === activeSourceId.value)
})

function formatDate(value) {
    if (!value) return ''
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return String(value).slice(0, 10).replaceAll('-', '.')
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}.${month}.${day}`
}

function sourceOf(item) {
    return sources.value.find((entry) => entry.id === item.sourceId) || null
}

function sourceAvatar(item) {
    const source = sourceOf(item)
    return (source && source.avatar) || ''
}

function initialOf(name) {
    const text = String(name || '').trim()
    return text ? text.slice(0, 1).toUpperCase() : '·'
}

// 顶部加载提示归属 id：页面切换时只收起自己的提示
const NOTICE_ID = 'friends'
let noticeShown = false

async function loadFriends(showNoticeOnLoading = true) {
    if (loading.value) return
    loading.value = true
    error.value = ''
    if (showNoticeOnLoading && !noticeShown) {
        noticeShown = true
        showNotice(t('friends.loading'), { tone: 'loading', section: t('friends.title'), id: NOTICE_ID })
    }
    try {
        const data = await fetchJson('/api/friends', { auth: false }, 20000)
        sources.value = Array.isArray(data && data.sources) ? data.sources : []
        items.value = Array.isArray(data && data.items) ? data.items : []
        updatedAt.value = (data && data.updatedAt) || ''
        if (activeSourceId.value && !sources.value.some((source) => source.id === activeSourceId.value)) {
            activeSourceId.value = ''
        }
    } catch (err) {
        error.value = (err && err.message) || t('friends.loadFailed')
    } finally {
        loading.value = false
        if (noticeShown) {
            noticeShown = false
            hideNotice(NOTICE_ID)
        }
    }
}

function refresh() {
    loadFriends(true)
}

/* ===== 视口与墙面基础单位（同博客页：2×2 / 3×3 个基础格） ===== */
const view = ref({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
})
const unit = computed(() => (view.value.w < 640 ? 84 : 104))
const MODULE_UNITS = 6
const moduleSize = computed(() => unit.value * MODULE_UNITS)
// 中心信息卡占用墙面中央的整块格子（偶数格保证以世界原点为中心对齐）
const centerCells = computed(() => (view.value.w < 640 ? 4 : 6))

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
    const tilesList = []
    // 每个模块要么全用 2×2、要么全用 3×3；中心卡所在模块跟随预留区域尺寸
    const size = hole
        ? (hole.c1 - hole.c0 >= 3 ? 3 : 2)
        : (random() < 0.38 ? 3 : 2)

    for (let r = 0; r < MODULE_UNITS; r += size) {
        for (let c = 0; c < MODULE_UNITS; c += size) {
            if (hole && c < hole.c1 && c + size > hole.c0 && r < hole.r1 && r + size > hole.r0) continue
            tilesList.push({ c, r, s: size })
        }
    }

    if (patternCache.size > 400) patternCache.clear()
    patternCache.set(key, tilesList)
    return tilesList
}

// 渲染窗口：以绝对模块坐标描述当前需要挂载的文章卡片范围
const windowRange = ref({ minMx: 0, minMy: 0, cols: 0, rows: 0 })
const offset = {
    x: typeof window !== 'undefined' ? -window.innerWidth / 2 : 0,
    y: typeof window !== 'undefined' ? -window.innerHeight / 2 : 0,
}
let dragMoved = false
let dragging = false
let lastX = 0
let lastY = 0

const positiveMod = (value, mod) => ((value % mod) + mod) % mod
const RENDER_MARGIN = 520
const REBUILD_STEP = 420

/* ===== 文章分配（≥ 5 篇重复铺满，少于 5 篇只在原点附近固定展示） ===== */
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
    const list = visibleItems.value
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
    uniqueSlotKey = ''
}

function ensureUniqueSlots() {
    const total = deck.length
    const key = `${total}:${centerCells.value}`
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

/** 中心信息卡在某个模块内占用的格子范围（模块内局部坐标，无交集时返回 null） */
function moduleHole(mx, my) {
    const half = centerCells.value / 2
    const c0 = Math.max(0, -half - mx * MODULE_UNITS)
    const r0 = Math.max(0, -half - my * MODULE_UNITS)
    const c1 = Math.min(MODULE_UNITS, half - mx * MODULE_UNITS)
    const r1 = Math.min(MODULE_UNITS, half - my * MODULE_UNITS)
    if (c1 <= c0 || r1 <= r0) return null
    return { c0, r0, c1, r1 }
}

/* ===== 当前挂载的文章卡片 ===== */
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

const itemOrder = computed(() => {
    const map = new Map()
    items.value.forEach((item, index) => map.set(item.id, index + 1))
    return map
})

const tiles = computed(() => {
    const { minMx, minMy, cols, rows } = windowRange.value
    const size = unit.value
    const mod = moduleSize.value
    ensureDeck()
    ensureUniqueSlots()
    const list = visibleItems.value
    const total = list.length
    const repeat = total >= REPEAT_THRESHOLD
    const result = []
    if (!total || !cols || !rows) return result

    for (let my = minMy; my < minMy + rows; my += 1) {
        for (let mx = minMx; mx < minMx + cols; mx += 1) {
            packModulePattern(mx, my, moduleHole(mx, my)).forEach((tile, order) => {
                const cellX = mx * MODULE_UNITS + tile.c
                const cellY = my * MODULE_UNITS + tile.r
                const index = repeat ? postIndexFor(cellX, cellY) : uniqueSlots.get(`${cellX},${cellY}`)
                if (index === undefined) return
                const item = list[index]
                if (!item) return
                const key = `${mx}:${my}:${order}`
                result.push({
                    key,
                    mx,
                    my,
                    s: tile.s,
                    x: mx * mod + tile.c * size,
                    y: my * mod + tile.r * size,
                    edge: tile.s * size - 2,
                    item,
                    order: itemOrder.value.get(item.id) || index + 1,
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
    return result.filter((tile) =>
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

/* ===== 点击卡片：新窗口打开原文（拖拽后的点击忽略） ===== */
function onTileClick(tile) {
    if (dragMoved) {
        dragMoved = false
        return
    }
    const link = tile && tile.item && tile.item.link
    if (link) window.open(link, '_blank', 'noopener,noreferrer')
}

/* ===== 中心信息卡 ===== */
const centerRect = computed(() => {
    const half = centerCells.value / 2
    return {
        x: -half * unit.value,
        y: -half * unit.value,
        size: centerCells.value * unit.value - 2,
    }
})

/* ===== 空状态 / 加载提示 ===== */
const stateText = computed(() => {
    if (error.value) return error.value
    if (loading.value && !items.value.length) return t('friends.loading')
    if (!sources.value.length) return t('friends.emptySources')
    if (!visibleItems.value.length) return t('friends.empty')
    return ''
})

/* ===== 浏览器标题 ===== */
watchEffect(() => {
    if (typeof document !== 'undefined') {
        document.title = `${t('friends.title')} · ${t('website.name')}`
    }
})

onBeforeUnmount(() => {
    if (typeof document !== 'undefined') document.title = t('website.title')
})

/* ===== 视口变化 ===== */
function onResize() {
    const prev = view.value
    view.value = { w: window.innerWidth, h: window.innerHeight }
    offset.x += (prev.w - view.value.w) / 2
    offset.y += (prev.h - view.value.h) / 2
    applyTransform()
    syncWindow(true)
}

onMounted(async () => {
    applyTransform()
    syncWindow(true)
    window.addEventListener('resize', onResize)
    if (loadedOnce) return
    loadedOnce = true
    await loadFriends(true)
})

onBeforeUnmount(() => {
    onPointerUp()
    window.removeEventListener('resize', onResize)
    // 离开页面时收起本页的加载提示（请求仍在后台继续）
    if (noticeShown) {
        noticeShown = false
        hideNotice(NOTICE_ID)
    }
})
</script>

<template>
    <div class="friends_wall_page" :class="{ is_dragging: draggingState }" @pointerdown="onPointerDown"
        @dragstart.prevent>
        <!-- 顶部悬浮：来源筛选 + 刷新（不参与墙面拖拽） -->
        <div class="friends_topbar" @pointerdown.stop>
            <div class="friends_topbar_row">
                <button type="button" :class="['friends_chip', { is_active: activeSourceId === '' }]"
                    @click="activeSourceId = ''">
                    {{ $t('friends.allSources') }}
                </button>
                <button v-for="source in sources" :key="source.id" type="button"
                    :class="['friends_chip', { is_active: activeSourceId === source.id }]"
                    @click="activeSourceId = source.id">
                    <img v-if="source.avatar" class="friends_chip_avatar" :src="source.avatar" alt=""
                        loading="lazy" draggable="false">
                    <span v-else class="friends_chip_avatar is_letter">{{ initialOf(source.name) }}</span>
                    <span class="friends_chip_name">{{ source.name || $t('friends.unnamedSource') }}</span>
                </button>
                <button type="button" class="friends_refresh" :disabled="loading" @click="refresh">
                    {{ loading ? $t('friends.refreshing') : $t('friends.refresh') }}
                </button>
            </div>
        </div>

        <!-- 无限墙面：文章卡片按绝对格子坐标摆放，容器整体平移 -->
        <div ref="wallEl" class="friends_wall_plane">
            <button v-for="tile in tiles" :key="tile.key" type="button"
                :class="['friends_tile', { is_large: tile.s >= 3 }]"
                :style="{
                    left: `${tile.x}px`, top: `${tile.y}px`, width: `${tile.edge}px`, height: `${tile.edge}px`,
                    '--tile-in-delay': tile.fadeDelay, '--tile-in-duration': tile.fadeDuration, '--tile-in-scale': tile.fadeScale,
                }"
                :aria-label="tile.item.title" draggable="false"
                @click="onTileClick(tile)">
                <img v-if="tile.item.cover" class="friends_tile_cover" :src="tile.item.cover" alt=""
                    loading="lazy" decoding="async" draggable="false">
                <span class="friends_tile_index" aria-hidden="true">
                    {{ String(tile.order).padStart(2, '0') }}
                </span>
                <span class="friends_tile_body">
                    <span class="friends_tile_meta">
                        <span>{{ tile.item.sourceName }}</span>
                        <span v-if="formatDate(tile.item.publishedAt)">{{ formatDate(tile.item.publishedAt) }}</span>
                    </span>
                    <span class="friends_tile_title">{{ tile.item.title }}</span>
                    <span v-if="tile.s >= 2 && tile.item.excerpt" class="friends_tile_excerpt">
                        {{ tile.item.excerpt }}
                    </span>
                    <span v-if="tile.s >= 3" class="friends_tile_footer">
                        <span class="friends_tile_source">
                            <img v-if="sourceAvatar(tile.item)" class="friends_tile_source_avatar"
                                :src="sourceAvatar(tile.item)" alt="" draggable="false">
                            <span v-else class="friends_tile_source_avatar is_letter">
                                {{ initialOf(tile.item.sourceName) }}
                            </span>
                            <span class="friends_tile_source_name">{{ tile.item.sourceName }}</span>
                        </span>
                        <span class="friends_tile_more">
                            {{ $t('friends.readMore') }}
                            <span aria-hidden="true">→</span>
                        </span>
                    </span>
                </span>
            </button>

            <!-- 朋友圈信息卡：占据墙面中央的格子区域，随墙面一起拖动 -->
            <div class="friends_center" :style="{
                width: `${centerRect.size}px`,
                height: `${centerRect.size}px`,
                left: `${centerRect.x}px`,
                top: `${centerRect.y}px`,
            }">
                <img class="friends_center_cover" :src="bannerImage" alt="" draggable="false">
                <div class="friends_center_body">
                    <img class="friends_center_avatar" :src="assets.logo" alt="Logo" draggable="false">
                    <h1 class="friends_center_title">{{ $t('friends.title') }}</h1>
                    <p class="friends_center_slogan">{{ $t('friends.subtitle') }}</p>
                    <p class="friends_center_intro">{{ $t('friends.wallIntro') }}</p>
                    <div class="friends_center_footer">
                        <span>{{ $t('website.copyright', { year: currentYear }) }}</span>
                        <span>{{ $t('friends.sourcesCount', { count: sources.length }) }}</span>
                        <span>{{ $t('friends.itemsCount', { count: items.length }) }}</span>
                        <span v-if="updatedAt">{{ $t('friends.updatedAt', { time: formatDate(updatedAt) }) }}</span>
                    </div>
                </div>
            </div>
        </div>

        <Transition name="friends_fade">
            <p v-if="stateText" class="friends_state">{{ stateText }}</p>
        </Transition>
    </div>
</template>

<style scoped>
/* 全窗口墙面：固定铺满视口，位于导航栏（z-index 1000）之下 */
.friends_wall_page {
    position: fixed;
    inset: 0;
    z-index: 1;
    overflow: hidden;
    background-color: var(--theme-color-3);
    touch-action: none;
    user-select: none;
    cursor: grab;
}

.friends_wall_page.is_dragging {
    cursor: grabbing;
}

.friends_wall_plane {
    position: absolute;
    top: 0;
    left: 0;
    will-change: transform;
}

/* ===== 顶部悬浮：来源筛选 + 刷新 ===== */
.friends_topbar {
    position: fixed;
    top: 24px;
    left: 50%;
    z-index: 3;
    width: min(560px, calc(100vw - 36px));
    transform: translateX(-50%);
    touch-action: auto;
    cursor: default;
}

.friends_topbar_row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    overflow-x: auto;
    scrollbar-width: none;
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

.friends_topbar_row::-webkit-scrollbar {
    display: none;
}

.friends_topbar_row:hover,
.friends_topbar_row:focus-within {
    background-color: rgba(255, 255, 255, 0.75);
    border-color: color-mix(in srgb, var(--theme-color) 45%, transparent);
    box-shadow:
        0 10px 30px rgba(71, 68, 64, 0.16),
        inset 0 1px 0 rgba(255, 255, 255, 0.95);
}

.friends_chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    padding: 5px 10px;
    font-family: inherit;
    font-size: 12px;
    line-height: 1.4;
    white-space: nowrap;
    color: var(--text-color);
    background-color: transparent;
    border: none;
    border-radius: var(--border-radius);
    cursor: pointer;
    transition: var(--transition-base);
}

.friends_chip:hover {
    color: var(--theme-color);
    background-color: var(--theme-color-2);
}

.friends_chip.is_active {
    color: var(--theme-color);
    background-color: var(--theme-color-2);
}

.friends_chip_avatar {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    object-fit: cover;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    font-weight: 700;
    color: #ffffff;
    background-color: var(--theme-color);
}

.friends_chip_name {
    max-width: 110px;
    overflow: hidden;
    text-overflow: ellipsis;
}

.friends_refresh {
    flex-shrink: 0;
    margin-left: auto;
    padding: 5px 12px;
    font-family: inherit;
    font-size: 12px;
    line-height: 1.4;
    white-space: nowrap;
    color: var(--theme-color);
    background-color: rgba(255, 255, 255, 0.62);
    border: none;
    border-radius: 999px;
    cursor: pointer;
    transition: var(--transition-base);
}

.friends_refresh:hover {
    background-color: var(--theme-color-2);
}

.friends_refresh:disabled {
    color: #9a9a9a;
    cursor: default;
}

/* ===== 文章卡片 ===== */
.friends_tile {
    position: absolute;
    padding: 0;
    overflow: hidden;
    font-family: inherit;
    text-align: left;
    background-color: var(--theme-color-2);
    border: none;
    cursor: pointer;
    outline: none;
    contain: paint;
    animation: friendsTileIn var(--tile-in-duration, 0.36s) var(--ease-out) var(--tile-in-delay, 0s) both;
    transition: background-color 0.3s var(--ease-out);
}

.friends_tile:hover {
    background-color: var(--background-color);
}

.friends_tile:focus-visible {
    outline: 2px solid var(--theme-color);
    outline-offset: -2px;
    z-index: 2;
}

@keyframes friendsTileIn {
    from {
        opacity: 0;
        transform: scale(var(--tile-in-scale, 0.94));
    }
}

/* 文章封面：只占右下角，不铺满整张卡片 */
.friends_tile_cover {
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

.friends_tile:hover .friends_tile_cover {
    transform: scale(1.04);
}

.friends_tile_index {
    position: absolute;
    top: 10px;
    right: 12px;
    z-index: 1;
    font-family: 'Poppins SemiBold';
    font-size: 10px;
    letter-spacing: 0.12em;
    color: #b0aca6;
}

.friends_tile_body {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 6px;
    height: 100%;
    padding: 14px 16px;
}

.friends_tile_meta {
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

.friends_tile_title {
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

.friends_tile_excerpt {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    font-size: 12px;
    line-height: 1.65;
    color: #7a7a7a;
}

.friends_tile_footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: auto;
    padding-top: 4px;
}

.friends_tile_source {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
}

.friends_tile_source_avatar {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    object-fit: cover;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    font-weight: 700;
    color: #ffffff;
    background-color: var(--theme-color);
}

.friends_tile_source_name {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: 11px;
    color: #7a7a7a;
}

.friends_tile_more {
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

.friends_tile_more span {
    transition: transform 0.3s var(--ease-out);
}

.friends_tile:hover .friends_tile_more span {
    transform: translateX(4px);
}

/* 3×3 大卡：标题与摘要更醒目 */
.friends_tile.is_large .friends_tile_body {
    gap: 8px;
    padding: 18px 20px;
}

.friends_tile.is_large .friends_tile_title {
    -webkit-line-clamp: 3;
    font-size: 20px;
}

.friends_tile.is_large .friends_tile_excerpt {
    -webkit-line-clamp: 3;
    font-size: 13px;
}

/* 拖拽期间关闭悬停反馈，减少逐帧开销 */
.friends_wall_page.is_dragging .friends_tile,
.friends_wall_page.is_dragging .friends_tile_cover {
    transition: none;
}

/* ===== 中心信息卡（嵌入墙面中央的格子区域，进入页面即居中） ===== */
.friends_center {
    position: absolute;
    overflow: hidden;
    background-color: var(--background-color);
    border-radius: var(--border-radius);
}

.friends_center_cover {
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

.friends_center::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 1;
    background-color: rgba(255, 255, 255, 0.3);
    -webkit-backdrop-filter: blur(10px) saturate(1.1);
    backdrop-filter: blur(10px) saturate(1.1);
    pointer-events: none;
}

.friends_center_body {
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

.friends_center_avatar {
    box-sizing: border-box;
    width: 100px;
    height: 100px;
    padding: 12px;
    object-fit: contain;
    background-color: var(--logo-background);
    border-radius: var(--border-radius);
    user-select: none;
}

.friends_center_title {
    margin-top: 14px;
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: clamp(36px, 4.4vw + 8px, 52px);
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: -0.02em;
}

.friends_center_slogan {
    margin-top: 6px;
    max-width: 560px;
    font-size: 15px;
    line-height: 1.6;
    color: #7a7a7a;
}

.friends_center_intro {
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

.friends_center_footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    margin-top: 40px;
    font-size: 12px;
    line-height: 1.6;
    color: #9a9a9a;
}

/* ===== 空状态 / 加载提示 ===== */
.friends_state {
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

.friends_fade-enter-active,
.friends_fade-leave-active {
    transition: opacity 0.24s var(--ease-out);
}

.friends_fade-enter-from,
.friends_fade-leave-to {
    opacity: 0;
}

@media screen and (max-width: 640px) {
    .friends_topbar {
        top: 16px;
    }

    .friends_center_body {
        padding: 22px 16px 18px;
    }

    .friends_center_avatar {
        width: 80px;
        height: 80px;
        padding: 10px;
    }

    .friends_center_footer {
        margin-top: 28px;
    }

    /* 小屏卡片隐藏简介，避免固定尺寸卡片内内容被裁切 */
    .friends_center_intro {
        display: none;
    }

    .friends_tile.is_large .friends_tile_body {
        padding: 14px 14px;
    }

    .friends_tile.is_large .friends_tile_title {
        font-size: 17px;
    }
}
</style>
