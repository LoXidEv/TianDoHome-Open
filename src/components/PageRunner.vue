<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import config from '@/config'
import { scrollMotionEnabled } from '@/utils/motionPreference'

/**
 * 彩蛋小游戏：网页跳跃闯关。
 * - 触发：仅在首页（'/')，键盘输入 Konami 指令（↑↑↓↓←→←→BA），仅桌面端（精确指针 + 非触屏）生效；
 * - 跳跃高度按角色正上方（水平重叠优先）的最近平台动态计算，且不做上限截断，保证一定能够到上方元素；
 * - 页面中所有带文字的元素（含段落、列表、资料卡字段）以及图片 / 链接 / 按钮都会变成可站立平台，
 *   平台会根据页面尺寸、图片加载与 DOM 变化动态重建碰撞箱；
 * - 起跳时计算与上方最近平台的距离，动态调整跳跃高度，保证能踩到元素；
 * - 物理：水平加速 / 摩擦、重力、跳跃缓冲与土狼时间，落地 / 起跳带 Q 弹形变；
 * - 控制：A D / ← → 移动，W / 空格 / ↑ 跳跃（长按更高），S / Ctrl 下蹲并从当前元素掉下，Esc 退出；
 * - 全程键盘操作，不需要鼠标。
 */
const { t } = useI18n()
const assets = config.assets

const PLAYER_SIZE = 100
const ACCEL = 0.62
const MAX_SPEED = 5.6
const FRICTION = 0.6
const GRAVITY = 0.7
const JUMP_SPEED = 18
const MIN_JUMP_SPEED = 9
const JUMP_MARGIN = 10
const JUMP_REACH_X = 60
const COYOTE_MS = 90
const JUMP_BUFFER_MS = 120
const DROP_MS = 190
const COIN_COUNT = 5
const COIN_SIZE = 18
const MAX_PLATFORM_HEIGHT = 240
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']

const active = ref(false)
const won = ref(false)
const collected = ref(0)
const total = ref(0)
const coins = ref([])
const documentHeight = ref(0)
const playerEl = ref(null)
const hintVisible = ref(false)
const hintProgress = ref(0)
const KONAMI_CHIPS = ['↑', '↑', '↓', '↓', '←', '→', '←', '→', 'B', 'A']
let hintTimer = null

let platforms = []
const player = { x: 0, y: 0, vx: 0, vy: 0, grounded: true }
const keys = new Set()
let lastGroundedAt = 0
let jumpBufferedAt = 0
let dropThroughUntil = 0
let crouching = false
let squash = 0
let squashVel = 0
let rafId = null
let lastTime = 0
let cameraY = 0
let endingTimer = null
let konamiIndex = 0
let resizeObserver = null
let mutationObserver = null
let rebuildFrame = null

const isDesktop = () =>
    window.matchMedia('(hover: hover) and (pointer: fine)').matches && window.innerWidth >= 768

// 游戏期间暂停滚动显现：让所有元素保持就位，平台坐标才准确
function setRevealPaused(paused) {
    const motionOff = !scrollMotionEnabled.value
    document.documentElement.classList.toggle('scroll-motion-off', motionOff || paused)
}

/* ===== 触发：Konami 指令 ===== */
function onSecretKeydown(event) {
    if (active.value || event.repeat) return
    if (event.ctrlKey || event.metaKey || event.altKey) return

    const target = event.target
    if (target && target.closest && target.closest('input, textarea, select, [contenteditable="true"]')) return
    // 纯修饰键不参与提示与匹配
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab'].includes(event.key)) return

    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
    if (key === KONAMI[konamiIndex]) {
        konamiIndex += 1
        hintProgress.value = konamiIndex
        if (konamiIndex === KONAMI.length) {
            konamiIndex = 0
            hintProgress.value = 0
            hideHint()
            startGame()
            return
        }
    } else {
        konamiIndex = key === KONAMI[0] ? 1 : 0
        hintProgress.value = konamiIndex
    }
    showHint()
}

// 检测到键盘输入时，展示触发彩蛋的按键步骤
function showHint() {
    hintVisible.value = true
    if (hintTimer) clearTimeout(hintTimer)
    hintTimer = setTimeout(hideHint, 3000)
}

function hideHint() {
    hintVisible.value = false
    if (hintTimer) clearTimeout(hintTimer)
    hintTimer = null
}

