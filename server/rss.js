import crypto from 'node:crypto'
import { readJson, writeJson } from './storage.js'

/**
 * 朋友圈系统（RSS 订阅聚合）：
 * - 后台维护 RSS 订阅源（名称、地址、站点地址、头像、启用状态）；
 * - 服务端抓取并解析 RSS 2.0 / Atom（内置轻量解析，无需第三方依赖），
 *   每个源保留最近若干条，写入存储键 rss_store（sources + items）；
 * - 访客打开朋友圈页面时自动刷新超过 30 分钟未更新的源（单次请求最多刷新 2 个，避免超时）；
 * - 公开接口只返回启用中的订阅源与聚合文章。
 */
const STORE_KEY = 'rss_store'
const STORE_CACHE_TTL = 1500
const FETCH_TIMEOUT_MS = 8000
const MAX_FEED_CHARS = 2 * 1024 * 1024
const MAX_ITEMS_PER_SOURCE = 20
const MAX_ITEMS_TOTAL = 400
const MAX_EXCERPT_LENGTH = 240
const MAX_TITLE_LENGTH = 200
const MAX_NAME_LENGTH = 60
const AUTO_REFRESH_INTERVAL_MS = 30 * 60 * 1000
const AUTO_REFRESH_MAX_SOURCES = 2
const MAX_FEED_LIMIT = 200
const DEFAULT_FEED_LIMIT = 60
const REQUEST_UA =
    'Mozilla/5.0 (compatible; TianDoHomeFriends/1.0) FeedFetcher'

let storeCache = { at: 0, value: null }

function fail(status, message) {
    const error = new Error(message)
    error.status = status
    return error
}

function normalizeStore(raw) {
    if (!raw || typeof raw !== 'object') return { sources: [], items: [] }
    return {
        sources: (Array.isArray(raw.sources) ? raw.sources : [])
            .filter((source) => source && typeof source === 'object' && source.id)
            .map(normalizeStoredSource),
        items: (Array.isArray(raw.items) ? raw.items : []).filter(
            (item) => item && typeof item === 'object' && item.sourceId && item.link
        ),
    }
}

function normalizeStoredSource(source) {
    return {
        id: String(source.id),
        name: String(source.name || '').slice(0, MAX_NAME_LENGTH),
        url: String(source.url || ''),
        siteUrl: String(source.siteUrl || ''),
        avatar: String(source.avatar || ''),
        enabled: source.enabled !== false,
        createdAt: typeof source.createdAt === 'string' ? source.createdAt : '',
        updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : '',
        lastFetchedAt: typeof source.lastFetchedAt === 'string' ? source.lastFetchedAt : '',
        lastError: typeof source.lastError === 'string' ? source.lastError : '',
        lastItemCount: Number(source.lastItemCount) || 0,
    }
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

/* ===== 输入校验 ===== */
function normalizeHttpUrl(value, { allowRelative = false } = {}) {
    const text = String(value ?? '').trim()
    if (!text) return ''
    if (allowRelative && text.startsWith('/')) return text.slice(0, 500)
    try {
        const url = new URL(text)
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
        return url.toString().slice(0, 500)
    } catch {
        return ''
    }
}

function normalizeSourceInput(input = {}) {
    return {
        name: String(input.name ?? '').trim().slice(0, MAX_NAME_LENGTH),
        url: normalizeHttpUrl(input.url),
        siteUrl: normalizeHttpUrl(input.siteUrl),
        avatar: normalizeHttpUrl(input.avatar, { allowRelative: true }),
        enabled: input.enabled !== false,
    }
}

function publicSource(source) {
    return {
        id: source.id,
        name: source.name,
        url: source.url,
        siteUrl: source.siteUrl,
        avatar: source.avatar,
        enabled: source.enabled,
        createdAt: source.createdAt,
        updatedAt: source.updatedAt,
        lastFetchedAt: source.lastFetchedAt,
        lastError: source.lastError,
        itemCount: source.lastItemCount,
    }
}

/* ===== 轻量 RSS / Atom 解析 ===== */
function decodeEntities(text) {
    return String(text ?? '')
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
            const code = Number.parseInt(hex, 16)
            return Number.isFinite(code) ? String.fromCodePoint(code) : ''
        })
        .replace(/&#(\d+);/g, (_, dec) => {
            const code = Number.parseInt(dec, 10)
            return Number.isFinite(code) ? String.fromCodePoint(code) : ''
        })
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&')
}

