import crypto from 'node:crypto'
import { readJson, writeJson } from './storage.js'
import { normalizeMailLocale, sendLotteryResultEmail } from './mail.js'

/**
 * 访客签名墙：
 * - 令牌（许可令牌）由站长在后台生成，支持有效期、使用次数与启用 / 停用状态，并可分配一个活动；
 * - 活动（奖励）包含指向链接、兑换码池（可配置多个，每次提交发放一个未使用的码并标记已使用）与说明，
 *   访客签名提交成功后在响应中返回所属活动的奖励；
 * - 活动可开启抽奖（中奖名额 + 奖品说明），访客提交签名后凭签名 ID 与邮箱参加一次，
 *   中奖结果通过 Resend 邮件发送通知；
 * - 访客使用令牌提交手写签名（SVG 代码）与留言；
 * - 访客不能自行删除签名，签名的查看与删除仅在后台（/dashboard）进行；
 * - 签名草稿仅保存在访客浏览器本地，不会上传到云端数据库；
 * - 主存储合并为单个键 signature_store（tokens + signatures），单次操作最多一读一写。
 */
const STORE_KEY = 'signature_store'
const MAX_SVG_LENGTH = 200000
const MAX_MESSAGE_LENGTH = 200
const MAX_TOKEN_LENGTH = 120
const DEFAULT_PAGE_SIZE = 12
const MAX_PAGE_SIZE = 30
const TOKEN_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const STORE_CACHE_TTL = 1500
// 抽奖开奖方式：instant 参与即开奖 / count 达到参与人数自动开奖 / time 到时间自动开奖
const DRAW_MODES = ['instant', 'count', 'time']
// 批量开奖时同时发送的结果邮件数量（避免一次性并发过多触发邮件服务限流）
const MAIL_FANOUT = 5

let storeCache = { at: 0, value: null }

function fail(status, error, reason) {
    const err = new Error(error)
    err.status = status
    if (reason) err.reason = reason
    return err
}

function hashToken(token) {
    return crypto.createHash('sha256').update(String(token)).digest('hex')
}

function normalizeStore(raw) {
    if (!raw || typeof raw !== 'object') return { tokens: [], signatures: [], campaigns: [], lottery: [] }
    return {
        tokens: Array.isArray(raw.tokens) ? raw.tokens : [],
        signatures: Array.isArray(raw.signatures) ? raw.signatures : [],
        campaigns: (Array.isArray(raw.campaigns) ? raw.campaigns : []).map(normalizeStoredCampaign),
        lottery: Array.isArray(raw.lottery) ? raw.lottery : [],
    }
}

/**
 * 活动兑换码池：每位访客领取一个未使用的兑换码，领取后立即标记已使用（自动移出可用池）。
 * 旧数据里单个 rewardCode 字段会自动迁移为只有一个码的兑换码池。
 */
function normalizeStoredCampaign(campaign) {
    if (!campaign || typeof campaign !== 'object') return campaign
    let codes = Array.isArray(campaign.rewardCodes) ? campaign.rewardCodes : null
    if (!codes && campaign.rewardCode) {
        codes = [{ code: campaign.rewardCode }]
    }
    campaign.rewardCodes = (Array.isArray(codes) ? codes : [])
        .filter((item) => item && String(item.code || '').trim())
        .map((item) => ({
            id: typeof item.id === 'string' && item.id ? item.id : `rc_${crypto.randomBytes(3).toString('hex')}`,
            code: String(item.code).trim(),
            usedAt: typeof item.usedAt === 'string' ? item.usedAt : '',
            signatureId: typeof item.signatureId === 'string' ? item.signatureId : '',
        }))
    delete campaign.rewardCode
    // 抽奖限制：中奖人数上限（0 表示旧数据未配置）与截止时间
    const winnerLimit = Number(campaign.lotteryWinnerLimit)
    campaign.lotteryWinnerLimit = Number.isFinite(winnerLimit) && winnerLimit > 0 ? Math.floor(winnerLimit) : 0
    const duration = Number(campaign.lotteryDurationHours)
    campaign.lotteryDurationHours = Number.isFinite(duration) && duration > 0 ? duration : 0
    campaign.lotteryEndsAt = typeof campaign.lotteryEndsAt === 'string' ? campaign.lotteryEndsAt : ''
    // 开奖方式：instant 参与即开奖 / count 达到参与人数自动开奖 / time 到时间自动开奖
    campaign.lotteryDrawMode = DRAW_MODES.includes(campaign.lotteryDrawMode) ? campaign.lotteryDrawMode : 'instant'
    const drawCount = Number(campaign.lotteryDrawCount)
    campaign.lotteryDrawCount = Number.isFinite(drawCount) && drawCount > 0 ? Math.floor(drawCount) : 0
    // 持续时间计算方式：hours 按小时数计算 / token 与绑定令牌的到期时间一致
    campaign.lotteryDurationMode = campaign.lotteryDurationMode === 'token' ? 'token' : 'hours'
    campaign.lotteryDrawnAt = typeof campaign.lotteryDrawnAt === 'string' ? campaign.lotteryDrawnAt : ''
    campaign.lotteryDrawTrigger = typeof campaign.lotteryDrawTrigger === 'string' ? campaign.lotteryDrawTrigger : ''
    return campaign
}

async function readStore(force = false) {
    if (!force && storeCache.value && Date.now() - storeCache.at < STORE_CACHE_TTL) {
        return storeCache.value
    }
    const raw = await readJson(STORE_KEY)
    const value = normalizeStore(raw)
    storeCache = { at: Date.now(), value }
    return value
}

async function writeStore(store) {
    await writeJson(STORE_KEY, store)
    storeCache = { at: Date.now(), value: store }
}

/* ===== SVG 校验与净化：只允许基础绘图形状与白名单属性 ===== */
const SVG_TAGS = new Set(['svg', 'g', 'path', 'polyline', 'line', 'circle', 'rect'])
const SVG_DRAW_TAGS = new Set(['path', 'polyline', 'line', 'circle', 'rect'])
const SVG_ATTRS = {
    xmlns: 'xmlns',
    viewbox: 'viewBox',
    preserveaspectratio: 'preserveAspectRatio',
    width: 'width',
    height: 'height',
    fill: 'fill',
    stroke: 'stroke',
    'stroke-width': 'stroke-width',
    'stroke-linecap': 'stroke-linecap',
    'stroke-linejoin': 'stroke-linejoin',
    'stroke-opacity': 'stroke-opacity',
    'fill-opacity': 'fill-opacity',
    'fill-rule': 'fill-rule',
    'clip-rule': 'clip-rule',
    opacity: 'opacity',
    d: 'd',
    points: 'points',
    cx: 'cx',
    cy: 'cy',
    r: 'r',
    x: 'x',
    y: 'y',
    x1: 'x1',
    y1: 'y1',
    x2: 'x2',
    y2: 'y2',
    rx: 'rx',
    ry: 'ry',
    transform: 'transform',
}

function escapeAttr(value) {
    return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
}

