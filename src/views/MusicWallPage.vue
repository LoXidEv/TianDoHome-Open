<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import config from '@/config'
import { hideNotice, showNotice } from '@/utils/notice'
import {
    activeLyricIndex,
    currentTrack,
    loadPlaylist,
    musicState,
    readSpectrum,
    selectTrack,
    togglePlay,
} from '@/composables/useMusicPlayer'

/**
 * 音乐页：全窗口、可无限拖拽的 Bravais 墙面。
 * - 与导航栏播放器共用 useMusicPlayer 的单音频状态：曲目、进度、播放状态与歌词联动；
 * - 封面以整屏密铺（2px 窄缝），拖拽平移时按绝对坐标复用同一张墙，不会出现尽头；
 * - 点击任意封面：墙平移到该封面居中，并播放对应曲目；再次点击当前封面切换播放 / 暂停；
 * - 加载中显示与导航栏一致的转圈提示，超时 / 失败自动重试，避免长时间卡住。
 */
const { t } = useI18n()
const assets = config.assets

const wallEl = ref(null)
// 选中卡片的锚点：所在模块 + 放大区域在模块内的格子偏移
const anchor = ref(null)
const draggingState = ref(false)

// 共享播放状态（导航栏播放器与音乐页同一份）
const tracks = computed(() => musicState.tracks)
const loading = computed(() => musicState.playlistLoading)
const loadError = computed(() => musicState.playlistError)
const currentIndex = computed(() => musicState.currentIndex)
const trackStatus = computed(() => musicState.trackStatus)
const isPlaying = computed(() => musicState.isPlaying)
const notice = computed(() => musicState.notice)

// 视口尺寸与墙面基础单位（混合大小为 1×1 / 2×2 / 3×3 个基础格）
const view = ref({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
})
const unit = computed(() => (view.value.w < 640 ? 76 : 96))
const MODULE_UNITS = 6
const moduleSize = computed(() => unit.value * MODULE_UNITS)

/* ===== 随机模块排布 =====
 * 每个 6×6 模块用模块坐标做种子随机拼贴（1×1 / 2×2 / 3×3），
 * 同一模块每次重建结果一致，不同模块互不重复，避免整墙出现复制感。
 */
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

function packModulePattern(mx, my) {
    const key = `${mx}:${my}`
    const cached = patternCache.get(key)
    if (cached) return cached

    const seed = (Math.imul(mx, 73856093) ^ Math.imul(my, 19349663) ^ MODULE_SALT) >>> 0
    const random = mulberry32(seed)
    const cells = new Array(MODULE_UNITS * MODULE_UNITS).fill(false)
    const tiles = []
    const fits = (c, r, s) => {
        if (c + s > MODULE_UNITS || r + s > MODULE_UNITS) return false
        for (let rr = r; rr < r + s; rr += 1) {
            for (let cc = c; cc < c + s; cc += 1) {
                if (cells[rr * MODULE_UNITS + cc]) return false
            }
        }
        return true
    }

    for (let r = 0; r < MODULE_UNITS; r += 1) {
        for (let c = 0; c < MODULE_UNITS; c += 1) {
            if (cells[r * MODULE_UNITS + c]) continue
            const roll = random()
            let s = 1
            if (roll < 0.16 && fits(c, r, 3)) s = 3
            else if (fits(c, r, 2)) s = 2
            for (let rr = r; rr < r + s; rr += 1) {
                for (let cc = c; cc < c + s; cc += 1) {
                    cells[rr * MODULE_UNITS + cc] = true
                }
            }
            tiles.push({ c, r, s })
        }
    }

    // 拖着墙走会不断产生新模块，控制缓存大小，超出后清空（结果仍由坐标决定）
    if (patternCache.size > 400) patternCache.clear()
    patternCache.set(key, tiles)
    return tiles
}

// 渲染窗口：以绝对模块坐标描述当前需要挂载的封面范围
const windowRange = ref({ minMx: 0, minMy: 0, cols: 0, rows: 0 })

// 相机偏移（非响应式，拖拽 / 居中动画时逐帧直接写入 transform）
const offset = { x: 0, y: 0 }
let animFrame = null
let dragMoved = false
let dragging = false
let lastX = 0
let lastY = 0

const positiveMod = (value, mod) => ((value % mod) + mod) % mod

// 渲染范围比视口多出的一圈（px），与重建步长配合保证拖动时不露白
const RENDER_MARGIN = 520
const REBUILD_STEP = 420
// 封面缩略图边长：避免墙面上挂载大量原图
const COVER_SIZE = 480
// 放大卡片使用更清晰的封面
const FOCUS_COVER_SIZE = 640
// 选中卡片占据的基础格数（4×4）
const FOCUS_CELLS = 4

// 大卡片底部频谱：条数与实时数据缓冲（数据由 Web Audio 分析器填充）
const SPECTRUM_BAR_COUNT = 16
const spectrumBuffer = Array.from({ length: SPECTRUM_BAR_COUNT }, () => 0)

