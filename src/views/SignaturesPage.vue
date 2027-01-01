<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import config from '@/config'
import { preloadSignatures, signatureState } from '@/composables/useSignatures'
import { hideNotice, showNotice } from '@/utils/notice'

/**
 * 签名墙（/signatures）：
 * - 全屏弹幕形式：签名与留言像弹幕一样从右向左缓慢飘过，按泳道（lane）自动避让；
 * - 文艺氛围：暖白纸感底色 + 右下角「路灯下的人物」背景图，弹幕卡片使用衬线字体；
 * - 页面不显示标题 / 介绍 / 返回入口；点击弹幕打开详情卡片（仅查看，删除仅在后台进行）；
 * - 数据分页全部加载后开始播放，新提交的签名会优先进入弹幕队列。
 */
const { t, locale } = useI18n()
// 签名墙全屏背景图：来自配置 assets.signatureBackground（未配置时用占位图）
const signatureBackground =
    (config.assets && config.assets.signatureBackground) || '/img/placeholder/background.svg'

const pageEl = ref(null)
const layerEl = ref(null)
const detail = ref(null)
const detailCardEl = ref(null)
const detailStyle = ref({ top: '0px', left: '0px', visibility: 'hidden' })
let anchorRect = null

function formatDate(value) {
    if (!value) return ''
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return ''
    const tag = locale.value === 'tc' ? 'zh-TW' : locale.value === 'en' ? 'en-US' : 'zh-CN'
    try {
        return new Intl.DateTimeFormat(tag, {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        }).format(date)
    } catch {
        return date.toLocaleString()
    }
}

/* ===== 详情悬浮卡片（参考艺术家悬浮卡片：贴近弹幕、无模态遮罩） ===== */
function placeDetailCard() {
    const element = detailCardEl.value
    if (!element) return
    const margin = 12
    const width = element.offsetWidth || Math.min(340, window.innerWidth - 24)
    const height = element.offsetHeight || 240
    let left
    let top
    if (anchorRect) {
        left = anchorRect.left + anchorRect.width / 2 - width / 2
        left = Math.min(Math.max(margin, left), Math.max(margin, window.innerWidth - width - margin))
        if (anchorRect.top - 10 - height >= margin) {
            top = anchorRect.top - 10 - height
        } else if (anchorRect.bottom + 10 + height <= window.innerHeight - margin) {
            top = anchorRect.bottom + 10
        } else {
            top = anchorRect.top - height / 2
        }
    } else {
        left = (window.innerWidth - width) / 2
        top = (window.innerHeight - height) / 2 - 40
    }
    top = Math.min(Math.max(margin, top), Math.max(margin, window.innerHeight - height - margin))
    detailStyle.value = {
        top: `${Math.round(top)}px`,
        left: `${Math.round(left)}px`,
        visibility: 'visible',
    }
}

function openDetail(item, event) {
    // 与艺术家卡片一致：再次点击同一项收起
    if (detail.value && detail.value.id === item.id) {
        closeDetail()
        return
    }
    const target = event && event.currentTarget ? event.currentTarget : null
    anchorRect = target ? target.getBoundingClientRect() : null
    detail.value = item
    detailStyle.value = { top: '0px', left: '0px', visibility: 'hidden' }
    nextTick(() => placeDetailCard())
}

function closeDetail() {
    detail.value = null
    anchorRect = null
}

function onDocumentPointerDown(event) {
    if (!detail.value) return
    const target = event.target
    if (!(target instanceof Element)) return
    if (target.closest('.signature_detail_card') || target.closest('.danmaku_item')) return
    closeDetail()
}

function onKeydown(event) {
    if (event.key === 'Escape' && detail.value) closeDetail()
}

/* ===== 弹幕引擎 ===== */
const MIN_GAP = 64

let viewW = 0
let viewH = 0
let laneHeight = 74
let laneCount = 0
let laneTopOffset = 76
let laneCursor = 0
let nextSpawnAt = 0
let frameId = null
let lastFrame = 0
let paused = false
let started = false
let resizeTimer = null