/* ===== 平台：把页面元素转换成可站立表面 ===== */
function collectPlatforms() {
    const root = document.querySelector('.loxi_width')
    if (!root) return []

    const scrollTop = window.scrollY
    const list = []

    // 直接遍历全部元素：带文字的元素、图片 / 链接 / 按钮都算碰撞箱
    for (const el of root.querySelectorAll('*')) {
        const rect = el.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) continue

        const tag = el.tagName
        const isMedia = tag === 'IMG' || tag === 'PICTURE' || tag === 'BUTTON' || tag === 'A'
        const hasText = Array.from(el.childNodes).some(
            (node) => node.nodeType === 3 && node.textContent.trim() !== ''
        )
        if (!isMedia && !hasText) continue

        const style = getComputedStyle(el)
        if (style.display === 'none' || style.visibility === 'hidden') continue

        if (rect.width < 48 || rect.height < 16 || rect.height > MAX_PLATFORM_HEIGHT) continue

        list.push({
            left: rect.left,
            top: rect.top + scrollTop,
            width: rect.width,
            height: rect.height,
        })
    }

    // 去掉几乎重合的平台
    const unique = []
    for (const item of list) {
        const duplicated = unique.some(
            (u) =>
                Math.abs(u.left - item.left) < 3 &&
                Math.abs(u.top - item.top) < 3 &&
                Math.abs(u.width - item.width) < 3
        )
        if (!duplicated) unique.push(item)
    }
    return unique.sort((a, b) => a.top - b.top)
}

function placeCoins(startTop) {
    const candidates = platforms.filter((p) => p.width >= 90 && p.top > startTop + 80)
    const count = Math.min(COIN_COUNT, candidates.length)
    const picks = []
    for (let i = 0; i < count; i += 1) {
        const index = Math.min(candidates.length - 1, Math.floor(((i + 0.6) / count) * candidates.length))
        const platform = candidates[index]
        picks.push({
            x: platform.left + platform.width / 2 - COIN_SIZE / 2,
            // 星星直接坐在元素表面上，不悬空
            y: platform.top - COIN_SIZE - 2,
            collected: false,
        })
    }
    return picks
}

/* ===== 游戏流程 ===== */
async function startGame() {
    if (active.value || !isDesktop()) return
    active.value = true
    won.value = false
    collected.value = 0
    keys.clear()
    squash = 0
    squashVel = 0
    jumpBufferedAt = 0
    dropThroughUntil = 0
    cameraY = window.scrollY
    // 关闭平滑滚动，避免页面平滑动画和逐帧摄像机打架
    document.documentElement.style.scrollBehavior = 'auto'
    setRevealPaused(true)

    await nextTick()
    buildWorld()
    bindGameKeys(true)
    watchWorld()

    lastTime = performance.now()
    rafId = requestAnimationFrame(loop)
}

function buildWorld() {
    platforms = collectPlatforms()
    documentHeight.value = Math.max(document.documentElement.scrollHeight, window.innerHeight)

    const start = platforms.find((p) => p.width >= 140 && p.top > 60) || platforms[0]
    if (start) {
        player.x = start.left + start.width / 2 - PLAYER_SIZE / 2
        player.y = start.top - PLAYER_SIZE
    } else {
        player.x = window.innerWidth / 2
        player.y = window.scrollY + 160
    }
    player.vx = 0
    player.vy = 0
    player.grounded = true
    lastGroundedAt = performance.now()

    coins.value = placeCoins(start ? start.top : 0)
    if (!coins.value.length) {
        coins.value = [{
            x: Math.min(player.x + 90, window.innerWidth - COIN_SIZE - 20),
            y: player.y + PLAYER_SIZE - COIN_SIZE - 2,
            collected: false,
        }]
    }
    total.value = coins.value.length
    render()
}

function stopGame() {
    if (!active.value) return
    active.value = false
    won.value = false
    keys.clear()
    coins.value = []
    if (rafId) cancelAnimationFrame(rafId)
    rafId = null
    if (endingTimer) clearTimeout(endingTimer)
    endingTimer = null
    bindGameKeys(false)
    unwatchWorld()
    document.documentElement.style.scrollBehavior = ''
    setRevealPaused(false)
}

function finishGame() {
    won.value = true
    endingTimer = setTimeout(stopGame, 2600)
}

/* ===== 键盘 ===== */
function onGameKeydown(event) {
    if (!active.value) return
    if (event.key === 'Escape') {
        stopGame()
        return
    }

    // S / Ctrl：下蹲并从当前元素掉下（Ctrl 不拦截默认行为，避免影响浏览器快捷键）
    if (event.code === 'KeyS') {
        event.preventDefault()
        keys.add('crouch')
        return
    }
    if (event.code === 'ControlLeft' || event.code === 'ControlRight') {
        keys.add('crouch')
        return
    }

    const jumpKeys = ['Space', 'ArrowUp', 'KeyW']
    const handled = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space', 'KeyA', 'KeyD', 'KeyW', 'KeyS']
    if (!handled.includes(event.code)) return
    event.preventDefault()

    if (event.code === 'ArrowLeft' || event.code === 'KeyA') keys.add('left')
    if (event.code === 'ArrowRight' || event.code === 'KeyD') keys.add('right')
    if (!event.repeat && jumpKeys.includes(event.code)) {
        jumpBufferedAt = performance.now()
    }
}

