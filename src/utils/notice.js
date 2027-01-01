import { reactive } from 'vue'

/**
 * 全局顶部面包屑提示：
 * - 所有后端操作、保存结果、错误与加载提示统一用它展示；
 * - 固定出现在页面顶部居中，面包屑形式：站点名 / 分区 / 消息；
 * - 展示期间给 <html> 加 .has-top-notice，计数器会主动下移避让；
 * - 可传 id 标记提示归属（如页面加载提示），hideNotice(id) 只收起自己的提示，
 *   避免页面切换时把别的页面刚显示的加载提示误关掉。
 */
export const noticeState = reactive({
    visible: false,
    crumbs: [],
    tone: 'info', // info | success | error | loading
    persistent: false,
    id: '',
})

let hideTimer = null

function syncRootClass() {
    if (typeof document === 'undefined') return
    document.documentElement.classList.toggle('has-top-notice', noticeState.visible)
}

/** 展示一条顶部面包屑提示 */
export function showNotice(message, options = {}) {
    const {
        tone = 'info',
        crumbs,
        duration,
        persistent = tone === 'loading',
        section = '',
        id = '',
    } = options

    if (hideTimer) {
        clearTimeout(hideTimer)
        hideTimer = null
    }

    let nextCrumbs = Array.isArray(crumbs) ? crumbs.filter(Boolean) : []
    if (!nextCrumbs.length) nextCrumbs = [section, message].filter(Boolean)
    if (!nextCrumbs.length) nextCrumbs = [String(message || '')]

    noticeState.crumbs = nextCrumbs.map((item) => String(item))
    noticeState.tone = tone
    noticeState.persistent = persistent
    noticeState.id = id ? String(id) : ''
    noticeState.visible = true
    syncRootClass()

    if (!persistent) {
        const wait = Number(duration) || (tone === 'error' ? 4200 : 3200)
        hideTimer = setTimeout(() => {
            hideNotice()
        }, wait)
    }
}

/** 收起当前提示；传 id 时仅在当前提示属于该来源时才收起 */
export function hideNotice(id) {
    if (id !== undefined && noticeState.id && noticeState.id !== String(id)) return
    if (hideTimer) {
        clearTimeout(hideTimer)
        hideTimer = null
    }
    noticeState.visible = false
    noticeState.id = ''
    syncRootClass()
}