function stripHtml(text) {
    return String(text ?? '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
}

function cleanText(value) {
    return stripHtml(decodeEntities(value))
}

function pickTag(block, tag) {
    const pattern = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i')
    const match = pattern.exec(block)
    return match ? match[1] : ''
}

function pickAttrValues(block, tag, attr) {
    const tagPattern = new RegExp(`<${tag}\\b[^>]*>`, 'gi')
    const attrPattern = new RegExp(`${attr}\\s*=\\s*["']([^"']+)["']`, 'i')
    const values = []
    let match
    while ((match = tagPattern.exec(block))) {
        const attrMatch = attrPattern.exec(match[0])
        if (attrMatch) values.push(decodeEntities(attrMatch[1]))
    }
    return values
}

function firstHttpUrl(values) {
    return values.find((value) => /^https?:\/\//i.test(String(value || '').trim())) || ''
}

function pickCover(block, descriptionHtml) {
    const candidates = [
        ...pickAttrValues(block, 'enclosure', 'url'),
        ...pickAttrValues(block, 'media:content', 'url'),
        ...pickAttrValues(block, 'media:thumbnail', 'url'),
    ]
    const direct = firstHttpUrl(candidates)
    if (direct) return direct
    const imgMatch = /<img[^>]+src\s*=\s*["']([^"']+)["']/i.exec(String(descriptionHtml || ''))
    if (!imgMatch) return ''
    const src = decodeEntities(imgMatch[1]).trim()
    if (/^https?:\/\//i.test(src)) return src
    if (src.startsWith('//')) return `https:${src}`
    return ''
}

function parsePublishedAt(rawDate, fallbackIso) {
    const text = cleanText(rawDate)
    if (text) {
        const time = Date.parse(text)
        if (Number.isFinite(time)) return new Date(time).toISOString()
    }
    return fallbackIso
}

function hashItem(value) {
    return crypto.createHash('sha1').update(String(value)).digest('hex').slice(0, 16)
}

function parseFeed(xml, fallbackIso) {
    const text = String(xml || '')
    const feedTitleMatch = /<title(?:\s[^>]*)?>([\s\S]*?)<\/title>/i.exec(text)
    const feedTitle = feedTitleMatch
        ? cleanText(feedTitleMatch[1]).slice(0, MAX_NAME_LENGTH)
        : ''

    let blocks = []
    const itemPattern = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi
    let match
    while ((match = itemPattern.exec(text))) blocks.push(match[1])
    if (!blocks.length) {
        const entryPattern = /<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi
        while ((match = entryPattern.exec(text))) blocks.push(match[1])
    }

    const items = []
    for (const block of blocks) {
        const title = cleanText(pickTag(block, 'title')).slice(0, MAX_TITLE_LENGTH)
        if (!title) continue
        let link = firstHttpUrl([cleanText(pickTag(block, 'link'))])
        if (!link) {
            link = firstHttpUrl(pickAttrValues(block, 'link', 'href'))
        }
        if (!link) {
            const guid = cleanText(pickTag(block, 'guid'))
            if (/^https?:\/\//i.test(guid)) link = guid
        }
        if (!link) continue

        const rawDescription =
            pickTag(block, 'description') ||
            pickTag(block, 'content:encoded') ||
            pickTag(block, 'summary') ||
            pickTag(block, 'content')
        const descriptionHtml = decodeEntities(rawDescription)
        const excerpt = stripHtml(descriptionHtml).slice(0, MAX_EXCERPT_LENGTH)
        const cover = pickCover(block, descriptionHtml)
        const rawDate =
            pickTag(block, 'pubDate') ||
            pickTag(block, 'published') ||
            pickTag(block, 'updated') ||
            pickTag(block, 'dc:date')
        const publishedAt = parsePublishedAt(rawDate, fallbackIso)
        const guid = cleanText(pickTag(block, 'guid')) || cleanText(pickTag(block, 'id')) || link

        items.push({
            key: hashItem(guid || link),
            title,
            link,
            excerpt,
            cover,
            publishedAt,
        })
    }
    return { title: feedTitle, items }
}

/* ===== 抓取 ===== */
async function fetchFeedText(url) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    try {
        const response = await fetch(url, {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal,
            headers: {
                'User-Agent': REQUEST_UA,
                Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
            },
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const text = await response.text()
        if (text.length > MAX_FEED_CHARS) throw new Error('RSS 内容过大')
        return text
    } catch (error) {
        if (error && error.name === 'AbortError') throw new Error('请求超时')
        throw error
    } finally {
        clearTimeout(timer)
    }
}

function sourceHost(url) {
    try {
        return new URL(url).hostname.replace(/^www\./, '')
    } catch {
        return 'RSS'
    }
}

/** 刷新单个订阅源：失败只记录 lastError，不抛错（返回是否成功） */
async function refreshSource(store, source) {
    const nowIso = new Date().toISOString()
    try {
        const xml = await fetchFeedText(source.url)
        const parsed = parseFeed(xml, nowIso)
        if (!source.name) source.name = parsed.title || sourceHost(source.url)
        const nextItems = parsed.items.slice(0, MAX_ITEMS_PER_SOURCE).map((item) => ({
            id: `${source.id}:${item.key}`,
            sourceId: source.id,
            sourceName: source.name,
            title: item.title,
            link: item.link,
            excerpt: item.excerpt,
            cover: item.cover,
            publishedAt: item.publishedAt,
            fetchedAt: nowIso,
        }))
        store.items = store.items.filter((item) => item.sourceId !== source.id)
        store.items.push(...nextItems)
        store.items.sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')))
        if (store.items.length > MAX_ITEMS_TOTAL) {
            store.items = store.items.slice(0, MAX_ITEMS_TOTAL)
        }
        source.lastFetchedAt = nowIso
        source.lastError = ''
        source.lastItemCount = nextItems.length
        return { ok: true, count: nextItems.length }
    } catch (error) {
        source.lastFetchedAt = nowIso
        source.lastError = (error && error.message) || '抓取失败'
        return { ok: false, count: 0, error: source.lastError }
    }
}

/* ===== 后台：订阅源管理 ===== */
export async function getRssDashboard() {
    const store = await readStore(true)
    const updatedAt = store.sources
        .map((source) => source.lastFetchedAt || '')
        .filter(Boolean)
        .sort()
        .pop() || ''
    return {
        sources: store.sources.map(publicSource),
        totalItems: store.items.length,
        updatedAt,
    }
}

export async function createRssSource(input = {}) {
    const fields = normalizeSourceInput(input)
    if (!fields.url) throw fail(400, '请填写合法的 RSS 订阅地址（http:// 或 https://）')
    const store = await readStore(true)
    if (store.sources.some((source) => source.url === fields.url)) {
        throw fail(409, '该 RSS 地址已经订阅过了')
    }
    const now = new Date().toISOString()
    const source = {
        id: `rss_${crypto.randomBytes(4).toString('hex')}`,
        name: fields.name,
        url: fields.url,
        siteUrl: fields.siteUrl,
        avatar: fields.avatar,
        enabled: true,
        createdAt: now,
        updatedAt: now,
        lastFetchedAt: '',
        lastError: '',
        lastItemCount: 0,
    }
    store.sources.push(source)
    await refreshSource(store, source)
    await writeStore(store)
    return publicSource(source)
}

export async function updateRssSource(id, input = {}) {
    const sourceId = String(id || '').trim()
    if (!sourceId) throw fail(400, '缺少订阅源 ID')
    const store = await readStore(true)
    const source = store.sources.find((item) => item.id === sourceId)
    if (!source) throw fail(404, '订阅源不存在')

    const fields = normalizeSourceInput({
        name: input.name !== undefined ? input.name : source.name,
        url: input.url !== undefined ? input.url : source.url,
        siteUrl: input.siteUrl !== undefined ? input.siteUrl : source.siteUrl,
        avatar: input.avatar !== undefined ? input.avatar : source.avatar,
        enabled: input.enabled !== undefined ? input.enabled : source.enabled,
    })
    if (!fields.url) throw fail(400, '请填写合法的 RSS 订阅地址（http:// 或 https://）')
    if (fields.url !== source.url && store.sources.some((item) => item.id !== sourceId && item.url === fields.url)) {
        throw fail(409, '该 RSS 地址已经订阅过了')
    }
    const urlChanged = fields.url !== source.url
    source.name = fields.name
    source.url = fields.url
    source.siteUrl = fields.siteUrl
    source.avatar = fields.avatar
    source.enabled = fields.enabled
    source.updatedAt = new Date().toISOString()
    if (urlChanged) {
        store.items = store.items.filter((item) => item.sourceId !== sourceId)
        source.lastFetchedAt = ''
        source.lastError = ''
        source.lastItemCount = 0
    }
    // 启用时刷新一次，禁用时保留已抓取内容
    if (source.enabled) {
        await refreshSource(store, source)
    }
    await writeStore(store)
    return publicSource(source)
}

export async function deleteRssSource(id) {
    const sourceId = String(id || '').trim()
    if (!sourceId) throw fail(400, '缺少订阅源 ID')
    const store = await readStore(true)
    const index = store.sources.findIndex((item) => item.id === sourceId)
    if (index < 0) throw fail(404, '订阅源不存在')
    store.sources.splice(index, 1)
    store.items = store.items.filter((item) => item.sourceId !== sourceId)
    await writeStore(store)
    return { ok: true, id: sourceId }
}

export async function refreshRssSources(id = '') {
    const sourceId = String(id || '').trim()
    const store = await readStore(true)
    const targets = sourceId
        ? store.sources.filter((source) => source.id === sourceId)
        : store.sources.filter((source) => source.enabled)
    if (sourceId && !targets.length) throw fail(404, '订阅源不存在')
    const results = await Promise.all(targets.map((source) => refreshSource(store, source)))
    if (targets.length) await writeStore(store)
    const failed = results.filter((item) => !item.ok).length
    return {
        sources: store.sources.map(publicSource),
        refreshed: targets.length,
        failed,
        totalItems: store.items.length,
    }
}

/* ===== 公开：朋友圈聚合内容 ===== */
function isDue(source) {
    if (!source.enabled) return false
    if (!source.lastFetchedAt) return true
    const time = Date.parse(source.lastFetchedAt)
    if (!Number.isFinite(time)) return true
    return Date.now() - time > AUTO_REFRESH_INTERVAL_MS
}

export async function listFriendsFeed(options = {}) {
    const store = await readStore(true)
    const due = store.sources.filter(isDue).slice(0, AUTO_REFRESH_MAX_SOURCES)
    if (due.length) {
        await Promise.all(due.map((source) => refreshSource(store, source)))
        await writeStore(store)
    }

    const enabledSources = store.sources.filter((source) => source.enabled)
    const enabledIds = new Set(enabledSources.map((source) => source.id))
    const sourceId = String(options.sourceId || '').trim()
    const rawLimit = options.limit
    const hasLimit = rawLimit !== undefined && rawLimit !== null && String(rawLimit).trim() !== ''
    const limitValue = hasLimit ? Number(rawLimit) : NaN
    const limit = Number.isFinite(limitValue)
        ? Math.min(MAX_FEED_LIMIT, Math.max(1, Math.floor(limitValue)))
        : DEFAULT_FEED_LIMIT

    const items = store.items
        .filter((item) => enabledIds.has(item.sourceId))
        .filter((item) => !sourceId || item.sourceId === sourceId)
        .slice()
        .sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')))
        .slice(0, limit)
        .map((item) => ({
            id: item.id,
            sourceId: item.sourceId,
            sourceName: item.sourceName,
            title: item.title,
            link: item.link,
            excerpt: item.excerpt,
            cover: item.cover,
            publishedAt: item.publishedAt,
        }))

    const updatedAt = enabledSources
        .map((source) => source.lastFetchedAt || '')
        .filter(Boolean)
        .sort()
        .pop() || ''

    return {
        sources: enabledSources.map((source) => ({
            id: source.id,
            name: source.name,
            siteUrl: source.siteUrl,
            avatar: source.avatar,
            itemCount: source.lastItemCount,
        })),
        items,
        updatedAt,
    }
}
