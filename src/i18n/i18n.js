import { createI18n } from 'vue-i18n'
import config, { deepMerge } from '@/config'
import { setApiTranslator } from '@/utils/api'
import builtinMessages from './builtin'

// 自动加载 src/i18n/locales 下的所有语言包，作为本地默认文案
const localeModules = import.meta.glob('./locales/*.json', { eager: true })

/** 本地静态语言包（内容文案） */
export const localeDefaults = {}
for (const [path, module] of Object.entries(localeModules)) {
    const code = path.match(/([^/]+)\.json$/)?.[1]
    if (code) localeDefaults[code] = module.default
}

/** 合并后的完整多语言消息；内置界面文案始终以代码为准 */
export function buildMessages() {
    const messages = {}
    for (const code of Object.keys(localeDefaults)) {
        const base = localeDefaults[code] || {}
        messages[code] = builtinMessages[code] ? deepMerge(base, builtinMessages[code]) : base
    }
    return messages
}

const availableLocales = Object.keys(localeDefaults)
const defaultLocale = config.site.defaultLocale

/** 读取已保存的语言选择（无效值视为未选择） */
function readStoredLocale() {
    const stored = localStorage.getItem('lang')
    return stored && availableLocales.includes(stored) ? stored : ''
}

/** 按浏览器语言匹配可用语言代码，未匹配返回空字符串 */
function detectBrowserLocale() {
    const candidates =
        typeof navigator !== 'undefined' ? [navigator.language, ...(navigator.languages || [])] : []
    for (const raw of candidates) {
        const lang = String(raw || '').toLowerCase()
        if (!lang) continue
        if (lang.startsWith('zh')) {
            const traditional =
                lang.startsWith('zh-tw') ||
                lang.startsWith('zh-hk') ||
                lang.startsWith('zh-mo') ||
                lang.includes('hant')
            if (traditional && availableLocales.includes('tc')) return 'tc'
            if (availableLocales.includes('zh')) return 'zh'
        }
        const short = lang.split('-')[0]
        if (availableLocales.includes(short)) return short
    }
    return ''
}

const browserLocale = detectBrowserLocale()

export const i18n = createI18n({
    legacy: false,
    locale: readStoredLocale() || browserLocale || defaultLocale,
    fallbackLocale: config.site.fallbackLocale || defaultLocale,
    messages: buildMessages(),
})

// 把翻译函数注入 API 工具（避免 api 与 i18n 循环依赖）
setApiTranslator((key, params) => (i18n.global.te(key) ? i18n.global.t(key, params) : ''))

/** 重新应用语言包（开发模式热更新时调用） */
export function reloadMessages() {
    const next = buildMessages()
    for (const code of Object.keys(next)) {
        i18n.global.setLocaleMessage(code, next[code])
    }
}

// 开发模式热更新：修改语言包 json 后无需刷新浏览器
if (import.meta.hot) {
    import.meta.hot.accept(Object.keys(localeModules), (modules) => {
        Object.keys(localeModules).forEach((path, index) => {
            const code = path.match(/([^/]+)\.json$/)?.[1]
            if (code && modules[index]) localeDefaults[code] = modules[index].default
        })
        reloadMessages()
    })
}