function coverOf(track, size = COVER_SIZE) {
    const url = track.cover || assets.logo
    if (!url || !url.includes('music.126.net')) return url
    return url.includes('?') ? `${url}&param=${size}y${size}` : `${url}?param=${size}y${size}`
}

// 选中卡片边长：正好铺满 4×4 格，留出与其它卡片一致的 2px 缝
const focusSize = computed(() => FOCUS_CELLS * unit.value - 2)

/* ===== 曲目分配 =====
 * 按卡片所在的绝对格子坐标分配：
 *   index = (a*cellX + b*cellY) mod 曲目数
 * 系数 (a, b) 在加载时挑选，保证同一首歌的两个格子至少相隔 5 张卡片；
 * 曲目顺序再随机洗牌，整面墙看起来是随机排布。
 */

let deckSource = null
let deck = []
let songA = 1
let songB = 0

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

/** 挑选一组系数：让同曲格子的最小间距尽量大（≥ 5 张卡片） */
function pickSongCoefficients(total) {
    if (total < 2) {
        songA = 1
        songB = 0
        return
    }
    // 搜索范围：大歌单时只取前 60 个系数，避免启动耗时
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
            // 搜索范围内没有重复点，说明间距足够大
            if (minSq === Number.POSITIVE_INFINITY) minSq = Number.MAX_SAFE_INTEGER
            if (!best || minSq > best.minSq) best = { a, b, minSq }
        }
    }
    if (best) {
        songA = best.a
        songB = best.b
    }
}

function ensureDeck() {
    const list = musicState.tracks
    if (deckSource === list && deck.length === list.length) return
    deckSource = list
    deck = Array.from({ length: list.length }, (_, index) => index)
    for (let i = deck.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1))
        const temp = deck[i]
        deck[i] = deck[j]
        deck[j] = temp
    }
    pickSongCoefficients(deck.length)
}

function tileIndexFor(cellX, cellY) {
    const total = deck.length
    if (!total) return 0
    return deck[positiveMod(songA * cellX + songB * cellY, total)]
}

/** 选中卡片在墙面上的矩形（绝对坐标） */
function focusRectOf(target) {
    if (!target) return null
    return {
        x: target.mx * moduleSize.value + target.hx * unit.value + 1,
        y: target.my * moduleSize.value + target.hy * unit.value + 1,
        size: focusSize.value,
    }
}

/** 由被点击的卡片推导放大区域：对齐到偶数格，保证周围能用整齐的 2×2 铺满 */
function anchorOf(tile) {
    const max = MODULE_UNITS - FOCUS_CELLS
    const centerCol = tile.c + tile.s / 2
    const centerRow = tile.r + tile.s / 2
    const size = unit.value
    return {
        mx: tile.mx,
        my: tile.my,
        hx: centerCol >= MODULE_UNITS / 2 ? max : 0,
        hy: centerRow >= MODULE_UNITS / 2 ? max : 0,
        // 被选中卡片在墙面上的中心（用于拖拽时比较与屏幕中心的距离）
        cx: tile.mx * moduleSize.value + centerCol * size,
        cy: tile.my * moduleSize.value + centerRow * size,
        from: Math.max(0.3, Math.min(1, tile.edge / focusSize.value)),
    }
}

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

/**
 * 把一个模块铺满：先预留放大卡片的 4×4 区域，其余格子用 2×2 / 1×1 补齐，
 * 保证放大后周围卡片重新排布、互不重叠也无空隙。
 */
function fillModuleAround(mx, my, holeCol, holeTop, list) {
    const cells = new Array(MODULE_UNITS * MODULE_UNITS).fill(false)
    for (let r = holeTop; r < holeTop + FOCUS_CELLS; r += 1) {
        for (let c = holeCol; c < holeCol + FOCUS_CELLS; c += 1) {
            cells[r * MODULE_UNITS + c] = true
        }
    }
    const fits = (c, r, s) => {
        if (c + s > MODULE_UNITS || r + s > MODULE_UNITS) return false
        for (let rr = r; rr < r + s; rr += 1) {
            for (let cc = c; cc < c + s; cc += 1) {
                if (cells[rr * MODULE_UNITS + cc]) return false
            }
        }
        return true
    }
    const size = unit.value
    const mod = moduleSize.value
    let order = 0
    for (let r = 0; r < MODULE_UNITS; r += 1) {
        for (let c = 0; c < MODULE_UNITS; c += 1) {
            if (cells[r * MODULE_UNITS + c]) continue
            const s = fits(c, r, 2) ? 2 : 1
            for (let rr = r; rr < r + s; rr += 1) {
                for (let cc = c; cc < c + s; cc += 1) {
                    cells[rr * MODULE_UNITS + cc] = true
                }
            }
            const index = tileIndexFor(mx * MODULE_UNITS + c, my * MODULE_UNITS + r)
            const track = tracks.value[index]
            const key = `${mx}:${my}:f${order}`
            list.push({
                key,
                mx,
                my,
                c,
                r,
                s,
                x: mx * mod + c * size,
                y: my * mod + r * size,
                edge: s * size - 2,
                index,
                track,
                cover: coverOf(track),
                ...tileFadeVars(key),
            })
            order += 1
        }
    }
}