function parseSvgAttributes(source) {
    const text = String(source || '')
    let index = 0
    let attrs = ''
    while (index < text.length) {
        while (index < text.length && /\s/.test(text[index])) index += 1
        if (index >= text.length) break
        const nameMatch = /^[a-zA-Z_:][\w:.-]*/.exec(text.slice(index))
        if (!nameMatch) throw fail(400, '签名图片格式不正确', 'svg_invalid')
        const rawName = nameMatch[0]
        index += rawName.length
        while (index < text.length && /\s/.test(text[index])) index += 1
        if (text[index] !== '=') throw fail(400, '签名图片格式不正确', 'svg_invalid')
        index += 1
        while (index < text.length && /\s/.test(text[index])) index += 1
        const quote = text[index]
        if (quote !== '"' && quote !== "'") throw fail(400, '签名图片格式不正确', 'svg_invalid')
        const end = text.indexOf(quote, index + 1)
        if (end < 0) throw fail(400, '签名图片格式不正确', 'svg_invalid')
        const value = text.slice(index + 1, end)
        index = end + 1
        const name = SVG_ATTRS[rawName.toLowerCase()]
        if (!name) throw fail(400, '签名图片包含不支持的属性', 'svg_invalid')
        for (let indexValue = 0; indexValue < value.length; indexValue += 1) {
            const code = value.charCodeAt(indexValue)
            if (code < 0x20 || code === 0x7f) throw fail(400, '签名图片格式不正确', 'svg_invalid')
        }
        attrs += ` ${name}="${escapeAttr(value)}"`
    }
    return attrs
}

