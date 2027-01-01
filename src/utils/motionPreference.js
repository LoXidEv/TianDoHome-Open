import { ref, watch } from 'vue'

/**
 * 滚动动效偏好：
 * 只控制「内容滚动时」的模糊显现 / 消失动画，不影响页面切换与鼠标视差。
 * 选择会写入 localStorage，下次访问直接生效，也不再弹出询问框。
 */
const STORAGE_KEY = 'tian:scroll-motion'

function readStored() {
    try {
        return localStorage.getItem(STORAGE_KEY)
    } catch {
        return null
    }
}

const stored = readStored()

// 默认开启（移动端同样保留模糊动效）；只有明确存过 'off' 才关闭
export const scrollMotionEnabled = ref(stored !== 'off')
// 是否已经回答过询问框
export const scrollMotionAnswered = ref(stored === 'on' || stored === 'off')

function applyClass() {
    if (typeof document === 'undefined') return
    document.documentElement.classList.toggle('scroll-motion-off', !scrollMotionEnabled.value)
}

export function setScrollMotion(enabled) {
    scrollMotionEnabled.value = enabled
    scrollMotionAnswered.value = true
    try {
        localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off')
    } catch {
        // 隐私模式下无法写入时忽略，仅本次会话生效
    }
}

applyClass()
watch(scrollMotionEnabled, applyClass)
