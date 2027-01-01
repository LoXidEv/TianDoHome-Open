import fs from 'node:fs'
import path from 'node:path'

/**
 * 本地环境变量加载：依次读取项目根目录的 .env.local、.env，
 * 已存在的进程环境变量优先（不覆盖），方便本地开发 / 自托管时使用抽奖邮件（Resend）等功能。
 * Vercel 等平台请在控制台配置环境变量，不使用本地文件。
 */
let loaded = false

function parseEnvContent(content) {
    const result = {}
    for (const rawLine of String(content || '').split(/\r?\n/)) {
        const line = rawLine.trim()
        if (!line || line.startsWith('#')) continue
        const index = line.indexOf('=')
        if (index <= 0) continue
        const key = line.slice(0, index).trim()
        if (!key) continue
        let value = line.slice(index + 1).trim()
        if (
            (value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))
        ) {
            value = value.slice(1, -1)
        }
        result[key] = value
    }
    return result
}

export function loadLocalEnv() {
    if (loaded) return
    loaded = true
    for (const name of ['.env.local', '.env']) {
        const file = path.resolve(process.cwd(), name)
        if (!fs.existsSync(file)) continue
        try {
            const parsed = parseEnvContent(fs.readFileSync(file, 'utf8'))
            for (const [key, value] of Object.entries(parsed)) {
                if (process.env[key] === undefined) process.env[key] = value
            }
        } catch {
            // 读取失败时忽略，继续使用现有环境变量
        }
    }
}