const tiles = computed(() => {
    const { minMx, minMy, cols, rows } = windowRange.value
    const size = unit.value
    const mod = moduleSize.value
    ensureDeck()
    const total = tracks.value.length
    const list = []
    if (!total || !cols || !rows) return list
    // 没有正在展示的曲目时不挖空（避免歌单被清空后留下空格）
    const current = currentTrack.value ? anchor.value : null
    for (let my = minMy; my < minMy + rows; my += 1) {
        for (let mx = minMx; mx < minMx + cols; mx += 1) {
            // 选中卡片所在模块：按 4×4 挖空后重新铺排
            if (current && current.mx === mx && current.my === my) {
                fillModuleAround(mx, my, current.hx, current.hy, list)
                continue
            }
            packModulePattern(mx, my).forEach((tile, order) => {
                const index = tileIndexFor(mx * MODULE_UNITS + tile.c, my * MODULE_UNITS + tile.r)
                const key = `${mx}:${my}:${order}`
                list.push({
                    key,
                    mx,
                    my,
                    c: tile.c,
                    r: tile.r,
                    s: tile.s,
                    x: mx * mod + tile.c * size,
                    y: my * mod + tile.r * size,
                    edge: tile.s * size - 2,
                    index,
                    track: tracks.value[index],
                    cover: coverOf(tracks.value[index]),
                    ...tileFadeVars(key),
                })
            })
        }
    }
    // 只挂载与视口（含缓冲）相交的封面，控制 DOM 数量
    const left = offset.x - RENDER_MARGIN
    const top = offset.y - RENDER_MARGIN
    const right = offset.x + view.value.w + RENDER_MARGIN
    const bottom = offset.y + view.value.h + RENDER_MARGIN
    return list.filter(tile =>
        !(tile.x > right || tile.y > bottom || tile.x + tile.edge < left || tile.y + tile.edge < top)
    )
})

/* ===== 相机 ===== */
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

function cancelAnimation() {
    if (animFrame !== null) {
        cancelAnimationFrame(animFrame)
        animFrame = null
    }
}

/** 居中动画：把相机缓动到目标偏移 */
function animateTo(x, y) {
    cancelAnimation()
    const startX = offset.x
    const startY = offset.y
    const startAt = performance.now()
    const duration = 620
    const step = (now) => {
        const progress = Math.min(1, (now - startAt) / duration)
        const eased = 1 - Math.pow(1 - progress, 3)
        offset.x = startX + (x - startX) * eased
        offset.y = startY + (y - startY) * eased
        applyTransform()
        syncWindow()
        if (progress < 1) {
            animFrame = requestAnimationFrame(step)
        } else {
            animFrame = null
        }
    }
    animFrame = requestAnimationFrame(step)
}

/* ===== 拖拽（指针位置按帧合并，避免高频 pointermove 触发重渲染） ===== */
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
    followNearestPlaying()
}

function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    cancelAnimation()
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
    const moved = dragMoved
    dragging = false
    draggingState.value = false
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
    // 拖动后放大卡片可能已移出视口，重新选一张离屏幕中心最近的同曲封面
    if (moved && !anchorVisible()) syncAnchorFromView()
}

/* ===== 点击封面：重新铺排周围卡片、居中并播放 ===== */
function onTileClick(tile) {
    if (dragMoved) {
        dragMoved = false
        return
    }
    const next = anchorOf(tile)
    anchor.value = next
    const rect = focusRectOf(next)
    animateTo(
        rect.x + rect.size / 2 - view.value.w / 2,
        rect.y + rect.size / 2 - view.value.h / 2
    )
    if (tile.index === currentIndex.value && trackStatus.value === 'ready') {
        togglePlay()
    } else {
        selectTrack(tile.index, true)
    }
}

// 点击放大卡片：播放 / 暂停当前曲目（拖动墙面后的点击忽略）
function onFocusClick() {
    if (dragMoved) {
        dragMoved = false
        return
    }
    if (trackStatus.value === 'ready') togglePlay()
}

/* ===== 与导航栏播放器联动：把放大卡片放到离屏幕中心最近的同曲封面上 ===== */
function nearestNormalTile(index) {
    const { minMx, minMy, cols, rows } = windowRange.value
    const size = unit.value
    const mod = moduleSize.value
    ensureDeck()
    const total = tracks.value.length
    if (!total || !cols || !rows) return null
    const centerX = offset.x + view.value.w / 2
    const centerY = offset.y + view.value.h / 2
    let best = null
    let bestDistance = Number.POSITIVE_INFINITY
    for (let my = minMy; my < minMy + rows; my += 1) {
        for (let mx = minMx; mx < minMx + cols; mx += 1) {
            packModulePattern(mx, my).forEach(tile => {
                if (tileIndexFor(mx * MODULE_UNITS + tile.c, my * MODULE_UNITS + tile.r) !== index) return
                const x = mx * mod + tile.c * size
                const y = my * mod + tile.r * size
                const edge = tile.s * size - 2
                const dx = x + edge / 2 - centerX
                const dy = y + edge / 2 - centerY
                const distance = dx * dx + dy * dy
                if (distance < bestDistance) {
                    bestDistance = distance
                    best = { mx, my, c: tile.c, r: tile.r, s: tile.s, edge }
                }
            })
        }
    }
    return best
}