function onGameKeyup(event) {
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') keys.delete('left')
    if (event.code === 'ArrowRight' || event.code === 'KeyD') keys.delete('right')
    if (event.code === 'KeyS' || event.code === 'ControlLeft' || event.code === 'ControlRight') keys.delete('crouch')
    // 松开跳跃键时截断上升速度：长按跳得更高
    if (['Space', 'ArrowUp', 'KeyW'].includes(event.code) && player.vy < -6) {
        player.vy *= 0.55
    }
}

function onGameWheel(event) {
    if (active.value) event.preventDefault()
}

function bindGameKeys(on) {
    const method = on ? 'addEventListener' : 'removeEventListener'
    window[method]('keydown', onGameKeydown)
    window[method]('keyup', onGameKeyup)
    window[method]('wheel', onGameWheel, { passive: false })
}

/* ===== 动态碰撞箱：页面变化时重建平台 ===== */
function scheduleRebuild() {
    if (!active.value || rebuildFrame) return
    rebuildFrame = requestAnimationFrame(() => {
        rebuildFrame = null
        platforms = collectPlatforms()
        documentHeight.value = Math.max(document.documentElement.scrollHeight, window.innerHeight)
    })
}

function watchWorld() {
    const root = document.querySelector('.loxi_width')
    if (window.ResizeObserver && root) {
        // 图片加载、字体替换、换行等引起的尺寸变化
        resizeObserver = new ResizeObserver(scheduleRebuild)
        resizeObserver.observe(root)
    }
    if (window.MutationObserver && root) {
        // 动态插入 / 移除的节点（如列表刷新）
        mutationObserver = new MutationObserver(scheduleRebuild)
        mutationObserver.observe(root, { childList: true, subtree: true })
    }
    window.addEventListener('resize', scheduleRebuild)
}

function unwatchWorld() {
    if (resizeObserver) resizeObserver.disconnect()
    if (mutationObserver) mutationObserver.disconnect()
    resizeObserver = null
    mutationObserver = null
    window.removeEventListener('resize', scheduleRebuild)
    if (rebuildFrame) cancelAnimationFrame(rebuildFrame)
    rebuildFrame = null
}

/* ===== 物理与渲染 ===== */
function loop(now) {
    const delta = Math.min(40, now - lastTime)
    lastTime = now
    const step = Math.min(2, delta / 16.6667)

    update(step, now)
    render()
    followCamera()

    rafId = requestAnimationFrame(loop)
}

function update(step, now) {
    // 水平方向：加速 + 摩擦，形成惯性手感
    const dir = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0)
    if (dir !== 0) {
        player.vx += dir * ACCEL * step
        player.vx = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, player.vx))
    } else if (player.vx !== 0) {
        const decel = FRICTION * step
        player.vx = Math.abs(player.vx) <= decel ? 0 : player.vx - Math.sign(player.vx) * decel
    }
    player.x += player.vx * step

    const maxX = Math.max(0, document.documentElement.clientWidth - PLAYER_SIZE)
    if (player.x < 0) {
        player.x = 0
        player.vx = 0
    } else if (player.x > maxX) {
        player.x = maxX
        player.vx = 0
    }

    // 跳跃：输入缓冲 + 土狼时间，手感更宽容
    const canJump = player.grounded || now - lastGroundedAt < COYOTE_MS
    if (jumpBufferedAt && now - jumpBufferedAt < JUMP_BUFFER_MS && canJump) {
        player.vy = -computeJumpSpeed()
        player.grounded = false
        jumpBufferedAt = 0
        lastGroundedAt = -Infinity
        triggerSquash(-0.18)
    }

    // Ctrl 下蹲：从当前平台掉下去
    if (keys.has('crouch') && player.grounded && now > dropThroughUntil) {
        dropThroughUntil = now + DROP_MS
        player.grounded = false
        player.y += 2
        player.vy = 1
    }

    // 重力
    const previousBottom = player.y + PLAYER_SIZE
    player.vy = Math.min(player.vy + GRAVITY * step, 24)
    player.y += player.vy * step
    const bottom = player.y + PLAYER_SIZE

    let landing = null
    if (player.vy > 0 && now > dropThroughUntil) {
        for (const platform of platforms) {
            if (player.x + PLAYER_SIZE <= platform.left + 2) continue
            if (player.x >= platform.left + platform.width - 2) continue
            if (previousBottom <= platform.top + 1 && bottom >= platform.top) {
                if (!landing || platform.top < landing.top) landing = platform
            }
        }
    }

    if (landing) {
        if (player.vy > 6) triggerSquash(Math.min(0.32, 0.1 + player.vy * 0.012))
        player.y = landing.top - PLAYER_SIZE
        player.vy = 0
        player.grounded = true
    } else {
        player.grounded = false
    }

    // 页面底部兜底
    const floor = documentHeight.value - PLAYER_SIZE
    if (player.y > floor) {
        player.y = floor
        player.vy = 0
        player.grounded = true
    }

    if (player.grounded) lastGroundedAt = now
    crouching = keys.has('crouch') && player.grounded

    // Q 弹：弹簧回弹形变
    squashVel += (-squash * 0.3 - squashVel * 0.2) * step
    squash += squashVel * step
    squash = Math.max(-0.35, Math.min(0.4, squash))

    checkCoins()
}

