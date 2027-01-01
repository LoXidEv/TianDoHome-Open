import { reactive, ref } from 'vue'
import { marked } from 'marked'
import { apiUrl } from '@/utils/api'
import { i18n } from '@/i18n/i18n'
import { showNotice, hideNotice } from '@/utils/notice'

/**
 * 博客文章：
 * - 默认回退数据来自 src/content/blog/*.md（构建时打包，保证 API 不可用时仍可浏览）；
 * - 进入博客页面时再通过 /api/posts 获取后台管理的文章并替换为线上数据（期间显示顶部加载提示）。
 */
const modules = import.meta.glob('/src/content/blog/*.md', {
    query: '?raw',
    import: 'default',
    eager: true,
})

function parseScalar(value) {
    const text = value.trim()
    if (text.startsWith('[') && text.endsWith(']')) {
        return text
            .slice(1, -1)
            .split(',')
            .map(item => cleanScalar(item.trim()))
            .filter(Boolean)
    }
    return cleanScalar(text)
}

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

function parseFrontmatter(source) {
    const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source)
    if (!match) return { data: {}, body: source }
    const data = {}
    match[1].split(/\r?\n/).forEach((line) => {
        const index = line.indexOf(':')
        if (index < 0) return
        const key = line.slice(0, index).trim()
        if (!key) return
        data[key] = parseScalar(line.slice(index + 1))
    })
    return { data, body: source.slice(match[0].length) }
}

const ORIGINS = ['original', 'repost', 'collected']

function normalizeOrigin(value) {
    const text = String(value || '').trim().toLowerCase()
    return ORIGINS.includes(text) ? text : 'original'
}

function readingTimeOf(body, value) {
    if (value) return value
    const plain = body
        .replace(/```[\s\S]*?```/g, '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[#>*`_~-]/g, '')
        .trim()
    return Math.max(1, Math.ceil(plain.length / 260))
}

function toPost(path, raw) {
    const { data, body } = parseFrontmatter(raw)
    const fileId = path.split('/').pop().replace(/\.md$/i, '')
    const id = String(data.id || fileId)
    const html = marked.parse(body).replace(/<img /g, '<img data-preview ')
    return {
        id,
        title: data.title || id,
        excerpt: data.excerpt || '',
        date: data.date || '',
        category: data.category || '',
        tags: Array.isArray(data.tags) ? data.tags : [],
        origin: normalizeOrigin(data.origin),
        source: data.source || '',
        sourceUrl: data.sourceUrl || '',
        cover: data.cover || '',
        coverAlt: data.coverAlt || '',
        readingTime: readingTimeOf(body, data.readingTime),
        enabled: data.enabled !== false,
        html,
    }
}

const bundledPosts = Object.entries(modules)
    .map(([path, raw]) => toPost(path, raw))
    .filter(post => post.enabled)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))

export const blogPosts = ref(bundledPosts)

// 加载状态：done 为 true 表示已请求过（成功或失败），文章详情页据此区分「加载中」与「确实不存在」
export const blogPostsState = reactive({ loading: false, done: false })

let loaded = false
let loadingPromise = null
// 顶部加载提示（归属 id 为 blog-posts，切换页面时不会被其他页面的提示误关）
const NOTICE_ID = 'blog-posts'
let noticeShown = false

function showLoadingNotice() {
    if (noticeShown) return
    noticeShown = true
    showNotice(i18n.global.t('blog.loading'), {
        tone: 'loading',
        section: i18n.global.t('blog.title'),
        id: NOTICE_ID,
    })
}

function hideLoadingNotice() {
    if (!noticeShown) return
    noticeShown = false
    hideNotice(NOTICE_ID)
}

function normalizeRemotePost(post) {
    return {
        id: String(post.id),
        title: post.title || String(post.id),
        excerpt: post.excerpt || '',
        date: post.date || '',
        category: post.category || '',
        tags: Array.isArray(post.tags) ? post.tags : [],
        origin: normalizeOrigin(post.origin),
        source: post.source || '',
        sourceUrl: post.sourceUrl || '',
        cover: post.cover || '',
        coverAlt: post.coverAlt || '',
        readingTime: post.readingTime || 1,
        enabled: post.enabled !== false,
        html: post.html || '',
    }
}

/**
 * 进入博客页面时再向后端 API 获取文章列表：页面立即渲染（先用本地 Markdown 回退数据），
 * 请求期间只在顶部面包屑提示正在加载，不阻塞页面切换与内容展示；
 * 若已由首页静默预热，此时再以非静默方式进入博客页会把提示补上。
 * 失败时保留本地 Markdown 回退数据。已加载时直接复用。
 */
export async function loadBlogPosts(options = {}) {
    if (loaded) return blogPosts.value
    const silent = Boolean(options && options.silent)
    // 非静默进入博客 / 文章页：即使请求已在静默预热，也立即显示顶部加载提示
    if (!silent) showLoadingNotice()
    if (loadingPromise) return loadingPromise
    blogPostsState.loading = true
    loadingPromise = (async () => {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 6000)
        try {
            const response = await fetch(apiUrl('/api/posts'), { signal: controller.signal })
            if (!response.ok) throw new Error(`请求失败（${response.status}）`)
            const data = await response.json()
            if (data && Array.isArray(data.posts)) {
                blogPosts.value = data.posts
                    .map(normalizeRemotePost)
                    .filter(post => post.enabled)
                    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
                loaded = true
            }
        } catch (error) {
            console.warn(
                '[blog] 文章 API 加载失败，已使用本地 Markdown 数据：',
                error && error.message ? error.message : error
            )
        } finally {
            clearTimeout(timer)
            blogPostsState.loading = false
            blogPostsState.done = true
            hideLoadingNotice()
        }
        return blogPosts.value
    })()
    try {
        return await loadingPromise
    } finally {
        loadingPromise = null
    }
}
