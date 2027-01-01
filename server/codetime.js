/**
 * CodeTime 编程时长：
 * 服务端代为请求 codetime.dev 的公开 shield 接口，解析为分钟数后返回，
 * 并做短时内存缓存，避免每次打开页面都打到上游。
 */
const CODETIME_UID = process.env.CODETIME_UID || ''
const UPSTREAM = 'https://codetime.dev/v3/users/shield'
const CACHE_TTL = 5 * 60 * 1000

let cache = { at: 0, data: null }

function parseMinutes(message) {
    const text = String(message || '')
    const hours = /(\d+)\s*hrs?/i.exec(text)
    const mins = /(\d+)\s*mins?/i.exec(text)
    if (!hours && !mins) return null
    return (hours ? Number(hours[1]) * 60 : 0) + (mins ? Number(mins[1]) : 0)
}

function upstreamError(message) {
    const error = new Error(message)
    error.status = 502
    return error
}

export async function getCodingTime() {
    if (!CODETIME_UID) throw upstreamError('未配置 CODETIME_UID')
    if (cache.data && Date.now() - cache.at < CACHE_TTL) return cache.data

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    try {
        const response = await fetch(`${UPSTREAM}?uid=${encodeURIComponent(CODETIME_UID)}`, {
            headers: { accept: 'application/json' },
            signal: controller.signal,
        })
        if (!response.ok) throw upstreamError('CodeTime 数据获取失败')
        const payload = await response.json()
        const minutes = parseMinutes(payload && payload.message)
        if (minutes === null) {
            const isPrivate = payload && payload.message === 'private'
            throw upstreamError(isPrivate ? 'CodeTime 数据未公开' : 'CodeTime 数据解析失败')
        }
        const data = {
            minutes,
            hours: Math.floor(minutes / 60),
            updatedAt: new Date().toISOString(),
        }
        cache = { at: Date.now(), data }
        return data
    } catch (error) {
        if (error && error.status) throw error
        throw upstreamError('CodeTime 数据获取失败')
    } finally {
        clearTimeout(timer)
    }
}