function triggerSquash(value) {
    squash = value
    squashVel = 0
}

/**
 * 起跳高度自适应：优先找出角色正上方（水平重叠）的最近平台，
 * 没有正上方平台时再找水平可达范围内的最近平台；
 * 按距离换算初速度且不做上限截断，确保一定能够到上方已有的元素。
 */
function computeJumpSpeed() {
    const bottom = player.y + PLAYER_SIZE
    const left = player.x
    const right = player.x + PLAYER_SIZE

    let nearestOverlap = Infinity
    let nearestSide = Infinity
    for (const platform of platforms) {
        if (platform.top >= bottom - 2) continue
        const gap = bottom - platform.top
        if (platform.left <= right && platform.left + platform.width >= left) {
            if (gap < nearestOverlap) nearestOverlap = gap
            continue
        }
        if (platform.left + platform.width < left - JUMP_REACH_X || platform.left > right + JUMP_REACH_X) continue
        if (gap < nearestSide) nearestSide = gap
    }

    const nearestGap = Number.isFinite(nearestOverlap) ? nearestOverlap : nearestSide
    if (!Number.isFinite(nearestGap)) return JUMP_SPEED

    // v = √(2gh)，额外留一点余量抵消离散积分的损耗
    const height = nearestGap + JUMP_MARGIN
    const speed = Math.sqrt(2 * GRAVITY * height) * 1.06
    return Math.max(MIN_JUMP_SPEED, speed)
}

function checkCoins() {
    const centerX = player.x + PLAYER_SIZE / 2
    const centerY = player.y + PLAYER_SIZE / 2

    for (const coin of coins.value) {
        if (coin.collected) continue
        const dx = centerX - (coin.x + COIN_SIZE / 2)
        const dy = centerY - (coin.y + COIN_SIZE / 2)
        if (dx * dx + dy * dy < 34 * 34) {
            coin.collected = true
            collected.value += 1
            if (collected.value === total.value) finishGame()
        }
    }
}

function render() {
    const el = playerEl.value
    if (!el) return

    // 形变以脚底为原点，保证站台时不会浮空
    const crouchY = crouching ? 0.72 : 1
    const crouchX = crouching ? 1.12 : 1
    const scaleY = (1 - squash) * crouchY
    const scaleX = (1 + squash * 0.7) * crouchX

    el.style.transform =
        `translate3d(${player.x}px, ${player.y}px, 0) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`
}

// 摄像机：让角色保持在视口中部偏下
function followCamera() {
    const target = player.y - window.innerHeight * 0.55
    const maxScroll = Math.max(0, documentHeight.value - window.innerHeight)
    const next = Math.max(0, Math.min(maxScroll, target))

    if (Math.abs(next - cameraY) > 0.5) {
        cameraY += (next - cameraY) * 0.16
        window.scrollTo(0, cameraY)
    }
}

onMounted(() => {
    window.addEventListener('keydown', onSecretKeydown)
})

onBeforeUnmount(() => {
    window.removeEventListener('keydown', onSecretKeydown)
    hideHint()
    stopGame()
})
</script>