function sanitizeSvg(raw) {
    if (typeof raw !== 'string') throw fail(400, '缺少签名图片', 'svg_required')
    const input = raw.trim()
    if (!input) throw fail(400, '缺少签名图片', 'svg_required')
    if (input.length > MAX_SVG_LENGTH) throw fail(400, '签名图片过大', 'svg_too_large')
    if (
        /<!|<\?/i.test(input) ||
        /<script|<style|<foreignobject|<iframe|<image|<use|<a[\s>]|javascript:|url\(/i.test(input)
    ) {
        throw fail(400, '签名图片包含不支持的内容', 'svg_invalid')
    }

    const tagRe = /<\s*(\/?)\s*([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)\s*>/g
    const stack = []
    let output = ''
    let lastIndex = 0
    let drawing = 0
    let rootSeen = false
    let match
    while ((match = tagRe.exec(input))) {
        if (input.slice(lastIndex, match.index).trim()) {
            throw fail(400, '签名图片格式不正确', 'svg_invalid')
        }
        lastIndex = tagRe.lastIndex
        const closing = match[1] === '/'
        const tagName = match[2].toLowerCase()
        const selfClosing = match[4] === '/'
        if (!SVG_TAGS.has(tagName)) throw fail(400, '签名图片包含不支持的标签', 'svg_invalid')

        if (closing) {
            if (selfClosing || stack.pop() !== tagName) {
                throw fail(400, '签名图片格式不正确', 'svg_invalid')
            }
            output += `</${tagName}>`
            continue
        }

        if (stack.length === 0) {
            if (rootSeen || tagName !== 'svg') throw fail(400, '签名图片格式不正确', 'svg_invalid')
            rootSeen = true
        }
        const attrs = parseSvgAttributes(match[3])
        output += `<${tagName}${attrs}${selfClosing ? '/' : ''}>`
        if (SVG_DRAW_TAGS.has(tagName)) drawing += 1
        if (!selfClosing) stack.push(tagName)
    }
    if (input.slice(lastIndex).trim()) throw fail(400, '签名图片格式不正确', 'svg_invalid')
    if (!rootSeen || stack.length !== 0 || drawing === 0 || !/^<svg[\s>]/.test(output)) {
        throw fail(400, '签名图片格式不正确', 'svg_invalid')
    }
    return output
}

/* ===== 令牌 ===== */
function generateTokenValue() {
    const bytes = crypto.randomBytes(16)
    let raw = ''
    for (let index = 0; index < bytes.length; index += 1) {
        raw += TOKEN_CHARS[bytes[index] % TOKEN_CHARS.length]
    }
    return `TD-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`
}

function tokenEffectiveStatus(token, now = Date.now()) {
    if (token.status === 'revoked') return 'revoked'
    if (token.expiresAt && Date.parse(token.expiresAt) <= now) return 'expired'
    const max = Number(token.maxUses) || 0
    const used = Number(token.usedCount) || 0
    if (max > 0 && used >= max) return 'used_up'
    return 'active'
}

function publicToken(token, campaigns = []) {
    const status = tokenEffectiveStatus(token)
    const max = Number(token.maxUses) || 0
    const used = Number(token.usedCount) || 0
    const campaign = campaigns.find((item) => item && item.id === token.campaignId)
    return {
        id: token.id,
        label: token.label || '',
        token: token.token || '',
        status: token.status === 'revoked' ? 'revoked' : 'active',
        effectiveStatus: status,
        expiresAt: token.expiresAt || null,
        maxUses: max,
        usedCount: used,
        remainingUses: max > 0 ? Math.max(0, max - used) : null,
        createdAt: token.createdAt || '',
        lastUsedAt: token.lastUsedAt || null,
        campaignId: campaign ? campaign.id : '',
        campaignName: campaign ? campaign.name || '' : '',
    }
}

function publicSignature(record) {
    return {
        id: record.id,
        svg: record.svg,
        message: record.message,
        createdAt: record.createdAt,
        ...(record.demo ? { demo: true } : {}),
    }
}

/* ===== 开发环境预览：无真实签名时返回一批示例签名 ===== */
function isDemoPreviewEnabled() {
    return (
        process.env.NODE_ENV !== 'production' &&
        !process.env.VERCEL &&
        process.env.SIGNATURE_DEMO !== '0'
    )
}

function demoRandom(seed) {
    let value = seed >>> 0
    return () => {
        value = (value + 0x6d2b79f5) >>> 0
        let result = Math.imul(value ^ (value >>> 15), 1 | value)
        result = (result + Math.imul(result ^ (result >>> 7), 61 | result)) ^ result
        return ((result ^ (result >>> 14)) >>> 0) / 4294967296
    }
}

function demoSignatureSvg(seed) {
    const random = demoRandom(seed * 2654435761)
    const strokes = []
    const strokeCount = 2 + Math.floor(random() * 3)
    for (let index = 0; index < strokeCount; index += 1) {
        let x = 70 + random() * 110
        let y = 90 + random() * 80
        let d = `M ${x.toFixed(1)} ${y.toFixed(1)}`
        const segments = 3 + Math.floor(random() * 4)
        for (let step = 0; step < segments; step += 1) {
            const cx = Math.min(560, x + 25 + random() * 70)
            const cy = Math.max(40, Math.min(200, y - 55 + random() * 110))
            const nx = Math.min(565, x + 45 + random() * 85)
            const ny = Math.max(55, Math.min(195, y - 45 + random() * 90))
            d += ` Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${nx.toFixed(1)} ${ny.toFixed(1)}`
            x = nx
            y = ny
        }
        if (index === strokeCount - 1 && random() > 0.35) {
            d += ` Q ${Math.min(560, x + 20).toFixed(1)} ${Math.min(205, y + 35).toFixed(1)} ${Math.max(80, x - 120).toFixed(1)} ${Math.min(210, y + 20).toFixed(1)}`
        }
        strokes.push(
            `<path d="${d}" fill="none" stroke="#474440" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`
        )
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 240" width="600" height="240">${strokes.join('')}</svg>`
}

const DEMO_MESSAGES = [
    '愿你每天都被温柔以待，星海常明。',
    '路过留名，祝站点越来越好！',
    '这里的光一直亮着，欢迎常来。',
    '带着猫猫来打卡，喵～',
    '代码写不完，但我可以先签个到。',
    '从宇宙的这头，给你打个招呼。',
    '愿你的世界永远有星星和橘子汽水。',
    '来晚了，星星都帮我占好位置了。',
    '很高兴在这里遇见你。',
    '签名留念，下次还来听歌！',
    'Keep blooming, keep growing.',
    'A small star from the other side of the universe.',
    '希望下次来的时候，能看到更多故事。',
    '宇宙很大，谢谢你在这里留了一盏灯。',
]

function buildDemoSignatures() {
    // 固定历史时间：开发时的真实提交始终排在示例签名之前
    const base = Date.UTC(2026, 5, 1, 12, 0, 0)
    return DEMO_MESSAGES.map((message, index) => ({
        id: `demo_${String(index + 1).padStart(2, '0')}`,
        svg: demoSignatureSvg(index + 11),
        message,
        createdAt: new Date(base - (index + 1) * 47 * 60 * 1000).toISOString(),
        demo: true,
    }))
}

function checkToken(store, tokenStr) {
    const hash = hashToken(tokenStr)
    const token = store.tokens.find((item) => item && item.tokenHash === hash)
    if (!token) return { ok: false, reason: 'token_invalid', message: '签名令牌无效' }
    const status = tokenEffectiveStatus(token)
    if (status === 'revoked') return { ok: false, reason: 'token_revoked', message: '签名令牌已停用' }
    if (status === 'expired') return { ok: false, reason: 'token_expired', message: '签名令牌已过期' }
    if (status === 'used_up') return { ok: false, reason: 'token_used_up', message: '签名令牌使用次数已用完' }
    return { ok: true, token }
}

function normalizeExpiryInput(input) {
    if (input.expiresAt !== undefined) {
        if (input.expiresAt === null || input.expiresAt === '') return { expiresAt: null }
        const time = Date.parse(String(input.expiresAt))
        if (!Number.isFinite(time)) throw fail(400, '有效期格式不正确', 'invalid_expires')
        return { expiresAt: new Date(time).toISOString() }
    }
    if (input.expiresInDays !== undefined) {
        if (input.expiresInDays === null || input.expiresInDays === '' || Number(input.expiresInDays) === 0) {
            return { expiresAt: null }
        }
        const days = Number(input.expiresInDays)
        if (!Number.isFinite(days) || days < 0 || days > 3650) {
            throw fail(400, '有效期需为 0~3650 天', 'invalid_expires')
        }
        return { expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString() }
    }
    return {}
}

function normalizeMaxUses(value) {
    if (value === undefined) return undefined
    if (value === null || value === '') return 0
    const number = Number(value)
    if (!Number.isInteger(number) || number < 0 || number > 1000000) {
        throw fail(400, '使用次数需为 0~1000000 的整数', 'invalid_max_uses')
    }
    return number
}

function normalizeStatus(value) {
    if (value === undefined) return undefined
    if (value !== 'active' && value !== 'revoked') {
        throw fail(400, '状态不正确', 'invalid_status')
    }
    return value
}

/* 令牌分配的活动：空字符串 / null 表示不分配，非空时必须存在 */
function normalizeCampaignId(value, campaigns) {
    if (value === undefined) return undefined
    if (value === null) return ''
    const campaignId = String(value).trim()
    if (!campaignId) return ''
    if (!campaigns.some((item) => item && item.id === campaignId)) {
        throw fail(400, '活动不存在', 'invalid_campaign')
    }
    return campaignId
}

export async function listSignatureTokens() {
    const store = await readStore()
    return store.tokens
        .map((token) => publicToken(token, store.campaigns))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
}

export async function createSignatureToken(input = {}) {
    const label = String(input.label ?? '').trim()
    if (label.length > 60) throw fail(400, '备注最多 60 个字符', 'invalid_label')
    const maxUses = normalizeMaxUses(input.maxUses)
    const expiry = normalizeExpiryInput(input)
    const status = normalizeStatus(input.status) || 'active'

    const store = await readStore(true)
    const campaignId = normalizeCampaignId(input.campaignId, store.campaigns) || ''
    const existing = new Set(store.tokens.map((item) => item.tokenHash))
    let tokenValue = ''
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = generateTokenValue()
        const hash = hashToken(candidate)
        if (!existing.has(hash)) {
            tokenValue = candidate
            break
        }
    }
    if (!tokenValue) throw fail(500, '生成令牌失败，请重试')

    const token = {
        id: `tok_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        label,
        token: tokenValue,
        tokenHash: hashToken(tokenValue),
        status,
        expiresAt: expiry.expiresAt ?? null,
        maxUses: maxUses ?? 0,
        usedCount: 0,
        createdAt: new Date().toISOString(),
        lastUsedAt: null,
        campaignId,
    }
    store.tokens.push(token)
    // 令牌绑定的活动若「持续时间与令牌到期时间一致」，同步活动截止时间
    syncTokenDurationCampaign(store, campaignId)
    await writeStore(store)
    return publicToken(token, store.campaigns)
}

export async function updateSignatureToken(id, input = {}) {
    const tokenId = String(id || '').trim()
    if (!tokenId) throw fail(400, '缺少令牌 ID', 'invalid_id')
    const store = await readStore(true)
    const token = store.tokens.find((item) => item && item.id === tokenId)
    if (!token) throw fail(404, '令牌不存在')
    const previousCampaignId = token.campaignId || ''

    if (input.label !== undefined) {
        const label = String(input.label ?? '').trim()
        if (label.length > 60) throw fail(400, '备注最多 60 个字符', 'invalid_label')
        token.label = label
    }
    const maxUses = normalizeMaxUses(input.maxUses)
    if (maxUses !== undefined) token.maxUses = maxUses
    const expiry = normalizeExpiryInput(input)
    if (expiry.expiresAt !== undefined) token.expiresAt = expiry.expiresAt
    const status = normalizeStatus(input.status)
    if (status !== undefined) token.status = status
    const campaignId = normalizeCampaignId(input.campaignId, store.campaigns)
    if (campaignId !== undefined) token.campaignId = campaignId

    // 到期时间、状态或绑定活动变化后，同步相关活动的截止时间
    syncTokenDurationCampaign(store, previousCampaignId)
    if ((token.campaignId || '') !== previousCampaignId) {
        syncTokenDurationCampaign(store, token.campaignId)
    }
    await writeStore(store)
    return publicToken(token, store.campaigns)
}

export async function deleteSignatureToken(id) {
    const tokenId = String(id || '').trim()
    if (!tokenId) throw fail(400, '缺少令牌 ID', 'invalid_id')
    const store = await readStore(true)
    const index = store.tokens.findIndex((item) => item && item.id === tokenId)
    if (index < 0) throw fail(404, '令牌不存在')
    const campaignId = store.tokens[index].campaignId || ''
    store.tokens.splice(index, 1)
    syncTokenDurationCampaign(store, campaignId)
    await writeStore(store)
    return { ok: true, id: tokenId }
}

/* ===== 活动奖励（每个令牌可分配一个活动，签名提交成功后在响应中返回该活动奖励） ===== */
function publicPrizes(prizes) {
    if (!Array.isArray(prizes)) return []
    return prizes
        .filter((prize) => prize && prize.name)
        .map((prize) => ({
            id: prize.id || '',
            name: prize.name || '',
            probability: Number(prize.probability) || 0,
        }))
}

function publicCampaign(campaign, entries = []) {
    const related = entries.filter((entry) => entry && entry.campaignId === campaign.id)
    const codes = Array.isArray(campaign.rewardCodes) ? campaign.rewardCodes : []
    const used = codes.filter((item) => item && item.usedAt).length
    const winnersCount = lotteryWinnerCount(entries, campaign.id)
    const winnerLimit = Number(campaign.lotteryWinnerLimit) || 0
    return {
        id: campaign.id,
        name: campaign.name || '',
        rewardTitle: campaign.rewardTitle || '',
        rewardLink: campaign.rewardLink || '',
        rewardCodes: codes.map((item) => ({
            id: item.id || '',
            code: item.code || '',
            used: Boolean(item.usedAt),
            usedAt: item.usedAt || '',
            signatureId: item.signatureId || '',
        })),
        rewardCodesTotal: codes.length,
        rewardCodesUsed: used,
        rewardCodesRemaining: codes.length - used,
        rewardNote: campaign.rewardNote || '',
        lotteryEnabled: Boolean(campaign.lotteryEnabled),
        prizes: publicPrizes(campaign.prizes),
        lotteryWinnerLimit: winnerLimit,
        lotteryWinnersCount: winnersCount,
        lotteryRemainingWinners: winnerLimit > 0 ? Math.max(0, winnerLimit - winnersCount) : null,
        lotteryDurationHours: Number(campaign.lotteryDurationHours) || 0,
        lotteryDurationMode: campaign.lotteryDurationMode === 'token' ? 'token' : 'hours',
        lotteryEndsAt: campaign.lotteryEndsAt || '',
        lotteryDrawMode: campaign.lotteryDrawMode || 'instant',
        lotteryDrawCount: Number(campaign.lotteryDrawCount) || 0,
        lotteryDrawnAt: campaign.lotteryDrawnAt || '',
        lotteryDrawTrigger: campaign.lotteryDrawTrigger || '',
        lotteryEnded: isLotteryEnded(campaign),
        lotteryEntries: related.length,
        // 抽奖参与记录（后台展示参与邮箱，中奖者单独标明奖品与通知状态）
        lotteryList: related
            .slice()
            .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
            .map((entry) => ({
                id: entry.id || '',
                email: entry.email || '',
                won: Boolean(entry.won),
                prize: entry.prize || '',
                createdAt: entry.createdAt || '',
                emailSent: Boolean(entry.emailSent),
                // 延迟开奖模式下已参与但尚未开奖的记录
                pending: entry.drawn === false,
            })),
        createdAt: campaign.createdAt || '',
        updatedAt: campaign.updatedAt || '',
    }
}

/* 抽奖是否已结束：已开奖（立即开奖或自动开奖）或到达截止时间 */
function isLotteryEnded(campaign) {
    if (!campaign || !campaign.lotteryEnabled) return false
    if (campaign.lotteryDrawnAt) return true
    const endsAt = campaign.lotteryEndsAt
    if (!endsAt) return false
    const time = new Date(endsAt).getTime()
    return Number.isFinite(time) && Date.now() > time
}

/* 按奖品概率随机抽取一个奖品，未命中任何奖品视为未中奖 */
function rollLotteryPrize(prizes) {
    const roll = Math.random() * 100
    let cursor = 0
    for (const prize of Array.isArray(prizes) ? prizes : []) {
        const probability = Number(prize && prize.probability) || 0
        if (roll < cursor + probability) return prize
        cursor += probability
    }
    return null
}

function campaignLotteryEntries(store, campaignId) {
    return store.lottery.filter((entry) => entry && entry.campaignId === campaignId)
}

/**
 * 延迟开奖模式（count 达到参与人数 / time 到期）下判断是否满足自动开奖条件：
 * 达到参与人数或到达截止时间均会触发（按人数开奖的活动到期后也会自动开奖，避免悬空）。
 */
function autoDrawTrigger(store, campaign, now = Date.now()) {
    if (!campaign || !campaign.lotteryEnabled || campaign.lotteryDrawnAt) return ''
    const mode = campaign.lotteryDrawMode || 'instant'
    if (mode === 'instant') return ''
    const entries = campaignLotteryEntries(store, campaign.id)
    if (mode === 'count') {
        const need = Number(campaign.lotteryDrawCount) || 0
        if (need > 0 && entries.length >= need) return 'count'
    }
    const endsAt = Date.parse(campaign.lotteryEndsAt || '')
    if (Number.isFinite(endsAt) && now >= endsAt) return 'time'
    return ''
}

/**
 * 批量开奖：对已参与但尚未开奖的记录随机顺序抽取，写入结果后按参与时记录的站点语言发送通知邮件。
 * 先落库开奖结果再发邮件，即使邮件发送中断也不会重复开奖或重复中奖。
 */
async function runLotteryDraw(store, campaign, trigger) {
    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString()
    const pendingEntries = campaignLotteryEntries(store, campaign.id)
        .filter((entry) => entry.drawn === false)
        .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
    // 随机顺序抽取，避免先参与的人占优
    for (let index = pendingEntries.length - 1; index > 0; index -= 1) {
        const swap = crypto.randomInt(index + 1)
        const current = pendingEntries[index]
        pendingEntries[index] = pendingEntries[swap]
        pendingEntries[swap] = current
    }
    const prizes = Array.isArray(campaign.prizes) ? campaign.prizes : []
    const winnerLimit = Number(campaign.lotteryWinnerLimit) || 0
    let winners = lotteryWinnerCount(store.lottery, campaign.id)
    for (const entry of pendingEntries) {
        let prizeName = ''
        if (winnerLimit > 0 && winners < winnerLimit) {
            const prize = rollLotteryPrize(prizes)
            if (prize) {
                prizeName = prize.name || ''
                winners += 1
            }
        }
        entry.won = Boolean(prizeName)
        entry.prize = prizeName
        entry.drawn = true
        entry.drawnAt = nowIso
        entry.emailSent = false
        entry.emailError = ''
    }
    campaign.lotteryDrawnAt = nowIso
    campaign.lotteryDrawTrigger = trigger || ''
    await writeStore(store)

    for (let start = 0; start < pendingEntries.length; start += MAIL_FANOUT) {
        await Promise.all(
            pendingEntries.slice(start, start + MAIL_FANOUT).map(async (entry) => {
                try {
                    await sendLotteryResultEmail({
                        to: entry.email,
                        campaignName: campaign.name || '',
                        prize: entry.prize || '',
                        won: Boolean(entry.won),
                        // 按参与时记录的站点语言发送通知邮件
                        lang: entry.locale || 'zh',
                    })
                    entry.emailSent = true
                    entry.emailError = ''
                } catch (error) {
                    entry.emailSent = false
                    entry.emailError = (error && error.message) || '邮件发送失败'
                    console.warn('[lottery] 通知邮件发送失败：', entry.emailError)
                }
            })
        )
    }
    if (pendingEntries.length) await writeStore(store)
    return true
}

/* 检查所有活动是否满足自动开奖条件并执行开奖（到人数 / 到期） */
async function processAutoDraws(store) {
    for (const campaign of store.campaigns) {
        const trigger = autoDrawTrigger(store, campaign)
        if (trigger) await runLotteryDraw(store, campaign, trigger)
    }
}

function lotteryEntryEmailKey(entry) {
    return String((entry && entry.email) || '').trim().toLowerCase()
}

/**
 * 中奖人数统计：同一活动中把同一邮箱视为同一个人，
 * 一个令牌被多人使用时，同一个人用多个签名重复参加也只能占一个中奖名额（参加时已按邮箱去重）。
 */
function lotteryWinnerCount(entries, campaignId) {
    const winners = new Set()
    for (const entry of Array.isArray(entries) ? entries : []) {
        if (!entry || entry.campaignId !== campaignId || !entry.won) continue
        winners.add(lotteryEntryEmailKey(entry) || entry.signatureId || entry.id || '')
    }
    return winners.size
}

function normalizeLotteryWinnerLimit(value) {
    if (value === undefined || value === null || value === '') return 0
    const limit = Number(value)
    if (!Number.isFinite(limit) || limit < 0 || limit > 1000000) {
        throw fail(400, '中奖人数上限需为 0~1000000 的整数', 'invalid_lottery_winner_limit')
    }
    return Math.floor(limit)
}

function normalizeLotteryDurationHours(value) {
    if (value === undefined || value === null || value === '') return 0
    const hours = Number(value)
    if (!Number.isFinite(hours) || hours < 0 || hours > 8760) {
        throw fail(400, '抽奖持续时间需为 0~8760 小时', 'invalid_lottery_duration')
    }
    return Math.round(hours * 100) / 100
}

function normalizeLotteryDrawCount(value) {
    if (value === undefined || value === null || value === '') return 0
    const count = Number(value)
    if (!Number.isFinite(count) || count < 0 || count > 1000000) {
        throw fail(400, '开奖人数需为 0~1000000 的整数', 'invalid_lottery_draw_count')
    }
    return Math.floor(count)
}

function normalizeCampaignInput(input = {}, { partial = false } = {}) {
    const result = {}
    if (input.name !== undefined || !partial) {
        const name = String(input.name ?? '').trim()
        if (!name) throw fail(400, '请填写活动名称', 'name_required')
        if (name.length > 60) throw fail(400, '活动名称最多 60 个字符', 'name_too_long')
        result.name = name
    }
    if (input.rewardTitle !== undefined || !partial) {
        const rewardTitle = String(input.rewardTitle ?? '').trim()
        if (rewardTitle.length > 60) throw fail(400, '奖励标题最多 60 个字符', 'reward_title_too_long')
        result.rewardTitle = rewardTitle
    }
    if (input.rewardLink !== undefined || !partial) {
        const rewardLink = String(input.rewardLink ?? '').trim()
        if (rewardLink.length > 500) throw fail(400, '链接最多 500 个字符', 'reward_link_too_long')
        if (rewardLink && !/^(https?:\/\/|\/)/i.test(rewardLink)) {
            throw fail(400, '链接需以 http://、https:// 或 / 开头', 'reward_link_invalid')
        }
        result.rewardLink = rewardLink
    }
    if (input.rewardCodes !== undefined || input.rewardCode !== undefined || !partial) {
        const raw = input.rewardCodes !== undefined ? input.rewardCodes : input.rewardCode
        result.rewardCodes = normalizeRewardCodesInput(raw)
    }
    if (input.rewardNote !== undefined || !partial) {
        const rewardNote = String(input.rewardNote ?? '').trim()
        if (rewardNote.length > 200) throw fail(400, '奖励说明最多 200 个字符', 'reward_note_too_long')
        result.rewardNote = rewardNote
    }
    if (input.lotteryEnabled !== undefined || !partial) {
        result.lotteryEnabled = Boolean(input.lotteryEnabled)
    }
    if (input.prizes !== undefined || !partial) {
        result.prizes = normalizeCampaignPrizes(input.prizes)
    }
    if (input.lotteryWinnerLimit !== undefined || !partial) {
        result.lotteryWinnerLimit = normalizeLotteryWinnerLimit(input.lotteryWinnerLimit)
    }
    if (input.lotteryDurationHours !== undefined || !partial) {
        result.lotteryDurationHours = normalizeLotteryDurationHours(input.lotteryDurationHours)
    }
    if (input.lotteryDrawMode !== undefined || !partial) {
        const mode = String(input.lotteryDrawMode ?? '').trim()
        if (mode && !DRAW_MODES.includes(mode)) {
            throw fail(400, '开奖方式不正确', 'invalid_draw_mode')
        }
        result.lotteryDrawMode = mode || 'instant'
    }
    if (input.lotteryDrawCount !== undefined || !partial) {
        result.lotteryDrawCount = normalizeLotteryDrawCount(input.lotteryDrawCount)
    }
    if (input.lotteryDurationMode !== undefined || !partial) {
        const mode = String(input.lotteryDurationMode ?? '').trim()
        if (mode && mode !== 'hours' && mode !== 'token') {
            throw fail(400, '持续时间方式不正确', 'invalid_duration_mode')
        }
        result.lotteryDurationMode = mode || 'hours'
    }
    return result
}

const MAX_LOTTERY_PRIZES = 10

/* 奖品配置：名称 + 概率（%），概率之和不超过 100，剩余部分为未中奖 */
function normalizeCampaignPrizes(value) {
    if (value === undefined || value === null) return []
    if (!Array.isArray(value)) throw fail(400, '奖品配置格式不正确', 'invalid_prizes')
    if (value.length > MAX_LOTTERY_PRIZES) {
        throw fail(400, `最多配置 ${MAX_LOTTERY_PRIZES} 个奖品`, 'too_many_prizes')
    }
    const prizes = []
    let total = 0
    for (const item of value) {
        if (!item || typeof item !== 'object') throw fail(400, '奖品配置格式不正确', 'invalid_prizes')
        const name = String(item.name ?? '').trim()
        if (!name) throw fail(400, '请填写奖品名称', 'prize_name_required')
        if (name.length > 60) throw fail(400, '奖品名称最多 60 个字符', 'prize_name_too_long')
        const probability = Math.round(Number(item.probability) * 100) / 100
        if (!Number.isFinite(probability) || probability <= 0 || probability > 100) {
            throw fail(400, '奖品概率需大于 0 且不超过 100', 'invalid_probability')
        }
        total = Math.round((total + probability) * 100) / 100
        if (total > 100) throw fail(400, '所有奖品概率之和不能超过 100%', 'probability_sum_exceeded')
        prizes.push({
            id: typeof item.id === 'string' && item.id ? item.id : `prz_${crypto.randomBytes(3).toString('hex')}`,
            name,
            probability,
        })
    }
    return prizes
}

const MAX_REWARD_CODES = 200

/* 兑换码输入：支持字符串（按行分隔）或字符串 / { code } 数组，自动去重并忽略空行 */
function normalizeRewardCodesInput(value) {
    if (value === undefined || value === null) return []
    let list
    if (Array.isArray(value)) {
        list = value.map((item) =>
            typeof item === 'string' ? item : item && item.code !== undefined ? String(item.code) : ''
        )
    } else if (typeof value === 'string') {
        list = value.split(/\r?\n/)
    } else {
        throw fail(400, '兑换码格式不正确', 'invalid_reward_codes')
    }
    const codes = []
    const seen = new Set()
    for (const raw of list) {
        const code = String(raw ?? '').trim()
        if (!code) continue
        if (code.length > 120) throw fail(400, '单个兑换码最多 120 个字符', 'reward_code_too_long')
        if (seen.has(code)) continue
        seen.add(code)
        codes.push(code)
    }
    if (codes.length > MAX_REWARD_CODES) {
        throw fail(400, `最多配置 ${MAX_REWARD_CODES} 个兑换码`, 'too_many_reward_codes')
    }
    return codes
}

/* 保存时按码匹配已有记录，保留已发放（已使用）状态，避免重新保存后重复发放 */
function buildRewardCodePool(existing, codes) {
    const previous = new Map()
    for (const item of Array.isArray(existing) ? existing : []) {
        if (item && item.code) previous.set(item.code, item)
    }
    return codes.map((code) => {
        const prev = previous.get(code)
        if (prev) return prev
        return {
            id: `rc_${crypto.randomBytes(3).toString('hex')}`,
            code,
            usedAt: '',
            signatureId: '',
        }
    })
}

function hasRewardCodes(campaign) {
    const codes = campaign.rewardCodes
    if (!Array.isArray(codes)) return false
    return codes.some((item) => (typeof item === 'string' ? item.trim() : item && item.code))
}

function assertCampaignHasReward(campaign) {
    if (campaign.lotteryEnabled) {
        if (!Array.isArray(campaign.prizes) || !campaign.prizes.length) {
            throw fail(400, '开启抽奖时请至少配置一个奖品', 'lottery_prizes_required')
        }
        if (!campaign.lotteryWinnerLimit) {
            throw fail(400, '开启抽奖时请配置中奖人数上限', 'lottery_winner_limit_required')
        }
        if (campaign.lotteryDrawMode === 'count' && !campaign.lotteryDrawCount) {
            throw fail(400, '按人数自动开奖时请配置开奖人数', 'lottery_draw_count_required')
        }
        // 持续时间与绑定令牌到期时间一致时不再需要填写小时数
        if (campaign.lotteryDurationMode !== 'token' && !campaign.lotteryDurationHours) {
            throw fail(400, '开启抽奖时请配置抽奖持续时间', 'lottery_duration_required')
        }
        return
    }
    if (!campaign.rewardLink && !hasRewardCodes(campaign) && !campaign.rewardNote) {
        throw fail(400, '请至少填写链接、兑换码或说明中的一项', 'reward_required')
    }
}

/* 活动持续时间与令牌到期时间一致：取绑定到该活动的令牌中最晚的到期时间 */
function resolveTokenDurationEndsAt(store, campaignId) {
    const times = (store.tokens || [])
        .filter((token) => token && token.campaignId === campaignId && token.status !== 'revoked' && token.expiresAt)
        .map((token) => Date.parse(token.expiresAt))
        .filter((time) => Number.isFinite(time))
    if (!times.length) return ''
    return new Date(Math.max(...times)).toISOString()
}

/* 令牌新增 / 修改到期时间 / 删除后，同步「与令牌到期时间一致」的活动的截止时间 */
function syncTokenDurationCampaign(store, campaignId) {
    if (!campaignId) return
    const campaign = (store.campaigns || []).find((item) => item && item.id === campaignId)
    if (!campaign || !campaign.lotteryEnabled || campaign.lotteryDurationMode !== 'token') return
    campaign.lotteryEndsAt = resolveTokenDurationEndsAt(store, campaignId)
}

export async function listSignatureCampaigns() {
    const store = await readStore(true)
    await processAutoDraws(store)
    return [...store.campaigns]
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .map((campaign) => publicCampaign(campaign, store.lottery))
}

export async function createSignatureCampaign(input = {}) {
    const fields = normalizeCampaignInput(input)
    fields.rewardCodes = buildRewardCodePool([], fields.rewardCodes || [])
    assertCampaignHasReward(fields)
    const store = await readStore(true)
    const nowMs = Date.now()
    const now = new Date(nowMs).toISOString()
    // 抽奖截止时间：按持续时间计算；与绑定令牌到期时间一致时先留空，绑定带期限的令牌后再同步
    let lotteryEndsAt = ''
    if (fields.lotteryEnabled && fields.lotteryDurationMode !== 'token') {
        lotteryEndsAt = new Date(nowMs + fields.lotteryDurationHours * 3600 * 1000).toISOString()
    }
    const campaign = {
        id: `cmp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        ...fields,
        lotteryEndsAt,
        lotteryDrawnAt: '',
        lotteryDrawTrigger: '',
        createdAt: now,
        updatedAt: now,
    }
    store.campaigns.push(campaign)
    await writeStore(store)
    return publicCampaign(campaign, store.lottery)
}

export async function updateSignatureCampaign(id, input = {}) {
    const campaignId = String(id || '').trim()
    if (!campaignId) throw fail(400, '缺少活动 ID', 'invalid_id')
    const store = await readStore(true)
    const campaign = store.campaigns.find((item) => item && item.id === campaignId)
    if (!campaign) throw fail(404, '活动不存在')
    const fields = normalizeCampaignInput(input, { partial: true })
    if (fields.rewardCodes) {
        fields.rewardCodes = buildRewardCodePool(campaign.rewardCodes, fields.rewardCodes)
    }
    const merged = { ...campaign, ...fields }
    assertCampaignHasReward(merged)
    // 截止时间：与绑定令牌到期时间一致时按令牌重新计算；按小时计算时仅首次开启、修改时长或方式、原本缺失时重置
    let lotteryEndsAt = ''
    if (merged.lotteryEnabled) {
        if (merged.lotteryDurationMode === 'token') {
            lotteryEndsAt = resolveTokenDurationEndsAt(store, campaignId)
        } else {
            const durationChanged =
                (fields.lotteryDurationHours !== undefined &&
                    fields.lotteryDurationHours !== (Number(campaign.lotteryDurationHours) || 0)) ||
                (fields.lotteryDurationMode !== undefined && fields.lotteryDurationMode !== campaign.lotteryDurationMode)
            if (!campaign.lotteryEnabled || durationChanged || !campaign.lotteryEndsAt) {
                lotteryEndsAt = new Date(
                    Date.now() + merged.lotteryDurationHours * 3600 * 1000
                ).toISOString()
            } else {
                lotteryEndsAt = campaign.lotteryEndsAt
            }
        }
    }
    Object.assign(campaign, fields, { lotteryEndsAt, updatedAt: new Date().toISOString() })
    await writeStore(store)
    return publicCampaign(campaign, store.lottery)
}

export async function deleteSignatureCampaign(id) {
    const campaignId = String(id || '').trim()
    if (!campaignId) throw fail(400, '缺少活动 ID', 'invalid_id')
    const store = await readStore(true)
    const index = store.campaigns.findIndex((item) => item && item.id === campaignId)
    if (index < 0) throw fail(404, '活动不存在')
    store.campaigns.splice(index, 1)
    // 解除令牌对该活动的分配，令牌本身仍可用于提交
    store.tokens.forEach((token) => {
        if (token && token.campaignId === campaignId) token.campaignId = ''
    })
    await writeStore(store)
    return { ok: true, id: campaignId }
}

export async function verifySignatureToken(tokenInput) {
    const tokenStr = String(tokenInput ?? '').trim()
    if (!tokenStr) throw fail(400, '请输入签名令牌', 'token_required')
    if (tokenStr.length > MAX_TOKEN_LENGTH) throw fail(400, '签名令牌格式不正确', 'token_invalid')
    const store = await readStore()
    const check = checkToken(store, tokenStr)
    if (!check.ok) {
        return { valid: false, reason: check.reason, message: check.message }
    }
    const token = check.token
    const max = Number(token.maxUses) || 0
    const used = Number(token.usedCount) || 0
    const campaign = token.campaignId
        ? store.campaigns.find((item) => item && item.id === token.campaignId)
        : null
    return {
        valid: true,
        expiresAt: token.expiresAt || null,
        remainingUses: max > 0 ? Math.max(0, max - used) : null,
        // 令牌绑定的活动（用于在签名页提示访客该令牌属于哪个项目）
        campaign: campaign
            ? {
                  id: campaign.id,
                  name: campaign.name || '',
                  lotteryEnabled: Boolean(campaign.lotteryEnabled),
              }
            : null,
    }
}

/* ===== 签名 ===== */
export async function listSignatures(options = {}) {
    const page = Math.max(1, Math.trunc(Number(options.page) || 1))
    const pageSize = Math.min(
        MAX_PAGE_SIZE,
        Math.max(1, Math.trunc(Number(options.pageSize) || DEFAULT_PAGE_SIZE))
    )
    const store = await readStore()
    // 访客访问签名墙时顺带检查活动是否满足自动开奖条件（到人数 / 到期）
    await processAutoDraws(store)
    // 开发环境追加示例签名用于预览展示效果（SIGNATURE_DEMO=0 可关闭），生产环境不返回
    const records = isDemoPreviewEnabled()
        ? [...store.signatures, ...buildDemoSignatures()]
        : store.signatures
    const sorted = [...records].sort((a, b) =>
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    )
    const start = (page - 1) * pageSize
    const items = sorted.slice(start, start + pageSize).map(publicSignature)
    return {
        items,
        page,
        pageSize,
        total: sorted.length,
        hasMore: start + items.length < sorted.length,
    }
}

export async function submitSignature(input = {}) {
    const tokenStr = String(input.token ?? '').trim()
    if (!tokenStr) throw fail(400, '请输入签名令牌', 'token_required')
    if (tokenStr.length > MAX_TOKEN_LENGTH) throw fail(400, '签名令牌格式不正确', 'token_invalid')

    const message = String(input.message ?? '').trim()
    if (!message) throw fail(400, '请填写留言', 'message_required')
    if (message.length > MAX_MESSAGE_LENGTH) {
        throw fail(400, `留言最多 ${MAX_MESSAGE_LENGTH} 个字符`, 'message_too_long')
    }
    const svg = sanitizeSvg(input.svg)

    const store = await readStore(true)
    const check = checkToken(store, tokenStr)
    if (!check.ok) throw fail(403, check.message, check.reason)

    const now = new Date().toISOString()
    const record = {
        id: `sig_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
        svg,
        message,
        createdAt: now,
        // 记录所属活动，用于签名提交后参加该活动的抽奖
        campaignId: check.token.campaignId || '',
    }
    store.signatures.push(record)
    check.token.usedCount = (Number(check.token.usedCount) || 0) + 1
    check.token.lastUsedAt = now

    // 所属活动的奖励：仅在令牌校验通过、提交成功后返回给访客
    const campaign = store.campaigns.find((item) => item && item.id === check.token.campaignId)
    // 兑换码池：发放一个未使用的兑换码，并立即标记已使用（自动移出可用池），避免一码泄露、重复发放
    let rewardCode = ''
    if (campaign && !campaign.lotteryEnabled) {
        const pool = Array.isArray(campaign.rewardCodes) ? campaign.rewardCodes : []
        const available = pool.find((item) => item && item.code && !item.usedAt)
        if (available) {
            available.usedAt = now
            available.signatureId = record.id
            rewardCode = available.code
        }
    }
    await writeStore(store)

    const prizes = campaign ? publicPrizes(campaign.prizes) : []
    const prizeTotal = Math.round(
        prizes.reduce((sum, prize) => sum + (Number(prize.probability) || 0), 0) * 100
    ) / 100
    const winnerLimit = campaign ? Number(campaign.lotteryWinnerLimit) || 0 : 0
    const winnersCount = campaign ? lotteryWinnerCount(store.lottery, campaign.id) : 0
    const reward = campaign
        ? {
              campaign: campaign.name || '',
              title: campaign.rewardTitle || '',
              link: campaign.rewardLink || '',
              code: rewardCode,
              note: campaign.rewardNote || '',
              lottery: campaign.lotteryEnabled
                  ? {
                        enabled: true,
                        prizes,
                        // 未中奖概率 = 100 - 所有奖品概率之和
                        noWinProbability: Math.max(0, Math.round((100 - prizeTotal) * 100) / 100),
                        // 中奖人数上限与截止时间：名额用完或到期后抽奖自动结束
                        winnerLimit,
                        winnersCount,
                        remainingWinners: winnerLimit > 0 ? Math.max(0, winnerLimit - winnersCount) : null,
                        endsAt: campaign.lotteryEndsAt || '',
                        // 开奖方式：instant 参与即开奖 / count 达到人数自动开奖 / time 到期自动开奖
                        drawMode: campaign.lotteryDrawMode || 'instant',
                        drawCount: Number(campaign.lotteryDrawCount) || 0,
                        drawn: Boolean(campaign.lotteryDrawnAt),
                        ended: isLotteryEnded(campaign),
                        // 提交签名后 15 分钟内需填写邮箱参加抽奖，超时视为放弃资格
                        joinDeadline: new Date(
                            (Number.isFinite(Date.parse(now)) ? Date.parse(now) : Date.now()) + LOTTERY_JOIN_WINDOW_MS
                        ).toISOString(),
                        joinWindowMinutes: LOTTERY_JOIN_WINDOW_MS / 60000,
                    }
                  : null,
          }
        : null
    return { signature: publicSignature(record), reward }
}

/* ===== 活动抽奖：提交签名后凭签名 ID + 邮箱参加一次，结果通过 Resend 邮件通知 ===== */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// 提交签名后的抽奖参与时限（15 分钟），超时视为放弃资格
const LOTTERY_JOIN_WINDOW_MS = 15 * 60 * 1000

export async function joinSignatureLottery(input = {}) {
    const signatureId = String(input.signatureId || '').trim()
    if (!signatureId) throw fail(400, '缺少签名 ID', 'invalid_signature')
    const email = String(input.email || '').trim()
    if (!email) throw fail(400, '请填写邮箱', 'email_required')
    if (email.length > 120 || !EMAIL_PATTERN.test(email)) {
        throw fail(400, '邮箱格式不正确', 'email_invalid')
    }

    const store = await readStore(true)
    const signature = store.signatures.find((item) => item && item.id === signatureId)
    if (!signature) throw fail(404, '签名不存在', 'invalid_signature')
    const campaign = store.campaigns.find((item) => item && item.id === signature.campaignId)
    if (!campaign || !campaign.lotteryEnabled) {
        throw fail(400, '该活动未开启抽奖', 'lottery_unavailable')
    }
    // 延迟开奖的活动已满足自动开奖条件时先开奖（到期 / 人数已满），再按结果处理本次参加
    const preDraw = autoDrawTrigger(store, campaign)
    if (preDraw) await runLotteryDraw(store, campaign, preDraw)
    // 提交签名后的参与时限：超过 15 分钟视为放弃活动资格
    const signatureTime = Date.parse(signature.createdAt || '')
    if (!Number.isFinite(signatureTime) || Date.now() - signatureTime > LOTTERY_JOIN_WINDOW_MS) {
        throw fail(400, '已超过参与时限，活动资格已失效', 'lottery_forfeit')
    }
    // 已开奖或已到截止时间：不再接受参加
    if (isLotteryEnded(campaign)) {
        throw fail(400, '抽奖已结束', 'lottery_ended')
    }
    if (store.lottery.some((entry) => entry && entry.signatureId === signatureId)) {
        throw fail(409, '该签名已参加过抽奖', 'lottery_joined')
    }
    // 一个令牌可被多人使用，但不允许同一个人（同一邮箱）在同一个活动里用多个签名重复参加，避免一人多次占用中奖名额
    const emailKey = email.toLowerCase()
    if (
        store.lottery.some(
            (entry) =>
                entry &&
                entry.campaignId === campaign.id &&
                lotteryEntryEmailKey(entry) === emailKey
        )
    ) {
        throw fail(409, '该邮箱已参加过抽奖', 'lottery_email_joined')
    }

    // 访客在站点选择的语言：用于抽奖结果邮件
    const locale = normalizeMailLocale(input.lang || input.locale)
    const drawMode = campaign.lotteryDrawMode || 'instant'

    if (drawMode !== 'instant') {
        // 延迟开奖（达到人数 / 到期自动开奖）：先记录参与，开奖时统一抽取并发送结果邮件
        const entry = {
            id: `lot_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
            campaignId: campaign.id,
            signatureId,
            email,
            locale,
            won: false,
            prize: '',
            emailSent: false,
            emailError: '',
            // 尚未开奖：等待达到参与人数或到期后统一开奖
            drawn: false,
            createdAt: new Date().toISOString(),
        }
        store.lottery.push(entry)
        await writeStore(store)
        // 本次参与刚好达到开奖人数时立即开奖
        const trigger = autoDrawTrigger(store, campaign)
        if (trigger) await runLotteryDraw(store, campaign, trigger)
        const pending = entry.drawn !== true
        return {
            result: {
                lotteryId: entry.id,
                won: pending ? false : Boolean(entry.won),
                pending,
                campaign: campaign.name || '',
                prize: pending ? '' : entry.prize || '',
                email,
                emailSent: pending ? false : Boolean(entry.emailSent),
                message: pending ? '' : entry.emailError || '',
            },
        }
    }

    // 立即开奖：中奖人数上限名额发完后，其余参加者直接判定为未中奖（不再随机抽取奖品）
    const winnerLimit = Number(campaign.lotteryWinnerLimit) || 0
    const winnersCount = lotteryWinnerCount(store.lottery, campaign.id)
    const winnersFull = winnerLimit > 0 && winnersCount >= winnerLimit

    // 在服务端按奖品概率随机抽取（概率之和的剩余部分为未中奖），前端不参与结果判定
    const prizes = Array.isArray(campaign.prizes) ? campaign.prizes : []
    const winningPrize = winnersFull ? null : rollLotteryPrize(prizes)
    const won = Boolean(winningPrize)
    const prizeName = winningPrize ? winningPrize.name || '' : ''

    let emailSent = false
    let emailError = ''
    try {
        await sendLotteryResultEmail({
            to: email,
            campaignName: campaign.name || '',
            prize: prizeName,
            won,
            // 按访客在站点选择的语言发送通知邮件
            lang: locale,
        })
        emailSent = true
    } catch (error) {
        emailError = (error && error.message) || '邮件发送失败'
        console.warn('[lottery] 通知邮件发送失败：', emailError)
    }

    const entry = {
        id: `lot_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        campaignId: campaign.id,
        signatureId,
        email,
        locale,
        won,
        prize: prizeName,
        emailSent,
        emailError,
        // 立即开奖：参加时已完成抽取
        drawn: true,
        createdAt: new Date().toISOString(),
    }
    store.lottery.push(entry)
    await writeStore(store)

    return {
        result: {
            lotteryId: entry.id,
            won,
            pending: false,
            campaign: campaign.name || '',
            prize: prizeName,
            email,
            emailSent,
            message: emailSent ? '' : emailError,
        },
    }
}

export async function listLotteryEntries() {
    const store = await readStore(true)
    return [...store.lottery]
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .map((entry) => ({
            id: entry.id,
            campaignId: entry.campaignId || '',
            signatureId: entry.signatureId || '',
            email: entry.email || '',
            locale: entry.locale || 'zh',
            won: Boolean(entry.won),
            prize: entry.prize || '',
            // 延迟开奖模式下尚未开奖的参与记录
            drawn: entry.drawn !== false,
            emailSent: Boolean(entry.emailSent),
            createdAt: entry.createdAt || '',
        }))
}

/**
 * 后台：删除单个抽奖参与记录（方便活动管理）。
 * 删除后该签名与邮箱可重新参加，中奖名额同步释放（已发送的邮件不会撤回）。
 */
export async function deleteLotteryEntry(id) {
    const entryId = String(id || '').trim()
    if (!entryId) throw fail(400, '缺少参与记录 ID', 'invalid_id')
    const store = await readStore(true)
    const index = store.lottery.findIndex((entry) => entry && entry.id === entryId)
    if (index < 0) throw fail(404, '参与记录不存在')
    store.lottery.splice(index, 1)
    await writeStore(store)
    return { ok: true, id: entryId }
}

/* ===== 后台：签名管理（仅站长在后台查看 / 删除，访客不可自行删除） ===== */
export async function listAdminSignatures() {
    const store = await readStore(true)
    const items = [...store.signatures]
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .map((record) => ({
            id: record.id,
            svg: record.svg,
            message: record.message,
            createdAt: record.createdAt,
        }))
    return { items, total: items.length }
}

export async function deleteSignature(id) {
    const signatureId = String(id || '').trim()
    if (!signatureId) throw fail(400, '缺少签名 ID', 'invalid_id')
    const store = await readStore(true)
    const index = store.signatures.findIndex((item) => item && item.id === signatureId)
    if (index < 0) throw fail(404, '签名不存在')
    store.signatures.splice(index, 1)
    await writeStore(store)
    return { ok: true, id: signatureId }
}

/* ===== 数据库管理：清空集合（需后台登录 + 双因素验证） ===== */
export async function clearSignatures() {
    const store = await readStore(true)
    const removed = store.signatures.length
    store.signatures = []
    await writeStore(store)
    return { ok: true, removed }
}

export async function clearLotteryEntries() {
    const store = await readStore(true)
    const removed = store.lottery.length
    store.lottery = []
    await writeStore(store)
    return { ok: true, removed }
}

export async function clearSignatureTokens() {
    const store = await readStore(true)
    const removed = store.tokens.length
    store.tokens = []
    await writeStore(store)
    return { ok: true, removed }
}

export async function clearSignatureCampaigns() {
    const store = await readStore(true)
    const removed = store.campaigns.length
    store.campaigns = []
    await writeStore(store)
    return { ok: true, removed }
}