function syncAnchorFromView() {
    const index = currentIndex.value
    if (index < 0 || trackStatus.value === 'idle') {
        anchor.value = null
        return
    }
    const tile = nearestNormalTile(index)
    if (tile) anchor.value = anchorOf(tile)
}

/** 放大卡片是否仍在视口内 */
function anchorVisible() {
    const rect = focusRectOf(anchor.value)
    if (!rect) return false
    return (
        rect.x + rect.size > offset.x &&
        rect.x < offset.x + view.value.w &&
        rect.y + rect.size > offset.y &&
        rect.y < offset.y + view.value.h
    )
}

/** 该曲目的卡片（含重复出现的）是否处于播放态 */
function isPlayingTile(index) {
    return trackStatus.value !== 'idle' && index === currentIndex.value
}

/** 拖拽时跟随：把放大卡片移到离屏幕中心最近的同曲卡片上 */
function followNearestPlaying() {
    const current = anchor.value
    if (!current) return
    const index = currentIndex.value
    if (index < 0 || trackStatus.value === 'idle') return
    const candidate = nearestNormalTile(index)
    if (!candidate) return
    const size = unit.value
    const cx = candidate.mx * moduleSize.value + (candidate.c + candidate.s / 2) * size
    const cy = candidate.my * moduleSize.value + (candidate.r + candidate.s / 2) * size
    const centerX = offset.x + view.value.w / 2
    const centerY = offset.y + view.value.h / 2
    const distance = (cx - centerX) ** 2 + (cy - centerY) ** 2
    const currentDistance = (current.cx - centerX) ** 2 + (current.cy - centerY) ** 2
    // 只有明显更近才切换，避免在两张同曲卡片之间来回抖动
    if (distance < currentDistance - 100) {
        anchor.value = anchorOf(candidate)
    }
}

// 开始播放（包括从导航栏开始）且还没有放大卡片时，自动选一张最近的同曲封面
watch([tracks, currentIndex, trackStatus], () => {
    if (!anchor.value) syncAnchorFromView()
})

/* ===== 歌词：围绕当前行展示 5 行，随播放自动切换，无需滚动容器 ===== */
const lyricWindow = computed(() => {
    const lines = musicState.lyricLines
    if (!lines.length) return []
    const index = activeLyricIndex.value
    const start = Math.max(0, (index < 0 ? 0 : index) - 2)
    return lines.slice(start, start + 5).map((line, offset) => ({
        text: line.text,
        active: start + offset === index,
    }))
})

// 选中卡片：占据 4×4 格并显示歌词，周围卡片由 tiles 重新铺排
const focusCard = computed(() => {
    const rect = focusRectOf(anchor.value)
    if (!rect || !currentTrack.value) return null
    return {
        key: `${anchor.value.mx}:${anchor.value.my}`,
        x: rect.x,
        y: rect.y,
        size: rect.size,
        from: anchor.value.from,
        track: currentTrack.value,
        cover: coverOf(currentTrack.value, FOCUS_COVER_SIZE),
    }
})

/* ===== 大卡片底部频谱：读取真实音频数据，逐帧写入 transform ===== */
const focusSpectrumEl = ref(null)
let spectrumFrame = null
let spectrumPaintAt = 0

function paintSpectrum() {
    const el = focusSpectrumEl.value
    if (!el) return
    const bars = el.children
    for (let i = 0; i < bars.length; i += 1) {
        const value = Math.max(0.06, spectrumBuffer[i] || 0)
        bars[i].style.transform = `scaleY(${value.toFixed(3)})`
    }
}

function resetSpectrum() {
    const el = focusSpectrumEl.value
    if (!el) return
    for (const bar of el.children) bar.style.transform = 'scaleY(0.06)'
}

function tickSpectrum(now) {
    spectrumFrame = null
    if (!focusSpectrumEl.value || !isPlaying.value || trackStatus.value !== 'ready') return
    // 约 30fps 更新，降低单卡片的样式写入频率
    if (now - spectrumPaintAt >= 33) {
        spectrumPaintAt = now
        readSpectrum(spectrumBuffer)
        paintSpectrum()
    }
    spectrumFrame = requestAnimationFrame(tickSpectrum)
}

function stopSpectrum() {
    if (spectrumFrame !== null) {
        cancelAnimationFrame(spectrumFrame)
        spectrumFrame = null
    }
    resetSpectrum()
}

// 只有大卡片存在且真正在播放时才读取频谱；暂停 / 加载中立即停止
watch([isPlaying, trackStatus, focusCard], () => {
    if (isPlaying.value && trackStatus.value === 'ready' && focusCard.value) {
        if (spectrumFrame === null) spectrumFrame = requestAnimationFrame(tickSpectrum)
    } else {
        stopSpectrum()
    }
}, { flush: 'post', immediate: true })

/* ===== 视口变化 ===== */
function onResize() {
    view.value = { w: window.innerWidth, h: window.innerHeight }
    applyTransform()
    syncWindow(true)
    if (!anchor.value) syncAnchorFromView()
}

