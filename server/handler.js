import { loadLocalEnv } from './env.js'
import { getSite } from './site.js'
import {
    login,
    authenticate,
    changePassword,
    isValidPasswordHash,
    getBearerToken,
    getTotpState,
    beginTotpSetup,
    enableTotp,
    disableTotp,
    verifyTotpForUser,
} from './auth.js'
import {
    getDatabaseOverview,
    getDatabaseCollection,
    clearDatabaseCollection,
} from './database.js'
import {
    getRssDashboard,
    createRssSource,
    updateRssSource,
    deleteRssSource,
    refreshRssSources,
    listFriendsFeed,
} from './rss.js'
import {
    listPublicPosts,
    getPublicPost,
    listDashboardPosts,
    createPost,
    updatePost,
    deletePost,
} from './posts.js'
import {
    listPublicFriendLinks,
    submitFriendLink,
    getFriendLinksDashboard,
    createFriendLink,
    updateFriendLink,
    deleteFriendLink,
    reviewFriendLink,
    deleteFriendLinkApplication,
} from './friendLinks.js'
import { storageDriver } from './storage.js'
import { getCodingTime } from './codetime.js'
import { buildBackup } from './backup.js'
import {
    getEmailTemplate,
    getDefaultEmailTemplate,
    saveEmailTemplate,
    resetEmailTemplate,
} from './mail.js'
import {
    listSignatures,
    submitSignature,
    deleteSignature,
    listAdminSignatures,
    verifySignatureToken,
    listSignatureTokens,
    createSignatureToken,
    updateSignatureToken,
    deleteSignatureToken,
    listSignatureCampaigns,
    createSignatureCampaign,
    updateSignatureCampaign,
    deleteSignatureCampaign,
    joinSignatureLottery,
    deleteLotteryEntry,
} from './signatures.js'

// 本地开发 / 自托管：启动时读取 .env.local、.env（不覆盖已有环境变量）
loadLocalEnv()

const MAX_BODY_SIZE = 5 * 1024 * 1024

function applyCors(req, res) {
    const origin = process.env.CORS_ORIGIN || '*'
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-2FA-Code')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
    res.setHeader('Vary', 'Origin')
}

function sendJson(res, status, data, cacheControl = 'no-store') {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', cacheControl)
    res.end(JSON.stringify(data))
}

function sendXml(res, status, xml) {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8')
    res.setHeader('Cache-Control', 'public, max-age=300')
    res.end(xml)
}

async function readBody(req) {
    if (req.body !== undefined) {
        if (req.body === null) return {}
        if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body
        const text = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body)
        if (!text.trim()) return {}
        return JSON.parse(text)
    }
    const chunks = []
    let size = 0
    for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        size += buffer.length
        if (size > MAX_BODY_SIZE) {
            const error = new Error('请求体过大')
            error.status = 413
            throw error
        }
        chunks.push(buffer)
    }
    const text = Buffer.concat(chunks).toString('utf8')
    if (!text.trim()) return {}
    try {
        return JSON.parse(text)
    } catch {
        const error = new Error('请求体不是合法 JSON')
        error.status = 400
        throw error
    }
}

async function requireUser(req, res) {
    const user = await authenticate(getBearerToken(req))
    if (!user) {
        sendJson(res, 401, { error: '未登录或登录已过期' })
        return null
    }
    return user
}

/**
 * 数据库操作鉴权：登录 + 必须已绑定双因素验证器，并提供有效 X-2FA-Code 请求头。
 * 未绑定（totp_not_enabled）、验证码缺失（totp_required）或错误（totp_invalid）均返回 403。
 */
async function requireDatabaseUser(req, res) {
    const user = await requireUser(req, res)
    if (!user) return null
    const code = req.headers ? req.headers['x-2fa-code'] || '' : ''
    const check = await verifyTotpForUser(user.username, code)
    if (!check.ok) {
        const messages = {
            totp_not_enabled: '请先在「账号安全」中绑定双因素验证器后再操作数据库',
            totp_required: '数据库操作需要双因素验证码',
            totp_invalid: '双因素验证码不正确或已过期',
        }
        sendJson(res, 403, {
            error: messages[check.reason] || '数据库操作需要双因素验证',
            reason: check.reason,
        })
        return null
    }
    return user
}

function escapeXml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&apos;')
}

function cdata(value) {
    return `<![CDATA[${String(value ?? '').replaceAll(']]>', ']]]]><![CDATA[>')}]]>`
}