<template>
    <Teleport to="body">
        <div v-if="active" class="runner_layer" :style="{ height: `${documentHeight}px` }">
            <div ref="playerEl" class="runner_player"
                :style="{ width: `${PLAYER_SIZE}px`, height: `${PLAYER_SIZE}px` }">
                <img :src="assets.runner || assets.avatar" alt="" class="runner_avatar" draggable="false">
            </div>

            <span v-for="(coin, index) in coins" :key="index" v-show="!coin.collected" class="runner_coin"
                :style="{ left: `${coin.x}px`, top: `${coin.y}px` }">★</span>
        </div>

        <div v-if="active && !won" class="runner_hud">
            <span class="runner_score">{{ t('runner.score', { collected, total }) }}</span>
            <span class="runner_tip">{{ t('runner.controls') }}</span>
        </div>

        <div v-if="won" class="runner_win">
            <div class="runner_win_title">{{ t('runner.win') }}</div>
            <div class="runner_win_sub">{{ t('runner.winSub') }}</div>
        </div>

        <!-- 键盘输入时展示彩蛋触发步骤 -->
        <Transition name="runner_hint">
            <div v-if="hintVisible && !active" class="runner_hint">
                <div class="runner_hint_head">{{ t('runner.hintTitle') }}</div>
                <div class="runner_hint_steps">
                    <span v-for="(chip, index) in KONAMI_CHIPS" :key="index"
                        :class="['runner_hint_chip', { is_done: index < hintProgress }]">{{ chip }}</span>
                </div>
                <div class="runner_hint_tip">{{ t('runner.hintTip') }}</div>
            </div>
        </Transition>
    </Teleport>
</template>

<style scoped>
.runner_layer {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    z-index: 1800;
    cursor: default;
    user-select: none;
}

.runner_player {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    transform-origin: 50% 100%;
    will-change: transform;
}

/* 透明底人物图：去掉圆形底与描边，只保留角色本身 */
.runner_avatar {
    width: 100%;
    height: 100%;
    object-fit: contain;
    pointer-events: none;
    user-select: none;
}

.runner_coin {
    position: absolute;
    font-size: 18px;
    line-height: 1;
    color: var(--theme-color);
    pointer-events: none;
    animation: runner-float 2.2s ease-in-out infinite;
}

@keyframes runner-float {
    0%,
    100% {
        transform: translateY(0);
    }

    50% {
        transform: translateY(-4px);
    }
}

.runner_hud {
    position: fixed;
    top: 14px;
    left: 50%;
    z-index: 1900;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 8px 16px;
    font-size: 13px;
    color: var(--text-color);
    background-color: var(--background-color-navbar);
    border-radius: var(--border-radius);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
    box-shadow: rgba(0, 0, 0, 0.12) 0 2px 10px;
    transform: translateX(-50%);
    pointer-events: none;
}

.runner_score {
    font-family: 'Poppins SemiBold', 'GenSenRounded-B';
    color: var(--theme-color);
}

.runner_tip {
    font-size: 12px;
    color: #9a9a9a;
}

.runner_win {
    position: fixed;
    inset: 0;
    z-index: 2000;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    background-color: rgba(255, 255, 255, 0.55);
    -webkit-backdrop-filter: blur(4px);
    backdrop-filter: blur(4px);
    pointer-events: none;
}

.runner_win_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 32px;
    color: var(--theme-color);
}

.runner_win_sub {
    font-size: 13px;
    color: #7a7a7a;
}

.runner_hint {
    position: fixed;
    left: 18px;
    bottom: 18px;
    z-index: 1500;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 14px;
    color: var(--text-color);
    background-color: var(--background-color-navbar);
    border-radius: var(--border-radius);
    -webkit-backdrop-filter: blur(10px);
    backdrop-filter: blur(10px);
    box-shadow: rgba(0, 0, 0, 0.12) 0 2px 10px;
    pointer-events: none;
}

.runner_hint_head {
    font-size: 12px;
    font-weight: 600;
    color: var(--theme-color);
}

.runner_hint_steps {
    display: flex;
    gap: 4px;
}

.runner_hint_chip {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    font-size: 12px;
    color: #9a958e;
    background-color: var(--theme-color-3);
    border-radius: 6px;
    transition: color var(--duration-fast) var(--ease-out),
        background-color var(--duration-fast) var(--ease-out);
}

.runner_hint_chip.is_done {
    color: var(--background-color);
    background-color: var(--theme-color);
}

.runner_hint_tip {
    font-size: 11px;
    color: #9a958e;
}

.runner_hint-enter-active,
.runner_hint-leave-active {
    transition: opacity var(--duration-base) var(--ease-out),
        transform var(--duration-base) var(--ease-out),
        filter var(--duration-base) var(--ease-out);
}

.runner_hint-enter-from,
.runner_hint-leave-to {
    opacity: 0;
    filter: blur(var(--motion-blur));
    transform: translateY(8px);
}
</style>
