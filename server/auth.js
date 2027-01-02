import crypto from 'node:crypto'
import { readJson, writeJson } from './storage.js'

/**
 * 简单用户与鉴权系统：
 * - 默认管理员账号从环境变量 DASHBOARD_USERNAME / DASHBOARD_PASSWORD 读取（默认 dashboard / tiandohome2026）
 * - 密码不明文传输：前端先做 SHA-256 预哈希（见 src/utils/password.js），服务端再 scrypt 加盐哈希保存
 * - 登录成功签发 HMAC-SHA256 无状态令牌（7 天有效），放在 Authorization: Bearer <token>
 * - 双因素验证（TOTP，兼容 Google Authenticator）：
 *   启用后仅在数据库管理操作时需要额外提供 6 位验证码（X-2FA-Code 请求头）
 */
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000
const TOTP_STEP_MS = 30 * 1000
const TOTP_DIGITS = 6
const TOTP_WINDOW = 1
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
// 前端密码预哈希的域分离前缀（与 src/utils/password.js 保持一致）
const PASSWORD_HASH_PREFIX = 'tiandohome:v1:'
const PASSWORD_HASH_PATTERN = /^[0-9a-f]{64}$/

/** 校验前端传来的密码哈希格式（SHA-256 十六进制摘要），拒绝明文密码 */
export function isValidPasswordHash(value) {
    return PASSWORD_HASH_PATTERN.test(String(value ?? ''))
}

/** 浏览器端预哈希的等价实现，仅用于从环境变量明文派生默认管理员密码的校验值 */
function clientPasswordHash(password) {
    return crypto.createHash('sha256').update(`${PASSWORD_HASH_PREFIX}${password}`).digest('hex')
}

function dashboardUsername() {
    return process.env.DASHBOARD_USERNAME || 'dashboard'
}

function dashboardPassword() {
    return process.env.DASHBOARD_PASSWORD || 'tiandohome2026'
}

function authSecret() {
    return process.env.AUTH_SECRET || 'tiandohome-dev-secret-change-me'
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
    const hash = crypto.scryptSync(String(password), salt, 64).toString('hex')
    return { salt, hash }
}

function verifyPassword(password, user) {
    try {
        const { hash } = hashPassword(password, user.salt)
        const a = Buffer.from(hash, 'hex')
        const b = Buffer.from(String(user.hash || ''), 'hex')
        return a.length === b.length && crypto.timingSafeEqual(a, b)
    } catch {
        return false
    }
}

function defaultDashboard() {
    const { salt, hash } = hashPassword(clientPasswordHash(dashboardPassword()))
    return {
        username: dashboardUsername(),
        salt,
        hash,
        role: 'dashboard',
        createdAt: new Date().toISOString(),
    }
}

async function getUsers() {
    const stored = await readJson('users')
    if (Array.isArray(stored) && stored.length) return stored
    return [defaultDashboard()]
}

async function saveUsers(users) {
    await writeJson('users', users)
}

function publicUser(user) {
    return {
        username: user.username,
        role: user.role || 'dashboard',
        twoFactorEnabled: Boolean(user.totpEnabled && user.totpSecret),
    }
}

/* ===== TOTP 双因素验证（RFC 6238，HMAC-SHA1 / 6 位 / 30 秒） ===== */
function base32Encode(buffer) {
    let bits = 0
    let value = 0
    let output = ''
    for (const byte of buffer) {
        value = (value << 8) | byte
        bits += 8
        while (bits >= 5) {
            output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
            bits -= 5
        }
    }
    if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31]
    return output
}

function base32Decode(input) {
    const text = String(input || '')
        .toUpperCase()
        .replace(/[^A-Z2-7]/g, '')
    let bits = 0
    let value = 0
    const bytes = []
    for (const char of text) {
        const index = BASE32_ALPHABET.indexOf(char)
        if (index < 0) continue
        value = (value << 5) | index
        bits += 5
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 255)
            bits -= 8
        }
    }
    return Buffer.from(bytes)
}

