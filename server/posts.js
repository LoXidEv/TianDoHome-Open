import { marked } from 'marked'
import seedPosts from './seed/posts.js'
import { readJson, writeJson } from './storage.js'

/**
 * 博客文章：存储结构为 [{ id, markdown }]，Markdown 文件顶部为 frontmatter。
 * 公开 API 返回解析后的字段与渲染好的 HTML；后台 API 同时返回原始 Markdown 正文。
 */
function cleanScalar(text) {
    if (
        (text.startsWith('"') && text.endsWith('"')) ||
        (text.startsWith("'") && text.endsWith("'"))
    ) {
        return text.slice(1, -1)
    }
    if (text === 'true') return true
    if (text === 'false') return false
    if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text)
    return text
}

function parseScalar(value) {
    const text = String(value ?? '').trim()
    if (text.startsWith('[') && text.endsWith(']')) {
        return text
            .slice(1, -1)
            .split(',')
            .map((item) => cleanScalar(item.trim()))
            .filter(Boolean)
    }
    return cleanScalar(text)
}

export function parseFrontmatter(source) {
    const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(String(source || ''))
    if (!match) return { data: {}, body: String(source || '') }
    const data = {}
    match[1].split(/\r?\n/).forEach((line) => {
        const index = line.indexOf(':')
        if (index < 0) return
        const key = line.slice(0, index).trim()
        if (!key) return
        data[key] = parseScalar(line.slice(index + 1))
    })
    return { data, body: String(source || '').slice(match[0].length) }
}

const ORIGINS = ['original', 'repost', 'collected']

function normalizeOrigin(value) {
    const text = String(value || '').trim().toLowerCase()
    return ORIGINS.includes(text) ? text : 'original'
}

function readingTimeOf(body, value) {
    if (value) return Number(value) || value
    const plain = String(body || '')
        .replace(/```[\s\S]*?```/g, '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[#>*`_~-]/g, '')
        .trim()
    return Math.max(1, Math.ceil(plain.length / 260))
}

function renderHtml(body) {
    return marked.parse(body || '').replace(/<img /g, '<img data-preview ')
}

export function parsePost(record) {
    const id = String(record.id)
    const { data, body } = parseFrontmatter(record.markdown || '')
    return {
        id,
        title: data.title || id,
        excerpt: data.excerpt || '',
        date: data.date ? String(data.date) : '',
        category: data.category || '',
        tags: Array.isArray(data.tags) ? data.tags : [],
        origin: normalizeOrigin(data.origin),
        source: data.source ? String(data.source) : '',
        sourceUrl: data.sourceUrl ? String(data.sourceUrl) : '',
        cover: data.cover || '',
        coverAlt: data.coverAlt || '',
        readingTime: readingTimeOf(body, data.readingTime),
        enabled: data.enabled !== false,
        content: body.trim(),
        html: renderHtml(body),
    }
}

function formatLine(key, value) {
    const text = String(value ?? '').replace(/\r?\n/g, ' ').trim()
    if (text === '') return `${key}:`
    if (
        (text.startsWith('"') && text.endsWith('"')) ||
        (text.startsWith("'") && text.endsWith("'"))
    ) {
        return `${key}: ${text}`
    }
    if (/[:#]/.test(text) || text.startsWith('[') || text.startsWith('{')) {
        return `${key}: "${text.replaceAll('"', "'")}"`
    }
    return `${key}: ${text}`
}

export function serializePost(fields) {
    const tags = (Array.isArray(fields.tags) ? fields.tags : String(fields.tags || '').split(','))
        .map((tag) => String(tag).replace(/[,]/g, '').trim())
        .filter(Boolean)
    const lines = [
        '---',
        formatLine('title', fields.title),
        formatLine('excerpt', fields.excerpt),
        formatLine('date', fields.date),
        formatLine('category', fields.category),
        `tags: [${tags.join(', ')}]`,
        formatLine('cover', fields.cover),
        formatLine('coverAlt', fields.coverAlt),
        formatLine('readingTime', fields.readingTime),
        formatLine('origin', normalizeOrigin(fields.origin)),
        formatLine('source', fields.source),
        formatLine('sourceUrl', fields.sourceUrl),
        `enabled: ${fields.enabled === false ? 'false' : 'true'}`,
        '---',
        '',
        String(fields.content || '').trim(),
        '',
    ]
    return lines.join('\n')
}

async function getRawPosts() {
    const stored = await readJson('posts')
    if (Array.isArray(stored)) return stored
    return seedPosts
}

async function saveRawPosts(posts) {
    await writeJson('posts', posts)
}

function sortPosts(posts) {
    return [...posts].sort((a, b) => String(b.date).localeCompare(String(a.date)))
}

export async function listPublicPosts() {
    const raw = await getRawPosts()
    return sortPosts(
        raw
            .map(parsePost)
            .filter((post) => post.enabled !== false)
            .map(({ content, ...post }) => post)
    )
}

export async function getPublicPost(id) {
    const posts = await listPublicPosts()
    return posts.find((post) => String(post.id) === String(id)) || null
}

export async function listDashboardPosts() {
    const raw = await getRawPosts()
    // 后台额外返回原始 Markdown（与 src/content/blog/*.md 同格式），方便下载后迁移到本地站点
    return sortPosts(
        raw.map((record) => ({
            ...parsePost(record),
            markdown: record.markdown || '',
        }))
    )
}

function normalizeFields(body) {
    return {
        title: String(body.title || '').trim(),
        excerpt: String(body.excerpt || '').trim(),
        date: String(body.date || '').trim() || new Date().toISOString().slice(0, 10),
        category: String(body.category || '').trim(),
        tags: Array.isArray(body.tags)
            ? body.tags
            : String(body.tags || '')
                  .split(',')
                  .map((tag) => tag.trim())
                  .filter(Boolean),
        cover: String(body.cover || '').trim(),
        coverAlt: String(body.coverAlt || '').trim(),
        readingTime: body.readingTime ? Number(body.readingTime) : undefined,
        origin: normalizeOrigin(body.origin),
        source: String(body.source || '').trim(),
        sourceUrl: String(body.sourceUrl || '').trim(),
        enabled: body.enabled !== false,
        content: String(body.content || ''),
    }
}

function normalizeId(value) {
    return String(value || '').trim().replace(/[\\/]/g, '-')
}

export async function createPost(body) {
    const raw = await getRawPosts()
    let id = normalizeId(body.id || body.slug)
    if (!id) id = `post-${Date.now()}`
    if (raw.some((item) => String(item.id) === id)) {
        const error = new Error('文章 ID 已存在')
        error.status = 409
        throw error
    }
    const fields = normalizeFields(body)
    if (!fields.title) fields.title = id
    const record = { id, markdown: serializePost(fields) }
    await saveRawPosts([...raw, record])
    return parsePost(record)
}

export async function updatePost(id, body) {
    const raw = await getRawPosts()
    const index = raw.findIndex((item) => String(item.id) === String(id))
    if (index < 0) {
        const error = new Error('文章不存在')
        error.status = 404
        throw error
    }
    const fields = normalizeFields(body)
    if (!fields.title) fields.title = String(id)
    const record = { id: String(id), markdown: serializePost(fields) }
    const next = [...raw]
    next[index] = record
    await saveRawPosts(next)
    return parsePost(record)
}

export async function deletePost(id) {
    const raw = await getRawPosts()
    const next = raw.filter((item) => String(item.id) !== String(id))
    if (next.length === raw.length) {
        const error = new Error('文章不存在')
        error.status = 404
        throw error
    }
    await saveRawPosts(next)
    return true
}