/* ===== 歌单加载中的顶部面包屑提示：页面照常切换与展示，只在顶部提示正在请求数据 ===== */
const NOTICE_ID = 'music-playlist'
let noticeShown = false

function syncPlaylistNotice() {
    const pending = musicState.playlistLoading && !musicState.playlist
    if (pending && !noticeShown) {
        noticeShown = true
        showNotice(t('music.loadingPlaylist'), {
            tone: 'loading',
            section: t('title.music'),
            id: NOTICE_ID,
        })
    } else if (!pending && noticeShown) {
        noticeShown = false
        hideNotice(NOTICE_ID)
    }
}

watch(() => musicState.playlistLoading, syncPlaylistNotice)

onMounted(() => {
    applyTransform()
    syncWindow(true)
    syncAnchorFromView()
    window.addEventListener('resize', onResize)
    // 已由导航栏加载过则直接复用；未加载时请求歌单
    loadPlaylist()
    syncPlaylistNotice()
})

onBeforeUnmount(() => {
    cancelAnimation()
    stopSpectrum()
    onPointerUp()
    window.removeEventListener('resize', onResize)
    if (noticeShown) {
        noticeShown = false
        hideNotice(NOTICE_ID)
    }
})
</script>

<template>
    <div class="wall_page" :class="{ is_dragging: draggingState }" @pointerdown="onPointerDown"
        @dragstart.prevent>
        <!-- 无限墙面：封面按绝对格子坐标摆放，容器整体平移 -->
        <div ref="wallEl" class="wall_plane">
            <button v-for="tile in tiles" :key="tile.key" type="button"
                :class="['wall_tile', { is_playing: isPlayingTile(tile.index), is_paused: isPlayingTile(tile.index) && !isPlaying }]"
                :style="{
                    left: `${tile.x}px`, top: `${tile.y}px`, width: `${tile.edge}px`, height: `${tile.edge}px`,
                    '--tile-in-delay': tile.fadeDelay, '--tile-in-duration': tile.fadeDuration, '--tile-in-scale': tile.fadeScale,
                }"
                :aria-label="`${tile.track.title} - ${tile.track.artist}`" draggable="false"
                @click="onTileClick(tile)">
                <img :src="tile.cover" :alt="tile.track.title" loading="eager"
                    decoding="async" draggable="false">
                <span class="wall_tile_info">
                    <span class="wall_tile_title">{{ tile.track.title }}</span>
                    <span class="wall_tile_artist">{{ tile.track.artist || $t('music.unknownArtist') }}</span>
                </span>
                <!-- 正在播放的曲目：所有同曲卡片都覆盖一层播放中提示 -->
                <span v-if="isPlayingTile(tile.index)" class="wall_tile_playing"
                    :class="{ is_paused: !isPlaying }" aria-hidden="true">
                    <span v-if="trackStatus === 'ready'" class="wall_playing_hint">
                        {{ isPlaying ? $t('music.tapAgainToPause') : $t('music.tapAgainToPlay') }}
                    </span>
                    <span class="wall_playing_eq">
                        <i></i><i></i><i></i>
                    </span>
                    <span class="wall_playing_text">
                        {{ trackStatus === 'loading' ? $t('music.loadingTrack') : (isPlaying ? $t('music.nowPlaying') : $t('music.paused')) }}
                    </span>
                </span>
            </button>

            <!-- 选中卡片：占据 4×4 格，歌词直接显示在卡片上，周围卡片已重新铺排 -->
            <Transition name="wall_focus">
                <div v-if="focusCard" :key="focusCard.key" class="wall_focus"
                    :class="{ is_dragging: draggingState, is_playing: isPlaying, is_paused: !isPlaying }"
                    :style="{ left: `${focusCard.x}px`, top: `${focusCard.y}px`, width: `${focusCard.size}px`, height: `${focusCard.size}px`, '--focus-from': focusCard.from }"
                    @click="onFocusClick">
                    <img :src="focusCard.cover" :alt="focusCard.track.title" class="wall_focus_cover"
                        decoding="async" draggable="false">
                    <span class="wall_focus_shade" aria-hidden="true"></span>
                    <!-- 底部真实音频频谱：从右往左渐隐 -->
                    <span ref="focusSpectrumEl" class="wall_focus_spectrum" aria-hidden="true">
                        <i v-for="barIndex in SPECTRUM_BAR_COUNT" :key="barIndex"></i>
                    </span>
                    <div class="wall_focus_head">
                        <span class="wall_focus_title">{{ focusCard.track.title }}</span>
                        <span class="wall_focus_artist">{{ focusCard.track.artist || $t('music.unknownArtist') }}</span>
                    </div>
                    <!-- 右上角：跳动的播放指示 + 操作提示，同一张半透明小卡片纵向排列 -->
                    <div class="wall_focus_badges" aria-hidden="true">
                        <span class="wall_focus_eq" :class="{ is_paused: !isPlaying }">
                            <i></i><i></i><i></i>
                        </span>
                        <span v-if="trackStatus === 'ready'" class="wall_focus_hint">
                            {{ isPlaying ? $t('music.tapAgainToPause') : $t('music.tapAgainToPlay') }}
                        </span>
                    </div>
                    <div class="wall_focus_body">
                        <div v-if="musicState.lyricLoading" class="wall_focus_state">{{ $t('music.lyricLoading') }}</div>
                        <div v-else-if="!lyricWindow.length" class="wall_focus_state">{{ $t('music.lyricEmpty') }}</div>
                        <div v-else class="wall_focus_lines">
                            <p v-for="(line, lineIndex) in lyricWindow" :key="`${lineIndex}-${line.text}`"
                                :class="['wall_focus_line', { is_active: line.active }]">{{ line.text }}</p>
                        </div>
                    </div>
                    <!-- 音频加载中：与导航栏播放器一致的转圈提示 -->
                    <span v-if="trackStatus === 'loading'" class="wall_focus_loading" aria-hidden="true">
                        <span class="wall_spinner wall_spinner_light"></span>
                    </span>
                </div>
            </Transition>
        </div>

        <!-- 全局加载提示：避免点下封面后长时间没有反馈 -->
        <Transition name="wall_fade">
            <div v-if="trackStatus === 'loading'" class="wall_hud" role="status">
                <span class="wall_spinner"></span>
                <span>{{ $t('music.loadingTrack') }}</span>
            </div>
        </Transition>

        <div v-if="loading" class="wall_state">{{ $t('music.loadingPlaylist') }}</div>
        <div v-else-if="loadError" class="wall_state">
            <span>{{ $t('music.playlistError') }}</span>
            <button class="loxi_button" type="button" @click.stop="loadPlaylist(true)">{{ $t('music.retry') }}</button>
        </div>
        <p v-else-if="notice" class="wall_notice">{{ notice }}</p>
    </div>
