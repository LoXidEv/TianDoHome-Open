/**
 * 前后端通信工具：
 * - 默认与站点同源（/api/*），适合 Vercel 前后端一体部署；
 * - 设置 VITE_API_BASE（如 https://api.example.com）即可前后端分离部署；
 * - 登录令牌保存在 localStorage，自动附带 Authorization: Bearer。
 */
import { ref } from 'vue'

const RAW_BASE = import.meta.env.VITE_API_BASE || ''

// i18n 在模块初始化后再注入翻译函数，避免 api → i18n → config → api 的循环依赖
let translateMessage = null

export function setApiTranslator(translator) {
    translateMessage = typeof translator === 'function' ? translator : null
}
export const API_BASE = RAW_BASE.replace(/\/+$/, '')

const TOKEN_KEY = 'tian:dashboard-token'

export function apiUrl(path) {
    const normalized = path.startsWith('/') ? path : `/${path}`
    return `${API_BASE}${normalized}`
}

/** 订阅流地址：同源部署时为 /feed.xml，分离部署时走 API 服务的 /api/feed */
export const feedUrl = API_BASE ? `${API_BASE}/api/feed` : '/feed.xml'

function readToken() {
    try {
        return localStorage.getItem(TOKEN_KEY) || ''
    } catch {
        return ''
    }
}

// 响应式登录状态：导航栏等组件据此展示后台入口
export const authToken = ref(readToken())

if (typeof window !== 'undefined') {
    // 其它标签页登录 / 退出时同步状态
    window.addEventListener('storage', (event) => {
        if (event.key === TOKEN_KEY) authToken.value = event.newValue || ''
    })
}

export function getToken() {
    return authToken.value
}

export function setToken(token) {
    const value = token ? String(token) : ''
    authToken.value = value
    try {
        if (value) localStorage.setItem(TOKEN_KEY, value)
        else localStorage.removeItem(TOKEN_KEY)
    } catch {
        // 忽略隐私模式等存储失败
    }
}

export function clearToken() {
    setToken('')
}

export async function fetchJson(path, options = {}, timeout = 8000) {
    const { method = 'GET', body, auth = true, headers: extraHeaders, ...rest } = options
    const headers = { ...(extraHeaders || {}) }
    if (body !== undefined) headers['Content-Type'] = headers['Content-Type'] || 'application/json'
    if (auth) {
        const token = getToken()
        if (token) headers.Authorization = `Bearer ${token}`
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeout)
    try {
        const response = await fetch(apiUrl(path), {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: controller.signal,
            ...rest,
        })
        let data = null
        try {
            data = await response.json()
        } catch {
            data = null
        }
        if (!response.ok) {
            const translated = translateMessage
                ? translateMessage('api.requestFailed', { status: response.status })
                : ''
            const fallback = translated || `Request failed (${response.status})`
            const error = new Error((data && data.error) || fallback)
            error.status = response.status
            if (data && data.reason) error.reason = data.reason
            throw error
        }
        return data
    } finally {
        clearTimeout(timer)
    }
}
