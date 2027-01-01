import { createApp, watch } from 'vue'
import App from './App.vue'
import router, { prefetchRouteViews } from './router'
import '@/assets/main.css'
// animate.css 仍供 Navbar 的入场动画使用
import 'animate.css'
import { i18n } from '@/i18n/i18n'
import config, { applyTheme, applySiteMeta } from '@/config'
import { scrollMotionEnabled } from '@/utils/motionPreference'

// 站点配置与语言包直接使用本地静态文件；进入博客页时再按需加载文章
applyTheme()
applySiteMeta()

const app = createApp(App)

/**
 * v-reveal：滚动进入可视区时「折叠展开 + 去模糊」显现；
 * 离开视口时反向播放同样的模糊折叠动画。
 *
 * 实现说明：
 * 使用布局坐标（offsetTop / offsetHeight）而不是 IntersectionObserver，
 * 避免元素自身的 transform 影响相交判断，从而修复消失时反复弹跳的问题。
 *
 * 动画顺序不区分组件：同一批进入可视区的元素按文档位置（从上到下）
 * 依次出现，间隔取自 theme.jsonc 的 motionStagger。
 *
 * 用法：
 *   v-reveal
 */
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const revealTargets = new Set()
let revealFrame = null
let revealObserving = false
let lastScrollTop = 0

// 统一的依次出现间隔（毫秒）：每次计算时读取，改动配置后无需刷新即可生效
function getStagger() {
    return Number.parseInt(config.theme.motionStagger, 10) || 70
}

/** 累加 offsetTop，得到元素相对文档的布局位置（不受 transform 影响） */
function getLayoutTop(el) {
    let top = 0
    let node = el
    while (node) {
        top += node.offsetTop
        node = node.offsetParent
    }
    return top
}

function updateRevealTargets() {
    revealFrame = null
    // 用户关闭滚动动效后不再计算，元素由 CSS 直接常显
    if (!scrollMotionEnabled.value) return
    const scrollTop = window.scrollY || window.pageYOffset
    const viewport = window.innerHeight
    // 上下各留 10% 缓冲区：动画在窗口内可见区域完成
    const topLine = scrollTop + viewport * 0.1
    const bottomLine = scrollTop + viewport * 0.9
    const entering = []

    revealTargets.forEach((el) => {
        const top = getLayoutTop(el)
        const bottom = top + el.offsetHeight
        const visible = bottom > topLine && top < bottomLine

        if (visible) {
            if (!el.classList.contains('is-visible')) entering.push({ el, top })
            return
        }

        // 消失时不延迟，立即反向播放
        el.style.transitionDelay = ''
        // 根据离开方向决定反向位移，避免元素被移回可视区导致抖动
        el.style.setProperty(
            '--reveal-shift',
            top < topLine ? 'calc(var(--motion-distance) * -1)' : 'var(--motion-distance)'
        )
        el.classList.remove('is-visible')
    })

    // 不区分组件：统一按文档位置从上到下依次出现
    // 快速滚动时取消错峰延迟，避免动画跟不上滚动
    const scrollDelta = Math.abs(scrollTop - lastScrollTop)
    lastScrollTop = scrollTop
    const batchStagger = scrollDelta > 40 ? 0 : getStagger()
    entering.sort((a, b) => a.top - b.top)
    entering.forEach((item, index) => {
        item.el.style.transitionDelay = `${Math.min(index, 8) * batchStagger}ms`
        item.el.classList.add('is-visible')
    })
}

function scheduleRevealUpdate() {
    if (revealFrame !== null) return
    revealFrame = requestAnimationFrame(updateRevealTargets)
}

function bindRevealListeners() {
    if (revealObserving) return
    revealObserving = true
    window.addEventListener('scroll', scheduleRevealUpdate, { passive: true })
    window.addEventListener('resize', scheduleRevealUpdate)
    window.addEventListener('load', scheduleRevealUpdate)

    // 图片 / 字体加载导致布局变化时重新计算
    if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(scheduleRevealUpdate)
        observer.observe(document.body)
    }
}

const reveal = {
    mounted(el) {
        if (reducedMotion.matches) return

        el.classList.add('reveal-item')
        revealTargets.add(el)
        bindRevealListeners()
        scheduleRevealUpdate()
    },
    unmounted(el) {
        revealTargets.delete(el)
    },
}

app.directive('reveal', reveal)

// 重新开启滚动动效时，立即按当前视口补一次计算
watch(scrollMotionEnabled, () => scheduleRevealUpdate())

/* ===== 按钮近距离感应 =====
 * 鼠标进入按钮周围 BUTTON_NEAR_RADIUS 的范围时，
 * 按距离写入 --button-near（0~1），由 CSS 渐变出背景覆盖效果。
 */
const BUTTON_NEAR_RADIUS = 64
let buttonNearFrame = null
let buttonPointerX = 0
let buttonPointerY = 0

function updateButtonNear() {
    buttonNearFrame = null
    document.querySelectorAll('.loxi_button').forEach((el) => {
        const rect = el.getBoundingClientRect()
        // 鼠标到按钮矩形的最近距离（在按钮内部为 0）
        const dx = Math.max(rect.left - buttonPointerX, 0, buttonPointerX - rect.right)
        const dy = Math.max(rect.top - buttonPointerY, 0, buttonPointerY - rect.bottom)
        const distance = Math.hypot(dx, dy)
        const near = distance >= BUTTON_NEAR_RADIUS ? 0 : 1 - distance / BUTTON_NEAR_RADIUS
        el.style.setProperty('--button-near', near.toFixed(3))
    })
}

function scheduleButtonNear(event) {
    if (event.pointerType && event.pointerType !== 'mouse') return
    buttonPointerX = event.clientX
    buttonPointerY = event.clientY
    if (buttonNearFrame !== null) return
    buttonNearFrame = requestAnimationFrame(updateButtonNear)
}

function resetButtonNear() {
    document.querySelectorAll('.loxi_button').forEach((el) => {
        el.style.removeProperty('--button-near')
    })
}

if (!reducedMotion.matches) {
    window.addEventListener('pointermove', scheduleButtonNear, { passive: true })
    document.addEventListener('mouseleave', resetButtonNear)
    window.addEventListener('blur', resetButtonNear)
}

app.use(router)
app.use(i18n)

// 直接使用本地静态配置挂载应用；进站不再请求任何数据，文章在进入博客页时按需加载
try {
    app.mount('#app')
    // 首屏完成后空闲时预取各页面代码块，切换页面无需等待加载
    prefetchRouteViews()
} catch (error) {
    console.error('[boot] 应用初始化失败：', error)
}
