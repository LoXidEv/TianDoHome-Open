<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import config from '@/config'

/**
 * 萌萌计数器：固定在网站顶部居中展示。
 * 页面与图片都加载完成后出现，展示时长由 features.moeCounter.showDuration 控制，
 * 结束后模糊渐隐；每次访问只展示一次。
 */
const moeCounter = computed(() => (config.features && config.features.moeCounter) || {})

const counterImg = ref(null)
const imageReady = ref(false)
const pageLoaded = ref(false)
const visible = ref(false)
const shown = ref(false)

let onPageLoad = null
let timer = null

// 页面与计数器图片都就绪后展示
function showCounter() {
    if (!moeCounter.value.enabled || shown.value) return
    if (!imageReady.value || !pageLoaded.value) return
    shown.value = true
    visible.value = true
    const duration = Number(moeCounter.value.showDuration) || 5000
    timer = setTimeout(() => {
        visible.value = false
    }, duration)
}

function onCounterLoad() {
    imageReady.value = true
    showCounter()
}

onMounted(() => {
    if (!moeCounter.value.enabled) return
    // 图片已在缓存中时 @load 不会再触发，这里补一次判断
    const img = counterImg.value
    if (img && img.complete && img.naturalWidth) imageReady.value = true

    onPageLoad = () => {
        pageLoaded.value = true
        showCounter()
    }
    if (document.readyState === 'complete') onPageLoad()
    else window.addEventListener('load', onPageLoad, { once: true })
})

onBeforeUnmount(() => {
    if (onPageLoad) window.removeEventListener('load', onPageLoad)
    if (timer) clearTimeout(timer)
})
</script>

<template>
    <Transition name="moe_bubble">
        <div v-show="visible" class="moe_counter" role="status">
            <img v-if="moeCounter.enabled" ref="counterImg" :src="moeCounter.src" alt="Moe Counter"
                class="moe_counter_image" @load="onCounterLoad">
        </div>
    </Transition>
</template>

<style scoped>
.moe_counter {
    position: fixed;
    top: 16px;
    left: 0;
    right: 0;
    z-index: 999;
    width: fit-content;
    max-width: min(92vw, 420px);
    margin: 0 auto;
    padding: 12px 14px;
    border-radius: var(--border-radius);
    background-color: var(--background-color-navbar);
    box-shadow: rgba(0, 0, 0, 0.16) 0 1px 4px;
    -webkit-backdrop-filter: blur(2px);
    backdrop-filter: blur(2px);
    transition: transform 0.28s var(--ease-out), top 0.3s var(--ease-out);
}

/* 顶部面包屑提示展示期间下移，避免与计数器重叠 */
html.has-top-notice .moe_counter {
    top: 76px;
}

.moe_counter_image {
    display: block;
    width: 100%;
    height: auto;
    user-select: none;
    /* 像素风格计数器保持清晰 */
    image-rendering: pixelated;
}

.moe_bubble-enter-active {
    transform-origin: top center;
    transition:
        opacity 0.24s var(--ease-out),
        transform 0.32s var(--ease-out);
}

.moe_bubble-enter-from {
    opacity: 0;
    transform: translateY(-6px) scale(0.5);
}

/* 消失：模糊渐隐 */
.moe_bubble-leave-active {
    transition:
        opacity 0.32s var(--ease-out),
        filter 0.32s var(--ease-out);
}

.moe_bubble-leave-to {
    opacity: 0;
    filter: blur(var(--motion-blur));
}
</style>