function resolveOrigin(req) {
    if (process.env.PUBLIC_SITE_URL) return process.env.PUBLIC_SITE_URL.replace(/\/+$/, '')
    const headers = req.headers || {}
    const proto = String(headers['x-forwarded-proto'] || 'https').split(',')[0].trim()
    const host = String(headers['x-forwarded-host'] || headers.host || 'localhost:5173').split(',')[0].trim()
    return `${proto}://${host}`
}

function buildFeed(site, posts, origin) {
    const website = site.website || {}
    const defaultLocale = (website.site && website.site.defaultLocale) || 'zh'
    const messages = (site.locales && (site.locales[defaultLocale] || site.locales.zh)) || {}
    const siteName = (messages.website && (messages.website.name || messages.website.title)) || 'TianDoHome'
    const description = (messages.website && messages.website.slogan) || ''
    const items = posts
        .map((post) => {
            const link = `${origin}/blog/${encodeURIComponent(post.id)}`
            const date = post.date ? new Date(post.date) : new Date()
            const pubDate = Number.isNaN(date.getTime()) ? new Date().toUTCString() : date.toUTCString()
            return [
                '    <item>',
                `      <title>${escapeXml(post.title)}</title>`,
                `      <link>${escapeXml(link)}</link>`,
                `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
                `      <pubDate>${pubDate}</pubDate>`,
                post.category ? `      <category>${escapeXml(post.category)}</category>` : '',
                `      <description>${escapeXml(post.excerpt || '')}</description>`,
                `      <content:encoded>${cdata(post.html || '')}</content:encoded>`,
                '    </item>',
            ]
                .filter(Boolean)
                .join('\n')
        })
        .join('\n')

    return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">',
        '  <channel>',
        `    <title>${escapeXml(siteName)}</title>`,
        `    <link>${escapeXml(origin)}</link>`,
        `    <description>${escapeXml(description)}</description>`,
        `    <language>${escapeXml(defaultLocale)}</language>`,
        `    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
        `    <atom:link href="${escapeXml(`${origin}/feed.xml`)}" rel="self" type="application/rss+xml" />`,
        items,
        '  </channel>',
        '</rss>',
        '',
    ]
        .filter((line) => line !== '')
        .join('\n')
}

export async function handleApi(req, res) {
    applyCors(req, res)
    if (req.method === 'OPTIONS') {
        res.statusCode = 204
        res.end()
        return
    }

    const url = new URL(req.url || '/', 'http://localhost')
    let pathname = url.pathname.replace(/\/+$/, '') || '/'
    // 友好订阅地址 /feed.xml 等价于 /api/feed
    if (pathname === '/feed.xml') pathname = '/api/feed'

    try {
        const method = String(req.method || 'GET').toUpperCase()

        if (method === 'GET' && pathname === '/api/health') {
            sendJson(res, 200, { ok: true, storage: storageDriver() })
            return
        }

        /* ===== CodeTime 编程时长（服务端代理，带 5 分钟内存缓存） ===== */
        if (method === 'GET' && pathname === '/api/codetime') {
            sendJson(res, 200, await getCodingTime(), 'public, max-age=300')
            return
        }

        /* ===== 访客签名墙 ===== */
        if (method === 'GET' && pathname === '/api/signatures') {
            sendJson(res, 200, await listSignatures({
                page: url.searchParams.get('page'),
                pageSize: url.searchParams.get('pageSize'),
            }))
            return
        }

        if (method === 'POST' && pathname === '/api/signatures') {
            const body = await readBody(req)
            // 返回 { signature, reward }：reward 为令牌所属活动的奖励，未分配活动时为 null
            sendJson(res, 201, await submitSignature(body))
            return
        }

        if (method === 'POST' && pathname === '/api/signatures/verify') {
            const body = await readBody(req)
            sendJson(res, 200, await verifySignatureToken(body.token))
            return
        }

        /* 活动抽奖：提交签名后凭签名 ID + 邮箱参加，中奖结果通过 Resend 邮件通知 */
        if (method === 'POST' && pathname === '/api/signatures/lottery') {
            const body = await readBody(req)
            sendJson(res, 200, await joinSignatureLottery(body))
            return
        }

        /* ===== 朋友圈：聚合订阅的 RSS 文章（公开） ===== */
        if (method === 'GET' && pathname === '/api/friends') {
            sendJson(res, 200, await listFriendsFeed({
                limit: url.searchParams.get('limit'),
                sourceId: url.searchParams.get('sourceId'),
            }))
            return
        }

        /* ===== 友链云配置（公开：已通过的云端友链 + 访客提交申请） ===== */
        if (method === 'GET' && pathname === '/api/friend-links') {
            sendJson(res, 200, { links: await listPublicFriendLinks() })
            return
        }

        if (method === 'POST' && pathname === '/api/friend-links/apply') {
            const body = await readBody(req)
            sendJson(res, 201, await submitFriendLink(body))
            return
        }

        /* ===== 公开文章 / 订阅流 ===== */
        if (method === 'GET' && pathname === '/api/posts') {
            const singleId = url.searchParams.get('id')
            if (singleId) {
                const post = await getPublicPost(singleId)
                if (!post) {
                    sendJson(res, 404, { error: '文章不存在' })
                    return
                }
                sendJson(res, 200, { post })
                return
            }
            sendJson(res, 200, { posts: await listPublicPosts() })
            return
        }

        if (method === 'GET' && pathname.startsWith('/api/posts/')) {
            const id = decodeURIComponent(pathname.slice('/api/posts/'.length))
            const post = await getPublicPost(id)
            if (!post) {
                sendJson(res, 404, { error: '文章不存在' })
                return
            }
            sendJson(res, 200, { post })
            return
        }

        if (method === 'GET' && pathname === '/api/feed') {
            const site = await getSite()
            const posts = await listPublicPosts()
            sendXml(res, 200, buildFeed(site, posts, resolveOrigin(req)))
            return
        }

        /* ===== 鉴权 ===== */
        if (method === 'POST' && pathname === '/api/auth/login') {
            const body = await readBody(req)
            const passwordHash = String(body.passwordHash || '')
            if (!isValidPasswordHash(passwordHash)) {
                sendJson(res, 400, { error: '密码需经前端哈希后传输' })
                return
            }
            const result = await login(String(body.username || '').trim(), passwordHash)
            if (!result) {
                sendJson(res, 401, { error: '用户名或密码错误' })
                return
            }
            sendJson(res, 200, result)
            return
        }

        if (method === 'GET' && pathname === '/api/auth/me') {
            const user = await requireUser(req, res)
            if (!user) return
            sendJson(res, 200, { user })
            return
        }

        if (method === 'POST' && pathname === '/api/auth/change-password') {
            const user = await requireUser(req, res)
            if (!user) return
            const body = await readBody(req)
            const result = await changePassword(
                user.username,
                String(body.currentPasswordHash || ''),
                String(body.newPasswordHash || '')
            )
            if (!result.ok) {
                sendJson(res, result.status || 400, { error: result.message })
                return
            }
            sendJson(res, 200, { user: result.user })
            return
        }

        /* ===== 双因素验证（Google Authenticator TOTP，仅用于数据库操作） ===== */
        if (method === 'GET' && pathname === '/api/auth/2fa') {
            const user = await requireUser(req, res)
            if (!user) return
            const state = await getTotpState(user.username)
            sendJson(res, 200, { ...state, user })
            return
        }

        if (method === 'POST' && (pathname === '/api/auth/2fa/setup' || pathname === '/api/auth/2fa-setup')) {
            const user = await requireUser(req, res)
            if (!user) return
            const result = await beginTotpSetup(user.username)
            if (!result.ok) {
                sendJson(res, result.status || 400, { error: result.message })
                return
            }
            sendJson(res, 200, result)
            return
        }

        if (method === 'POST' && (pathname === '/api/auth/2fa/enable' || pathname === '/api/auth/2fa-enable')) {
            const user = await requireUser(req, res)
            if (!user) return
            const body = await readBody(req)
            const result = await enableTotp(user.username, String(body.code || ''))
            if (!result.ok) {
                sendJson(res, result.status || 400, { error: result.message })
                return
            }
            sendJson(res, 200, { user: result.user })
            return
        }

        if (method === 'POST' && (pathname === '/api/auth/2fa/disable' || pathname === '/api/auth/2fa-disable')) {
            const user = await requireUser(req, res)
            if (!user) return
            const body = await readBody(req)
            const result = await disableTotp(user.username, String(body.code || ''))
            if (!result.ok) {
                sendJson(res, result.status || 400, { error: result.message })
                return
            }
            sendJson(res, 200, { user: result.user })
            return
        }

        /* ===== 后台：总览数据（登录即可，不需要双因素验证） ===== */
        if (method === 'GET' && pathname === '/api/dashboard/overview') {
            const user = await requireUser(req, res)
            if (!user) return
            sendJson(res, 200, await getDatabaseOverview())
            return
        }

        /* ===== 后台：数据库管理（需要登录 + 双因素验证） ===== */
        if (pathname === '/api/dashboard/database') {
            const user = await requireDatabaseUser(req, res)
            if (!user) return
            if (method === 'GET') {
                const action = url.searchParams.get('action') || 'overview'
                if (action === 'collection') {
                    sendJson(res, 200, await getDatabaseCollection(url.searchParams.get('name')))
                    return
                }
                sendJson(res, 200, await getDatabaseOverview())
                return
            }
            if (method === 'POST' || method === 'DELETE') {
                const body = await readBody(req)
                const action = String(body.action || url.searchParams.get('action') || '')
                const name = String(body.name || url.searchParams.get('name') || '')
                if (action !== 'clear' && method !== 'DELETE') {
                    sendJson(res, 400, { error: '不支持的数据库操作' })
                    return
                }
                const result = await clearDatabaseCollection(name)
                sendJson(res, 200, { ...result, name })
                return
            }
        }

        /* ===== 后台：朋友圈 RSS 订阅管理 ===== */
        if (pathname === '/api/dashboard/rss') {
            const user = await requireUser(req, res)
            if (!user) return
            if (method === 'GET') {
                sendJson(res, 200, await getRssDashboard())
                return
            }
            if (method === 'POST') {
                const body = await readBody(req)
                const action = String(body.action || url.searchParams.get('action') || '')
                if (action === 'refresh') {
                    const id = String(body.id || url.searchParams.get('id') || '')
                    sendJson(res, 200, await refreshRssSources(id))
                    return
                }
                sendJson(res, 201, { source: await createRssSource(body) })
                return
            }
            if (method === 'PUT') {
                const body = await readBody(req)
                const id = url.searchParams.get('id') || String(body.id || '')
                sendJson(res, 200, { source: await updateRssSource(id, body) })
                return
            }
            if (method === 'DELETE') {
                const id = url.searchParams.get('id') || ''
                sendJson(res, 200, await deleteRssSource(id))
                return
            }
        }

        /* ===== 后台：友链云配置与申请审核 ===== */
        if (pathname === '/api/dashboard/friend-links') {
            const user = await requireUser(req, res)
            if (!user) return
            if (method === 'GET') {
                sendJson(res, 200, await getFriendLinksDashboard())
                return
            }
            if (method === 'POST') {
                const body = await readBody(req)
                sendJson(res, 201, { link: await createFriendLink(body) })
                return
            }
            if (method === 'PUT') {
                const body = await readBody(req)
                const id = url.searchParams.get('id') || String(body.id || '')
                sendJson(res, 200, { link: await updateFriendLink(id, body) })
                return
            }
            if (method === 'DELETE') {
                const id = url.searchParams.get('id') || ''
                sendJson(res, 200, await deleteFriendLink(id))
                return
            }
        }

        if (pathname === '/api/dashboard/friend-links/review') {
            const user = await requireUser(req, res)
            if (!user) return
            if (method === 'POST') {
                const body = await readBody(req)
                const result = await reviewFriendLink(String(body.id || ''), {
                    action: body.decision,
                    reason: body.reason,
                })
                sendJson(res, 200, result)
                return
            }
        }

        if (pathname === '/api/dashboard/friend-links/applications') {
            const user = await requireUser(req, res)
            if (!user) return
            if (method === 'DELETE') {
                const id = url.searchParams.get('id') || ''
                sendJson(res, 200, await deleteFriendLinkApplication(id))
                return
            }
        }

        /* ===== 后台：签名许可令牌管理 ===== */
        if (pathname === '/api/dashboard/signature-tokens') {
            const user = await requireUser(req, res)
            if (!user) return
            if (method === 'GET') {
                sendJson(res, 200, { tokens: await listSignatureTokens() })
                return
            }
            if (method === 'POST') {
                const body = await readBody(req)
                sendJson(res, 201, { token: await createSignatureToken(body) })
                return
            }
            if (method === 'PUT') {
                const body = await readBody(req)
                const id = url.searchParams.get('id') || String(body.id || '')
                sendJson(res, 200, { token: await updateSignatureToken(id, body) })
                return
            }
            if (method === 'DELETE') {
                const id = url.searchParams.get('id') || ''
                sendJson(res, 200, await deleteSignatureToken(id))
                return
            }
        }

        /* ===== 后台：数据备份下载（文章 / 签名 / 签名令牌） ===== */
        if (method === 'GET' && pathname === '/api/dashboard/backup') {
            const user = await requireUser(req, res)
            if (!user) return
            sendJson(res, 200, await buildBackup())
            return
        }

        /* ===== 后台：抽奖通知邮件模板（主题 / HTML 样式，支持占位符） ===== */
        if (pathname === '/api/dashboard/email-template') {
            const user = await requireUser(req, res)
            if (!user) return
            if (method === 'GET') {
                sendJson(res, 200, {
                    template: await getEmailTemplate(),
                    defaults: getDefaultEmailTemplate(),
                })
                return
            }
            if (method === 'PUT') {
                const body = await readBody(req)
                const template =
                    body && body.reset === true
                        ? await resetEmailTemplate()
                        : await saveEmailTemplate(body)
                sendJson(res, 200, { template, defaults: getDefaultEmailTemplate() })
                return
            }
        }

        /* ===== 后台：签名活动奖励管理 ===== */
        if (pathname === '/api/dashboard/signature-campaigns') {
            const user = await requireUser(req, res)
            if (!user) return
            if (method === 'GET') {
                sendJson(res, 200, { campaigns: await listSignatureCampaigns() })
                return
            }
            if (method === 'POST') {
                const body = await readBody(req)
                sendJson(res, 201, { campaign: await createSignatureCampaign(body) })
                return
            }
            if (method === 'PUT') {
                const body = await readBody(req)
                const id = url.searchParams.get('id') || String(body.id || '')
                sendJson(res, 200, { campaign: await updateSignatureCampaign(id, body) })
                return
            }
            if (method === 'DELETE') {
                const id = url.searchParams.get('id') || ''
                sendJson(res, 200, await deleteSignatureCampaign(id))
                return
            }
        }

        /* ===== 后台：删除单个抽奖参与记录（释放签名 / 邮箱参与资格与中奖名额） ===== */
        if (pathname === '/api/dashboard/lottery-entries') {
            const user = await requireUser(req, res)
            if (!user) return
            if (method === 'DELETE') {
                const id = url.searchParams.get('id') || ''
                sendJson(res, 200, await deleteLotteryEntry(id))
                return
            }
        }

        /* ===== 后台：访客签名管理（仅后台可删除） ===== */
        if (pathname === '/api/dashboard/signatures') {
            const user = await requireUser(req, res)
            if (!user) return
            if (method === 'GET') {
                sendJson(res, 200, await listAdminSignatures())
                return
            }
            if (method === 'DELETE') {
                const id = url.searchParams.get('id') || ''
                sendJson(res, 200, await deleteSignature(id))
                return
            }
        }

        /* ===== 后台：文章管理 ===== */
        if (method === 'GET' && pathname === '/api/dashboard/posts') {
            const user = await requireUser(req, res)
            if (!user) return
            sendJson(res, 200, { posts: await listDashboardPosts() })
            return
        }

        if (method === 'POST' && pathname === '/api/dashboard/posts') {
            const user = await requireUser(req, res)
            if (!user) return
            const body = await readBody(req)
            const post = await createPost(body)
            sendJson(res, 201, { post })
            return
        }

        if ((method === 'PUT' || method === 'DELETE') && pathname === '/api/dashboard/posts') {
            const user = await requireUser(req, res)
            if (!user) return
            const queryId = url.searchParams.get('id') || ''
            if (method === 'PUT') {
                const body = await readBody(req)
                const id = queryId || String(body.id || '')
                if (!id) {
                    sendJson(res, 400, { error: '缺少文章 ID' })
                    return
                }
                const post = await updatePost(id, body)
                sendJson(res, 200, { post })
                return
            }
            if (!queryId) {
                sendJson(res, 400, { error: '缺少文章 ID' })
                return
            }
            await deletePost(queryId)
            sendJson(res, 200, { ok: true })
            return
        }

        if (pathname.startsWith('/api/dashboard/posts/')) {
            const id = decodeURIComponent(pathname.slice('/api/dashboard/posts/'.length))
            if (method === 'PUT') {
                const user = await requireUser(req, res)
                if (!user) return
                const body = await readBody(req)
                const post = await updatePost(id, body)
                sendJson(res, 200, { post })
                return
            }
            if (method === 'DELETE') {
                const user = await requireUser(req, res)
                if (!user) return
                await deletePost(id)
                sendJson(res, 200, { ok: true })
                return
            }
        }

        sendJson(res, 404, { error: '接口不存在' })
    } catch (error) {
        const status = error && error.status ? error.status : 500
        if (status >= 500) console.error('[api]', error)
        if (!res.headersSent) {
            const payload = { error: (error && error.message) || '服务器内部错误' }
            if (error && error.reason) payload.reason = error.reason
            sendJson(res, status, payload)
        } else {
            res.end()
        }
    }
}