// 正在飞行的弹幕：{ item, element, width, lane, x, speed }
let activeItems = []
// 待出场签名队列（出场后回到队尾，循环播放）
let pendingQueue = []

function measureViewport() {
    viewW = pageEl.value?.clientWidth || window.innerWidth
    viewH = pageEl.value?.clientHeight || window.innerHeight
    const mobile = viewW < 720
    laneHeight = mobile ? 62 : 76
    const top = mobile ? 58 : 66
    const bottom = mobile ? 122 : 136
    laneCount = Math.max(3, Math.floor((viewH - top - bottom) / laneHeight))
    const used = laneCount * laneHeight
    laneTopOffset = top + Math.max(0, (viewH - top - bottom - used) / 2)
    laneCursor = laneCursor % laneCount
}

function laneTop(lane) {
    return laneTopOffset + lane * laneHeight
}

function buildDanmakuElement(item) {
    const element = document.createElement('button')
    element.type = 'button'
    element.className = 'danmaku_item'
    element.setAttribute('aria-label', item.message || 'signature')

    const art = document.createElement('span')
    art.className = 'danmaku_art'
    // SVG 已在服务端按白名单净化
    art.innerHTML = item.svg || ''

    const text = document.createElement('span')
    text.className = 'danmaku_text'

    const message = document.createElement('span')
    message.className = 'danmaku_message'
    message.textContent = item.message || ''

    const date = document.createElement('span')
    date.className = 'danmaku_date'
    date.textContent = formatDate(item.createdAt)

    text.append(message, date)
    element.append(art, text)
    element.addEventListener('click', (event) => openDetail(item, event))
    return element
}

function laneAvailable(lane) {
    for (let index = 0; index < activeItems.length; index += 1) {
        const active = activeItems[index]
        if (active.lane === lane && active.x + active.width + MIN_GAP > viewW) return false
    }
    return true
}

function pickLane() {
    for (let step = 0; step < laneCount; step += 1) {
        const lane = (laneCursor + step) % laneCount
        if (laneAvailable(lane)) {
            laneCursor = (lane + 1) % laneCount
            return lane
        }
    }
    return -1
}

function spawnItem(item, options = {}) {
    if (!layerEl.value) return null
    const lane = typeof options.lane === 'number' ? options.lane : pickLane()
    if (lane < 0 || lane >= laneCount) return null
    const element = buildDanmakuElement(item)
    layerEl.value.appendChild(element)
    const width = element.offsetWidth || 260
    const isMobile = viewW < 720
    const duration = isMobile ? 14 + Math.random() * 8 : 20 + Math.random() * 12
    const distance = viewW + width + 48
    const speed = distance / duration
    const x = typeof options.x === 'number' ? options.x : viewW + 24
    const active = { item, element, width, lane, x, speed }
    activeItems.push(active)
    element.style.transform = `translate3d(${x.toFixed(1)}px, ${laneTop(lane).toFixed(1)}px, 0)`
    return active
}

// 初始铺开：每条泳道放一条，分布在屏幕不同位置
function seedInitial() {
    if (!layerEl.value || !signatureState.items.length || laneCount <= 0) return
    const total = signatureState.items.length
    const count = Math.min(laneCount, total)
    for (let index = 0; index < count; index += 1) {
        const item = signatureState.items[index % total]
        const fraction = 0.12 + ((index * 0.27) % 0.78)
        const x = Math.min(viewW - 90, Math.max(12, viewW * fraction))
        spawnItem(item, { lane: index, x })
    }
    nextSpawnAt = performance.now() + 420
}

function spawnInterval() {
    const total = signatureState.items.length
    const base = total <= 2 ? 2400 : total <= 5 ? 1500 : total <= 10 ? 1050 : 760
    return base + Math.random() * 420
}

function clearActive() {
    activeItems.forEach((active) => active.element.remove())
    activeItems = []
}

