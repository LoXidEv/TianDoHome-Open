import { ref, watch } from 'vue'

/**
 * 视差欣赏模式：
 * 隐藏全部页面内容（仅保留导航栏），单独欣赏全站视差背景。
 * 选择会写入 localStorage，下次访问沿用。
 */
const STORAGE_KEY = 'tian:parallax-view'

function readStored() {
    try {
        return localStorage.getItem(STORAGE_KEY)
    } catch {
        return null
    }
}

export const parallaxViewEnabled = ref(readStored() === 'on')

function applyClass() {
    if (typeof document === 'undefined') return
    document.documentElement.classList.toggle('parallax-view', parallaxViewEnabled.value)
}

export function setParallaxView(enabled) {
    parallaxViewEnabled.value = enabled
    try {
        localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off')
    } catch {
        // 隐私模式下无法写入时忽略，仅本次会话生效
    }
}

applyClass()
watch(parallaxViewEnabled, applyClass)
