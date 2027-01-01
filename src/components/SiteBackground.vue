<script setup>
import { computed, onBeforeUnmount, onMounted } from 'vue'
import config from '@/config'
import { parallaxViewEnabled } from '@/utils/parallaxView'

/**
 * 全站视差背景：固定铺满整个窗口（不随内容滚动），位于所有页面内容之后。
 * 桌面用鼠标位置驱动分层位移；触屏设备改用陀螺仪（deviceorientation），
 * iOS 13+ 需在首次触摸时授权。
 *
 * 图层字段（website.jsonc → parallax.layers）：
 *   src       图片地址（建议透明 PNG / WebP）
 *   depth     鼠标视差强度（0~1，越大越靠前）
 *   z         层级
 *   scale     缩放系数（默认 1.05，避免位移后露边）
 *   position  object-position（默认 center）
 */
const parallax = config.parallax || {}
const mouseStrength = parallax.mouseStrength ?? 24
// 背景整体不透明度：默认半透明，保证页面内容可读；欣赏视差时恢复完整显示
const baseOpacity = typeof parallax.opacity === 'number' ? parallax.opacity : 0.45
// 背景模糊半径（px）：让背景退到内容之后；欣赏视差时恢复清晰
const baseBlur = typeof parallax.blur === 'number' ? parallax.blur : 6

const layers = computed(() =>
    (parallax.layers || []).filter((layer) => layer && layer.src && layer.enabled !== false)
)

const backgroundOpacity = computed(() => (parallaxViewEnabled.value ? 1 : baseOpacity))
const backgroundBlur = computed(() => (parallaxViewEnabled.value ? 0 : baseBlur))

const layerEls = []
let frame = null
let pointerX = 0
let pointerY = 0

const reduceMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

// 触屏设备：没有鼠标，改用陀螺仪（deviceorientation）驱动分层视差
const coarsePointer =
    typeof window !== 'undefined' &&
    !!window.matchMedia &&
    window.matchMedia('(hover: none) and (pointer: coarse)').matches

// 陀螺仪基准：以首次读数为中性姿态，避免不同握持角度造成偏移
let gyroBase = null
// iOS 授权入口（等待首次触摸触发）；组件卸载时需要清理
let pendingGyroRequest = null
// 倾斜多少度达到最大位移
const GYRO_MAX_TILT = 25

function setLayerEl(el, index) {
    layerEls[index] = el
}

function update() {
    frame = null
    layers.value.forEach((layer, index) => {
        const el = layerEls[index]
        if (!el) return

        const depth = layer.depth ?? 0.2
        const scale = layer.scale ?? 1.05

        // 始终固定在窗口：只有鼠标 / 陀螺仪产生的分层位移，不跟随内容滚动
        const mouseX = pointerX * depth * mouseStrength
        const mouseY = pointerY * depth * mouseStrength * 0.6

        el.style.transform = `translate3d(${mouseX.toFixed(2)}px, ${mouseY.toFixed(2)}px, 0) scale(${scale})`
    })
}

function schedule() {
    if (frame !== null) return
    frame = requestAnimationFrame(update)
}

function onPointerMove(event) {
    if (event.pointerType && event.pointerType !== 'mouse') return
    pointerX = Math.max(-1, Math.min(1, (event.clientX / window.innerWidth - 0.5) * 2))
    pointerY = Math.max(-1, Math.min(1, (event.clientY / window.innerHeight - 0.5) * 2))
    schedule()
}

function resetPointer() {
    pointerX = 0
    pointerY = 0
    schedule()
}

// 设备倾斜 → 视差位移；按屏幕旋转角度换算横竖屏
function onDeviceOrientation(event) {
    if (event.beta === null || event.gamma === null) return
    if (!gyroBase) {
        gyroBase = { beta: event.beta, gamma: event.gamma }
        return
    }

    const dx = Math.max(-1, Math.min(1, (event.gamma - gyroBase.gamma) / GYRO_MAX_TILT))
    const dy = Math.max(-1, Math.min(1, (event.beta - gyroBase.beta) / GYRO_MAX_TILT))

    let targetX = dx
    let targetY = dy
    const angle = (window.screen && window.screen.orientation && window.screen.orientation.angle) || 0
    if (angle === 90) {
        targetX = dy
        targetY = -dx
    } else if (angle === 180) {
        targetX = -dx
        targetY = -dy
    } else if (angle === 270) {
        targetX = -dy
        targetY = dx
    }

    // 低通滤波，抵消陀螺仪抖动
    pointerX += (targetX - pointerX) * 0.25
    pointerY += (targetY - pointerY) * 0.25
    schedule()
}

function enableGyro() {
    if (!coarsePointer || reduceMotion) return
    const OrientationEvent = window.DeviceOrientationEvent
    if (!OrientationEvent) return

    if (typeof OrientationEvent.requestPermission === 'function') {
        // iOS 13+ 必须在用户手势中申请授权
        pendingGyroRequest = () => {
            window.removeEventListener('pointerdown', pendingGyroRequest)
            pendingGyroRequest = null
            OrientationEvent.requestPermission()
                .then((state) => {
                    if (state === 'granted') {
                        window.addEventListener('deviceorientation', onDeviceOrientation, { passive: true })
                    }
                })
                .catch(() => {
                    // 用户拒绝授权时保持静态背景
                })
        }
        window.addEventListener('pointerdown', pendingGyroRequest, { passive: true })
    } else {
        // Android 等无需授权，直接监听
        window.addEventListener('deviceorientation', onDeviceOrientation, { passive: true })
    }
}

onMounted(() => {
    update()
    if (!reduceMotion) {
        window.addEventListener('pointermove', onPointerMove, { passive: true })
        document.addEventListener('mouseleave', resetPointer)
        enableGyro()
    }
})

onBeforeUnmount(() => {
    window.removeEventListener('pointermove', onPointerMove)
    document.removeEventListener('mouseleave', resetPointer)
    window.removeEventListener('deviceorientation', onDeviceOrientation)
    if (pendingGyroRequest) window.removeEventListener('pointerdown', pendingGyroRequest)
    if (frame !== null) cancelAnimationFrame(frame)
})
</script>

<template>
    <div v-if="parallax.enabled !== false && layers.length" class="site_background" aria-hidden="true"
        :style="{ opacity: backgroundOpacity, filter: `blur(${backgroundBlur}px)` }">
        <img v-for="(layer, index) in layers" :key="layer.id || index" :ref="(el) => setLayerEl(el, index)"
            :src="layer.src" :class="['site_background_layer', layer.className]" :style="{
                zIndex: layer.z ?? index + 1,
                objectPosition: layer.position || 'center',
                opacity: layer.opacity ?? 1,
            }" alt="" loading="lazy">
    </div>
</template>

<style scoped>
.site_background {
    position: fixed;
    /* 向外多留一圈，避免模糊后视口边缘出现白边 */
    inset: -30px;
    z-index: -1;
    overflow: hidden;
    pointer-events: none;
    background-color: var(--background-color);
    transition:
        opacity var(--duration-base) var(--ease-out),
        filter var(--duration-base) var(--ease-out);
}

.site_background_layer {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    user-select: none;
    pointer-events: none;
    will-change: transform;
}
</style>