function syncDanmakuData() {
    const ids = new Set(signatureState.items.map((item) => item.id))
    const byId = new Map(signatureState.items.map((item) => [item.id, item]))

    for (let index = activeItems.length - 1; index >= 0; index -= 1) {
        const active = activeItems[index]
        if (!ids.has(active.item.id)) {
            active.element.remove()
            activeItems.splice(index, 1)
        }
    }

    const existing = new Set(pendingQueue.map((item) => item.id))
    const filtered = pendingQueue
        .filter((item) => ids.has(item.id))
        .map((item) => byId.get(item.id) || item)
    const fresh = signatureState.items.filter((item) => !existing.has(item.id))
    pendingQueue = [...fresh, ...filtered]
    if (!pendingQueue.length && signatureState.items.length) {
        pendingQueue = [...signatureState.items]
    }
}

function tick(now) {
    frameId = requestAnimationFrame(tick)
    const delta = lastFrame ? Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000)) : 0.016
    lastFrame = now
    if (paused) return

    for (let index = activeItems.length - 1; index >= 0; index -= 1) {
        const active = activeItems[index]
        active.x -= active.speed * delta
        if (active.x + active.width < -48) {
            active.element.remove()
            activeItems.splice(index, 1)
            continue
        }
        active.element.style.transform = `translate3d(${active.x.toFixed(1)}px, ${laneTop(active.lane).toFixed(1)}px, 0)`
    }

    if (now >= nextSpawnAt) {
        if (!pendingQueue.length && signatureState.items.length) {
            pendingQueue = [...signatureState.items]
        }
        const item = pendingQueue[0]
        if (item) {
            const lane = pickLane()
            if (lane >= 0) {
                pendingQueue.shift()
                const spawned = spawnItem(item, { lane })
                if (spawned) pendingQueue.push(item)
                else pendingQueue.unshift(item)
                nextSpawnAt = now + spawnInterval()
            } else {
                nextSpawnAt = now + 160
            }
        }
    }
}

function stopLoop() {
    if (frameId !== null) cancelAnimationFrame(frameId)
    frameId = null
    started = false
}

function onResize() {
    if (resizeTimer) clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => {
        closeDetail()
        measureViewport()
        clearActive()
        seedInitial()
    }, 120)
}

/* ===== 顶部加载提示：签名仍在请求时只以面包屑提示，不阻塞页面切换与展示 ===== */
const NOTICE_ID = 'signatures-page'
let noticeShown = false

function showSignaturesLoading() {
    if (noticeShown) return
    noticeShown = true
    showNotice(t('signature.page.loading'), {
        tone: 'loading',
        section: t('title.signatures'),
        id: NOTICE_ID,
    })
}

function hideSignaturesLoading() {
    if (!noticeShown) return
    noticeShown = false
    hideNotice(NOTICE_ID)
}

async function boot() {
    stopLoop()
    clearActive()
    pendingQueue = []
    // 进站时已预热全部签名；未完成或失败时在此继续 / 重试加载（期间顶部面包屑提示正在加载）
    if (!signatureState.items.length) showSignaturesLoading()
    await preloadSignatures()
    hideSignaturesLoading()
    measureViewport()
    pendingQueue = [...signatureState.items]
    if (!signatureState.items.length) return
    seedInitial()
    started = true
    lastFrame = 0
    frameId = requestAnimationFrame(tick)
}

/* ===== 响应式与生命周期 ===== */
watch(
    () => signatureState.items,
    () => {
        if (started) syncDanmakuData()
    }
)

watch(detail, (value) => {
    paused = Boolean(value)
})

watch(locale, () => {
    activeItems.forEach((active) => {
        const dateEl = active.element.querySelector('.danmaku_date')
        if (dateEl) dateEl.textContent = formatDate(active.item.createdAt)
    })
})

onMounted(() => {
    document.addEventListener('keydown', onKeydown)
    document.addEventListener('pointerdown', onDocumentPointerDown)
    window.addEventListener('resize', onResize)
    boot()
})

onBeforeUnmount(() => {
    document.removeEventListener('keydown', onKeydown)
    document.removeEventListener('pointerdown', onDocumentPointerDown)
    window.removeEventListener('resize', onResize)
    if (resizeTimer) clearTimeout(resizeTimer)
    hideSignaturesLoading()
    stopLoop()
    clearActive()
    pendingQueue = []
})
</script>

