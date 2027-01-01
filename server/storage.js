import fs from 'node:fs/promises'
import path from 'node:path'

/**
 * 存储层：优先使用 Upstash Redis REST（Vercel KV / 全球可访问的托管 Redis），
 * 未配置环境变量时退回本地 JSON 文件（.data/），便于本地开发与自托管。
 *
 * 支持的环境变量：
 *   KV_REST_API_URL / KV_REST_API_TOKEN（Vercel KV）
 *   或 UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN（Upstash 直连）
 *   或 DATA_DIR（本地文件存储目录，默认 ./.data）
 */
const KEY_PREFIX = 'tiandohome:'

function getUpstashConfig() {
    const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
    const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
    if (!url || !token) return null
    return { url: url.replace(/\/+$/, ''), token }
}

export function storageDriver() {
    return getUpstashConfig() ? 'upstash' : 'file'
}

async function runUpstash(command) {
    const config = getUpstashConfig()
    if (!config) throw new Error('Upstash 未配置')
    const response = await fetch(config.url, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${config.token}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(command),
    })
    if (!response.ok) {
        throw new Error(`Upstash 请求失败：${response.status}`)
    }
    const payload = await response.json()
    if (payload && payload.error) throw new Error(String(payload.error))
    return payload ? payload.result : null
}

function dataDir() {
    return process.env.DATA_DIR || path.join(process.cwd(), '.data')
}

function filePath(key) {
    return path.join(dataDir(), `${key}.json`)
}

export async function readJson(key) {
    if (getUpstashConfig()) {
        const raw = await runUpstash(['GET', KEY_PREFIX + key])
        if (raw === null || raw === undefined) return null
        try {
            return JSON.parse(String(raw))
        } catch {
            return null
        }
    }
    try {
        const raw = await fs.readFile(filePath(key), 'utf8')
        return JSON.parse(raw)
    } catch {
        return null
    }
}

export async function writeJson(key, value) {
    const raw = JSON.stringify(value)
    if (getUpstashConfig()) {
        await runUpstash(['SET', KEY_PREFIX + key, raw])
        return
    }
    if (process.env.VERCEL) {
        const error = new Error('未配置存储服务：请在 Vercel 项目中绑定免费的 Upstash Redis / Vercel KV 后再保存')
        error.status = 503
        throw error
    }
    const dir = dataDir()
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(filePath(key), raw, 'utf8')
}

export async function deleteKey(key) {
    if (getUpstashConfig()) {
        await runUpstash(['DEL', KEY_PREFIX + key])
        return
    }
    try {
        await fs.unlink(filePath(key))
    } catch {
        // 文件不存在时忽略
    }
}