function hotp(secretBuffer, counter) {
    const buf = Buffer.alloc(8)
    const high = Math.floor(counter / 0x100000000)
    buf.writeUInt32BE(high >>> 0, 0)
    buf.writeUInt32BE(counter >>> 0, 4)
    const digest = crypto.createHmac('sha1', secretBuffer).update(buf).digest()
    const offset = digest[digest.length - 1] & 0x0f
    const binary =
        ((digest[offset] & 0x7f) << 24) |
        ((digest[offset + 1] & 0xff) << 16) |
        ((digest[offset + 2] & 0xff) << 8) |
        (digest[offset + 3] & 0xff)
    return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0')
}

function normalizeTotpCode(value) {
    return String(value ?? '').replace(/\s+/g, '')
}

export function verifyTotpCode(secret, codeInput) {
    const code = normalizeTotpCode(codeInput)
    if (!/^\d{6}$/.test(code)) return false
    let secretBuffer
    try {
        secretBuffer = base32Decode(secret)
    } catch {
        return false
    }
    if (!secretBuffer.length) return false
    const counter = Math.floor(Date.now() / TOTP_STEP_MS)
    let matched = false
    for (let offset = -TOTP_WINDOW; offset <= TOTP_WINDOW; offset += 1) {
        const expected = hotp(secretBuffer, counter + offset)
        const a = Buffer.from(code)
        const b = Buffer.from(expected)
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) matched = true
    }
    return matched
}

function totpIssuer() {
    return process.env.SITE_NAME || 'TianDoHome'
}

export async function getTotpState(username) {
    const users = await getUsers()
    const user = users.find((item) => item.username === username)
    if (!user) return { enabled: false, pending: false }
    const enabled = Boolean(user.totpEnabled && user.totpSecret)
    return { enabled, pending: Boolean(!enabled && user.totpSecret) }
}

/** 生成新的 TOTP 密钥（启用前需要输入一次有效验证码确认） */
export async function beginTotpSetup(username) {
    const users = await getUsers()
    const index = users.findIndex((item) => item.username === username)
    if (index < 0) return { ok: false, status: 404, message: '用户不存在' }
    if (users[index].totpEnabled && users[index].totpSecret) {
        return { ok: false, status: 400, message: '双因素验证已启用，请先关闭后再重新绑定' }
    }
    const secret = base32Encode(crypto.randomBytes(20))
    const issuer = totpIssuer()
    const label = `${issuer}:${username}`
    const otpauthUrl =
        `otpauth://totp/${encodeURIComponent(label)}?secret=${secret}` +
        `&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_STEP_MS / 1000}`
    users[index] = {
        ...users[index],
        totpSecret: secret,
        totpEnabled: false,
        totpUpdatedAt: new Date().toISOString(),
    }
    await saveUsers(users)
    return { ok: true, secret, otpauthUrl, issuer, account: username, digits: TOTP_DIGITS, period: TOTP_STEP_MS / 1000 }
}

export async function enableTotp(username, code) {
    const users = await getUsers()
    const index = users.findIndex((item) => item.username === username)
    if (index < 0) return { ok: false, status: 404, message: '用户不存在' }
    const user = users[index]
    if (!user.totpSecret) return { ok: false, status: 400, message: '请先生成绑定密钥' }
    if (user.totpEnabled) return { ok: false, status: 400, message: '双因素验证已启用' }
    if (!verifyTotpCode(user.totpSecret, code)) {
        return { ok: false, status: 400, message: '验证码不正确或已过期' }
    }
    users[index] = {
        ...user,
        totpEnabled: true,
        totpEnabledAt: new Date().toISOString(),
    }
    await saveUsers(users)
    return { ok: true, user: publicUser(users[index]) }
}

export async function disableTotp(username, code) {
    const users = await getUsers()
    const index = users.findIndex((item) => item.username === username)
    if (index < 0) return { ok: false, status: 404, message: '用户不存在' }
    const user = users[index]
    if (!user.totpEnabled || !user.totpSecret) {
        return { ok: false, status: 400, message: '双因素验证尚未启用' }
    }
    if (!verifyTotpCode(user.totpSecret, code)) {
        return { ok: false, status: 400, message: '验证码不正确或已过期' }
    }
    const next = { ...user, totpEnabled: false }
    delete next.totpSecret
    delete next.totpEnabledAt
    users[index] = next
    await saveUsers(users)
    return { ok: true, user: publicUser(users[index]) }
}