</template>

<style scoped>
/* 全窗口墙面：固定铺满视口，位于导航栏（z-index 1000）之下 */
.wall_page {
    position: fixed;
    inset: 0;
    z-index: 1;
    overflow: hidden;
    background-color: var(--theme-color-3);
    touch-action: none;
    user-select: none;
    cursor: grab;
}

.wall_page.is_dragging {
    cursor: grabbing;
}

.wall_plane {
    position: absolute;
    top: 0;
    left: 0;
    will-change: transform;
}

.wall_tile {
    position: absolute;
    padding: 0;
    overflow: hidden;
    background-color: var(--theme-color-2);
    border: none;
    cursor: pointer;
    outline: none;
    contain: paint;
    animation: wallTileIn var(--tile-in-duration, 0.36s) var(--ease-out) var(--tile-in-delay, 0s) both;
}

/* 新挂载的卡片在缓冲区内完成淡入，进入视口时已经稳定 */
@keyframes wallTileIn {
    from {
        opacity: 0;
        transform: scale(var(--tile-in-scale, 0.94));
    }
}

/* 拖拽期间暂停悬停反馈与过渡，减少逐帧开销（不关闭指针事件，避免吞掉点击） */
.wall_page.is_dragging .wall_tile_info {
    transform: translateY(100%);
    transition: none;
}

.wall_page.is_dragging .wall_tile img {
    transition: none;
}

.wall_tile img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
    user-select: none;
    transition: transform 0.5s var(--ease-out);
}

.wall_tile:hover img,
.wall_tile:focus-visible img {
    transform: scale(1.05);
}

.wall_tile:focus-visible {
    outline: 2px solid var(--theme-color);
    outline-offset: -2px;
    z-index: 2;
}

/* 正在播放的曲目：所有同曲卡片统一标记（呼吸描边） */
.wall_tile.is_playing {
    z-index: 2;
}

.wall_tile.is_playing::after {
    content: '';
    position: absolute;
    inset: 0;
    border: 2px solid var(--theme-color);
    pointer-events: none;
    animation: wallPlayingPulse 2.8s ease-in-out infinite;
}

/* 暂停时描边常亮，不再呼吸 */
.wall_tile.is_playing.is_paused::after {
    animation: none;
    opacity: 1;
}

@keyframes wallPlayingPulse {
    0%,
    100% {
        opacity: 1;
    }

    50% {
        opacity: 0.4;
    }
}

/* 未放大的同曲卡片：覆盖一层「正在播放」提示 */
.wall_tile_playing {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    background: linear-gradient(180deg, rgba(0, 0, 0, 0.18), rgba(0, 0, 0, 0.52));
    animation: wallPlayingIn 0.3s var(--ease-out);
}

@keyframes wallPlayingIn {
    from {
        opacity: 0;
    }
}

.wall_playing_eq {
    display: flex;
    align-items: flex-end;
    gap: 3px;
    height: 16px;
}

/* 右上角操作提示：与播放指示一致的半透明小卡片 */
.wall_playing_hint {
    position: absolute;
    top: 6px;
    right: 6px;
    max-width: calc(100% - 12px);
    padding: 3px 6px;
    overflow: hidden;
    font-size: 10px;
    line-height: 1;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: rgba(255, 255, 255, 0.92);
    background-color: rgba(255, 255, 255, 0.24);
    border-radius: 999px;
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
}