<template>
    <div ref="pageEl" class="signature_page">
        <!-- 全屏背景图 + 毛玻璃层 -->
        <div class="signature_bg" aria-hidden="true">
            <img :src="signatureBackground" alt="" draggable="false">
        </div>
        <div class="signature_glass" aria-hidden="true"></div>

        <!-- 弹幕层 -->
        <div ref="layerEl" class="danmaku_layer"></div>

        <!-- 加载 / 空数据 / 错误状态 -->
        <div v-if="signatureState.loading && !signatureState.items.length" class="signature_state">
            {{ t('signature.page.loading') }}
        </div>
        <div v-else-if="!signatureState.items.length && signatureState.error" class="signature_state">
            <p>{{ t('signature.page.loadFailed') }}</p>
            <button type="button" class="loxi_button" @click="boot">
                {{ t('signature.page.retry') }}
            </button>
        </div>
        <div v-else-if="!signatureState.items.length && signatureState.loaded" class="signature_state">
            {{ t('signature.page.empty') }}
        </div>

        <!-- 签名详情悬浮卡片（贴近所点弹幕，无模态遮罩，参考艺术家悬浮卡片） -->
        <Teleport to="body">
            <Transition name="signature_detail">
                <aside v-if="detail" ref="detailCardEl" class="signature_detail_card" :style="detailStyle"
                    role="dialog" :aria-label="t('signature.page.detailTitle')">
                    <div class="signature_detail_art" v-html="detail.svg"></div>
                    <p class="signature_detail_message">{{ detail.message }}</p>
                    <p class="signature_detail_date">{{ formatDate(detail.createdAt) }}</p>
                </aside>
            </Transition>
        </Teleport>
    </div>
</template>

<style scoped>
/* ===== 全屏背景容器（位于导航栏 z-index 1000 之下） ===== */
.signature_page {
    position: fixed;
    inset: 0;
    z-index: 1;
    overflow: hidden;
    background-color: #ffffff;
    color: var(--text-color);
    user-select: none;
}

/* 全屏背景图：assets.signatureBackground，铺满视口 */
.signature_bg {
    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    pointer-events: none;
    user-select: none;
}

.signature_bg img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center;
}

/* 毛玻璃层：覆盖在背景图上，柔化画面同时保留通透的白色调 */
.signature_glass {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    background:
        radial-gradient(ellipse at 50% 45%, rgba(255, 255, 255, 0.32), rgba(255, 255, 255, 0.52)),
        linear-gradient(180deg, rgba(255, 255, 255, 0.36), rgba(255, 255, 255, 0.24));
    -webkit-backdrop-filter: blur(10px) saturate(1.05);
    backdrop-filter: blur(10px) saturate(1.05);
    box-shadow: inset 0 0 140px rgba(71, 68, 64, 0.06);
}

/* ===== 弹幕层 ===== */
.danmaku_layer {
    position: absolute;
    inset: 0;
    z-index: 2;
    overflow: hidden;
    pointer-events: none;
}

.signature_page :deep(.danmaku_item) {
    position: absolute;
    top: 0;
    left: 0;
    display: inline-flex;
    align-items: center;
    gap: 10px;
    max-width: min(440px, 82vw);
    padding: 6px 14px 6px 10px;
    box-sizing: border-box;
    appearance: none;
    border: 1px solid rgba(71, 68, 64, 0.08);
    border-radius: var(--border-radius);
    background-color: rgba(255, 255, 255, 0.72);
    color: var(--text-color);
    font-family: inherit;
    text-align: left;
    cursor: pointer;
    pointer-events: auto;
    box-shadow: 0 6px 18px rgba(71, 68, 64, 0.07);
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
    will-change: transform;
    transition:
        border-color 0.25s ease,
        background-color 0.25s ease,
        box-shadow 0.25s ease;
}