/**
 * 数据库操作前校验：必须已绑定（启用）双因素验证器，并提供有效验证码；
 * 未绑定时返回 reason: 'totp_not_enabled'，前端引导先去账号安全绑定。
 */
export async function verifyTotpForUser(username, code) {
    const users = await getUsers()
    const user = users.find((item) => item.username === username)
    if (!user || !user.totpEnabled || !user.totpSecret) {
        return { required: true, ok: false, reason: 'totp_not_enabled' }
    }
    const value = normalizeTotpCode(code)
    if (!value) return { required: true, ok: false, reason: 'totp_required' }
    if (!verifyTotpCode(user.totpSecret, value)) {
        return { required: true, ok: false, reason: 'totp_invalid' }
    }
    return { required: true, ok: true }
}

/** 数据库管理展示用：不包含密码哈希与 TOTP 密钥 */
export async function listUsersSafe() {
    const users = await getUsers()
    return users.map((user) => ({
        username: user.username,
        role: user.role || 'dashboard',
        twoFactorEnabled: Boolean(user.totpEnabled && user.totpSecret),
        createdAt: user.createdAt || '',
        updatedAt: user.updatedAt || '',
        totpEnabledAt: user.totpEnabledAt || '',
    }))
}

export function signToken(user) {
    const payload = Buffer.from(
        JSON.stringify({ sub: user.username, exp: Date.now() + TOKEN_TTL_MS })
    ).toString('base64url')
    const signature = crypto.createHmac('sha256', authSecret()).update(payload).digest('base64url')
    return `${payload}.${signature}`
}

export function verifyToken(token) {
    if (!token || typeof token !== 'string') return null
    const [payload, signature] = token.split('.')
    if (!payload || !signature) return null
    try {
        const expected = crypto.createHmac('sha256', authSecret()).update(payload).digest('base64url')
        const a = Buffer.from(signature)
        const b = Buffer.from(expected)
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
        const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
        if (!data || !data.sub || !data.exp || Date.now() > data.exp) return null
        return data
    } catch {
        return null
    }
}

export function getBearerToken(req) {
    const header = req.headers && (req.headers.authorization || req.headers.Authorization)
    if (!header || typeof header !== 'string') return ''
    const match = /^Bearer\s+(.+)$/i.exec(header.trim())
    return match ? match[1].trim() : ''
}

export async function authenticate(token) {
    const payload = verifyToken(token)
    if (!payload) return null
    const users = await getUsers()
    const user = users.find((item) => item.username === payload.sub)
    return user ? publicUser(user) : null
}

export async function login(username, passwordHash) {
    if (!username || !isValidPasswordHash(passwordHash)) return null
    const users = await getUsers()
    const user = users.find((item) => item.username === username)
    if (!user || !verifyPassword(passwordHash, user)) return null
    return { token: signToken(user), user: publicUser(user) }
}

export async function changePassword(username, currentPasswordHash, newPasswordHash) {
    if (!isValidPasswordHash(newPasswordHash)) {
        return { ok: false, status: 400, message: '新密码格式不正确' }
    }
    if (!isValidPasswordHash(currentPasswordHash)) {
        return { ok: false, status: 400, message: '当前密码格式不正确' }
    }
    const users = await getUsers()
    const index = users.findIndex((item) => item.username === username)
    if (index < 0) return { ok: false, status: 404, message: '用户不存在' }
    if (!verifyPassword(currentPasswordHash, users[index])) {
        return { ok: false, status: 400, message: '当前密码不正确' }
    }
    const nextUser = { ...users[index], ...hashPassword(newPasswordHash), updatedAt: new Date().toISOString() }
    users[index] = nextUser
    await saveUsers(users)
    return { ok: true, user: publicUser(nextUser) }
}