.wall_playing_eq i {
    width: 3px;
    height: 8px;
    border-radius: 2px;
    background-color: #ffffff;
    transform-origin: 50% 100%;
    animation: wall_eq 0.9s ease-in-out infinite;
}

.wall_playing_eq i:nth-child(2) {
    height: 14px;
    animation-delay: 0.15s;
}

.wall_playing_eq i:nth-child(3) {
    height: 10px;
    animation-delay: 0.3s;
}

.wall_playing_text {
    font-size: 11px;
    line-height: 1;
    letter-spacing: 1px;
    color: #ffffff;
}

.wall_tile_playing.is_paused .wall_playing_eq i {
    animation-play-state: paused;
}

/* 悬停时从底部滑出的信息条：半透明 + 毛玻璃（只在可见状态启用，避免整墙合成层开销） */
.wall_tile_info {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 6px 8px;
    text-align: left;
    background-color: rgba(255, 255, 255, 0.72);
    opacity: 0;
    transform: translateY(100%);
    transition: transform 0.24s var(--ease-out), opacity 0.24s var(--ease-out);
}

.wall_tile:hover .wall_tile_info,
.wall_tile:focus-visible .wall_tile_info {
    opacity: 1;
    transform: translateY(0);
    -webkit-backdrop-filter: blur(12px) saturate(1.2);
    backdrop-filter: blur(12px) saturate(1.2);
}