.signature_page :deep(.danmaku_item:hover),
.signature_page :deep(.danmaku_item:focus-visible) {
    background-color: rgba(255, 255, 255, 0.94);
    /* hover 描边加粗到 2px，同时内边距减 1px 保持尺寸不跳动 */
    border: 2px solid color-mix(in srgb, var(--theme-color) 55%, transparent);
    padding: 5px 13px 5px 9px;
    box-shadow: 0 10px 26px rgba(71, 68, 64, 0.13);
    outline: none;
}

.signature_page :deep(.danmaku_art) {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 78px;
    height: 32px;
    overflow: hidden;
}

.signature_page :deep(.danmaku_art svg) {
    display: block;
    width: 100%;
    height: 100%;
}

.signature_page :deep(.danmaku_text) {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}

.signature_page :deep(.danmaku_message) {
    max-width: 300px;
    overflow: hidden;
    font-family: 'GenSenRounded-R';
    font-size: 14px;
    line-height: 1.4;
    color: #4a4641;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.signature_page :deep(.danmaku_date) {
    font-size: 10px;
    line-height: 1.3;
    letter-spacing: 0.04em;
    color: #a8a29a;
    white-space: nowrap;
}

/* ===== 加载 / 空状态 ===== */
.signature_state {
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: 3;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    max-width: calc(100vw - 48px);
    padding: 0 20px;
    font-size: 14px;
    color: #9a9a9a;
    text-align: center;
    transform: translate(-50%, -50%);
    pointer-events: auto;
}

.signature_state p {
    margin: 0;
}

/* ===== 详情悬浮卡片（完全沿用艺术家悬浮卡片的设计） ===== */
.signature_detail_card {
    position: fixed;
    z-index: 2000;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: min(320px, calc(100vw - 24px));
    max-height: max(120px, min(320px, calc(100vh - 260px)));
    padding: 12px 14px;
    overflow-y: auto;
    overflow-wrap: anywhere;
    box-sizing: border-box;
    border-radius: var(--border-radius);
    background-color: var(--background-color-navbar);
    color: #5f5f5f;
    font-family: 'GenSenRounded-R';
    font-size: 12px;
    line-height: 1.8;
    cursor: default;
    user-select: text;
    box-shadow: rgba(0, 0, 0, 0.12) 0 1px 6px;
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
}

.signature_detail_art {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    aspect-ratio: 5 / 2;
    overflow: hidden;
}

.signature_detail_art :deep(svg) {
    display: block;
    width: 100%;
    height: 100%;
}

.signature_detail_date {
    margin: 0;
    font-size: 10px;
    line-height: 1.4;
    color: #9a9a9a;
}

.signature_detail_message {
    margin: 0;
    font-family: inherit;
    font-size: 12px;
    line-height: 1.8;
    color: #5f5f5f;
    white-space: pre-wrap;
    word-break: break-word;
}

.signature_detail-enter-active,
.signature_detail-leave-active {
    transition:
        opacity var(--duration-base) var(--ease-out),
        transform var(--duration-base) var(--ease-out);
}

.signature_detail-enter-from,
.signature_detail-leave-to {
    opacity: 0;
    transform: translateY(6px) scale(0.97);
}

@media screen and (max-width: 719px) {
    .signature_glass {
        background:
            radial-gradient(ellipse at 50% 45%, rgba(255, 255, 255, 0.36), rgba(255, 255, 255, 0.56)),
            linear-gradient(180deg, rgba(255, 255, 255, 0.4), rgba(255, 255, 255, 0.28));
        -webkit-backdrop-filter: blur(8px) saturate(1.05);
        backdrop-filter: blur(8px) saturate(1.05);
    }

    .signature_page :deep(.danmaku_item) {
        gap: 7px;
        padding: 5px 10px 5px 8px;
        max-width: 88vw;
    }

    .signature_page :deep(.danmaku_item:hover),
    .signature_page :deep(.danmaku_item:focus-visible) {
        padding: 4px 9px 4px 7px;
    }

    .signature_page :deep(.danmaku_art) {
        width: 56px;
        height: 24px;
    }

    .signature_page :deep(.danmaku_message) {
        max-width: 190px;
        font-size: 12px;
    }

    .signature_page :deep(.danmaku_date) {
        font-size: 9px;
    }
}
</style>