.wall_tile_title {
    font-size: 11px;
    line-height: 1.4;
    color: var(--text-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.wall_tile_artist {
    font-size: 10px;
    line-height: 1.4;
    color: #5f5a53;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

/* 加载转圈（与导航栏播放器一致） */
.wall_spinner {
    width: 16px;
    height: 16px;
    border: 2px solid rgba(0, 0, 0, 0.14);
    border-top-color: var(--theme-color);
    border-radius: 50%;
    animation: wall_spin 0.9s linear infinite;
}

@keyframes wall_spin {
    to {
        transform: rotate(360deg);
    }
}

/* 全局加载提示：毛玻璃胶囊 */
.wall_hud {
    position: absolute;
    top: 20px;
    left: 50%;
    z-index: 4;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 16px;
    font-size: 12px;
    color: var(--text-color);
    background-color: rgba(255, 255, 255, 0.45);
    border: 1px solid rgba(255, 255, 255, 0.55);
    border-radius: 999px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
    -webkit-backdrop-filter: blur(14px) saturate(1.3);
    backdrop-filter: blur(14px) saturate(1.3);
    transform: translateX(-50%);
    pointer-events: none;
}

/* ===== 选中卡片放大：封面 + 歌词 ===== */
.wall_focus {
    position: absolute;
    z-index: 5;
    overflow: hidden;
    background-color: #211f1d;
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.3);
    will-change: transform;
    /* 铺在预留的 4×4 空格上，不遮挡其它卡片；拖拽事件仍会冒泡到墙面 */
}

.wall_focus_cover {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    user-select: none;
}

/* 播放中的放大卡片：主题色呼吸描边；暂停时常亮 */
.wall_focus.is_playing::after,
.wall_focus.is_paused::after {
    content: '';
    position: absolute;
    inset: 0;
    border: 2px solid var(--theme-color);
    pointer-events: none;
    animation: wallPlayingPulse 3.2s ease-in-out infinite;
}

.wall_focus.is_paused::after {
    animation: none;
    opacity: 0.8;
}

.wall_focus_shade {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg,
            rgba(0, 0, 0, 0.55) 0%,
            rgba(0, 0, 0, 0.06) 34%,
            rgba(0, 0, 0, 0.74) 100%);
}

/* 大卡片底部频谱：真实音频数据驱动，从右往左渐隐 */
.wall_focus_spectrum {
    position: absolute;
    left: 14px;
    right: 14px;
    bottom: 12px;
    display: flex;
    align-items: flex-end;
    gap: 3px;
    height: 30px;
    pointer-events: none;
    -webkit-mask-image: linear-gradient(to left, #000 0%, rgba(0, 0, 0, 0.82) 40%, transparent 100%);
    mask-image: linear-gradient(to left, #000 0%, rgba(0, 0, 0, 0.82) 40%, transparent 100%);
}

.wall_focus_spectrum i {
    flex: 1;
    min-width: 2px;
    height: 100%;
    border-radius: 2px 2px 0 0;
    background: linear-gradient(to top, rgba(255, 255, 255, 0.35), #ffffff);
    transform: scaleY(0.06);
    transform-origin: 50% 100%;
    transition: transform 0.08s linear;
}

.wall_focus.is_paused .wall_focus_spectrum {
    opacity: 0.45;
}

.wall_focus_head {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 14px 96px 0 16px;
}

.wall_focus_title {
    font-size: 14px;
    font-weight: bold;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.wall_focus_artist {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.75);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

/* 右上角：播放指示与操作提示共用一张半透明小卡片，纵向排列不重叠 */
.wall_focus_badges {
    position: absolute;
    top: 14px;
    right: 14px;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
    pointer-events: none;
}

.wall_focus_hint {
    padding: 4px 8px;
    font-size: 10px;
    line-height: 1;
    white-space: nowrap;
    color: rgba(255, 255, 255, 0.92);
    background-color: rgba(255, 255, 255, 0.24);
    border-radius: 999px;
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
}

.wall_focus_body {
    position: absolute;
    left: 16px;
    right: 16px;
    bottom: 52px;
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.wall_focus_lines {
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.wall_focus_line {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: rgba(255, 255, 255, 0.62);
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: color 0.25s var(--ease-out), font-size 0.25s var(--ease-out);
}

.wall_focus_line.is_active {
    font-size: 14px;
    font-weight: bold;
    color: #ffffff;
    animation: wallLyricIn 0.45s var(--ease-out);
}

@keyframes wallLyricIn {
    from {
        opacity: 0;
        transform: translateY(5px);
    }
}

.wall_focus_state {
    padding: 6px 0;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.72);
    text-align: center;
}

/* 放大卡片内的加载遮罩 */
.wall_focus_loading {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: rgba(0, 0, 0, 0.16);
}

.wall_spinner_light {
    width: 20px;
    height: 20px;
    border-color: rgba(255, 255, 255, 0.35);
    border-top-color: #ffffff;
}

/* 播放指示：卡片右上角 */
.wall_focus_eq {
    display: flex;
    align-items: flex-end;
    gap: 2px;
    height: 12px;
    padding: 4px 6px;
    border-radius: 999px;
    background-color: rgba(255, 255, 255, 0.24);
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
}

.wall_focus_eq i {
    width: 2px;
    height: 6px;
    background-color: #ffffff;
    border-radius: 1px;
    transform-origin: 50% 100%;
    animation: wall_eq 0.9s ease-in-out infinite;
}

.wall_focus_eq i:nth-child(2) {
    height: 10px;
    animation-delay: 0.15s;
}

.wall_focus_eq i:nth-child(3) {
    height: 7px;
    animation-delay: 0.3s;
}

.wall_focus_eq.is_paused i {
    animation-play-state: paused;
}

@keyframes wall_eq {
    0%,
    100% {
        transform: scaleY(0.45);
    }

    50% {
        transform: scaleY(1);
    }
}

/* 从原卡片尺寸放大到目标尺寸，配合相机居中动画 */
.wall_focus-enter-active {
    transition:
        transform 0.52s var(--ease-out),
        opacity 0.32s var(--ease-out);
}

.wall_focus-leave-active {
    transition:
        transform 0.28s var(--ease-in-out),
        opacity 0.22s var(--ease-out);
}

.wall_focus-enter-from {
    opacity: 0.35;
    transform: scale(var(--focus-from, 0.6));
}

.wall_focus-leave-to {
    opacity: 0;
    transform: scale(0.94);
}

/* 拖拽跟随切换时不做缩放过渡，避免卡片闪动 */
.wall_focus.is_dragging,
.wall_focus.is_dragging.wall_focus-enter-active,
.wall_focus.is_dragging.wall_focus-leave-active {
    transition: none !important;
}

.wall_focus.is_dragging.wall_focus-enter-from,
.wall_focus.is_dragging.wall_focus-leave-to {
    opacity: 1;
    transform: none;
}

/* 加载 / 失败 / 提示 */
.wall_state {
    position: absolute;
    inset: 0;
    z-index: 3;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    font-size: 13px;
    color: #8b8781;
    background-color: rgba(255, 255, 255, 0.58);
    -webkit-backdrop-filter: blur(12px);
    backdrop-filter: blur(12px);
}

.wall_notice {
    position: absolute;
    left: 50%;
    top: 68px;
    z-index: 5;
    max-width: min(86vw, 420px);
    padding: 8px 16px;
    font-size: 12px;
    line-height: 1.6;
    text-align: center;
    color: var(--text-color);
    background-color: rgba(255, 255, 255, 0.55);
    border: 1px solid rgba(255, 255, 255, 0.55);
    border-radius: 999px;
    -webkit-backdrop-filter: blur(14px) saturate(1.3);
    backdrop-filter: blur(14px) saturate(1.3);
    transform: translateX(-50%);
    pointer-events: none;
}

/* 浮层淡入淡出 */
.wall_fade-enter-active,
.wall_fade-leave-active {
    transition: opacity 0.24s var(--ease-out);
}

.wall_fade-enter-from,
.wall_fade-leave-to {
    opacity: 0;
}

@media screen and (hover: none) {
    .wall_tile_info {
        display: none;
    }
}

@media screen and (max-width: 640px) {
    .wall_focus_head {
        padding: 12px 86px 0 12px;
    }

    .wall_focus_title {
        font-size: 13px;
    }

    .wall_focus_spectrum {
        left: 12px;
        right: 12px;
        bottom: 10px;
        height: 26px;
    }

    .wall_focus_body {
        left: 12px;
        right: 12px;
        bottom: 46px;
    }

    .wall_focus_line {
        font-size: 11px;
    }

    .wall_focus_line.is_active {
        font-size: 13px;
    }
}
</style>
