import crypto from 'node:crypto'
import { readJson, writeJson } from './storage.js'
import { mailConfigured, normalizeMailLocale, sendFriendReviewEmail } from './mail.js'

/**
 * 友链云配置：
 * - links：已展示的云端友链（后台手动添加 + 访客申请审核通过），与本地 website.jsonc 的 friend.links 合并展示；
 * - applications：访客提交的友链申请，状态 pending / approved / rejected。
 * 存储键 friend_links，结构 { links: [], applications: [] }。
 */
const STORE_KEY = 'friend_links'

const LIMITS = {
    title: 60,
    desc: 200,
    url: 500,
    avatar: 500,
    email: 120,
    message: 500,
    reason: 500,
}

function fail(status, message, reason) {
    const error = new Error(message)
    error.status = status
    if (reason) error.reason = reason
    return error
}

function createId(prefix) {
    return `${prefix}_${crypto.randomBytes(4).toString('hex')}`
}

function textOf(value, max, label) {
    const text = String(value ?? '').trim()
    if (text.length > max) {
        throw fail(400, `${label}最多 ${max} 个字符`)
    }
    return text
}

function normalizeUrl(value) {
    const raw = String(value ?? '').trim()
    if (!raw) return ''
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`
    let url
    try {
        url = new URL(withScheme)
    } catch {
        throw fail(400, '站点链接格式不正确')
    }
    if (!/^https?:$/i.test(url.protocol) || !url.hostname) {
        throw fail(400, '站点链接仅支持 http / https')
    }
    return url.toString()
}

function normalizeEmail(value) {
    const email = String(value ?? '').trim().toLowerCase()
    if (!email) return ''
    if (email.length > LIMITS.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw fail(400, '邮箱格式不正确')
    }
    return email
}

function urlKey(value) {
    return String(value || '').trim().replace(/\/+$/, '').toLowerCase()
}

function normalizeStore(raw) {
    const data = raw && typeof raw === 'object' ? raw : {}
    return {
        links: Array.isArray(data.links) ? data.links.filter((item) => item && item.url) : [],
        applications: Array.isArray(data.applications)
            ? data.applications.filter((item) => item && item.id)
            : [],
    }
}

async function loadStore() {
    return normalizeStore(await readJson(STORE_KEY))
}

async function saveStore(store) {
    await writeJson(STORE_KEY, store)
}

function publicLink(link) {
    return {
        id: link.id,
        title: link.title || '',
        desc: link.desc || '',
        url: link.url || '',
        avatar: link.avatar || '',
    }
}

function parseLinkFields(input = {}) {
    const title = textOf(input.title, LIMITS.title, '站点名称')
    const url = normalizeUrl(input.url)
    const desc = textOf(input.desc, LIMITS.desc, '站点简介')
    const avatar = textOf(input.avatar, LIMITS.avatar, '头像地址')
    if (!title) throw fail(400, '请填写站点名称')
    if (!url) throw fail(400, '请填写站点链接')
    if (!desc) throw fail(400, '请填写站点简介')
    return { title, desc, url, avatar }
}

/** 公开：已审核通过的云端友链列表 */
export async function listPublicFriendLinks() {
    const store = await loadStore()
    return store.links.map(publicLink)
}

/** 公开：访客提交友链申请（待后台审核） */
export async function submitFriendLink(input = {}) {
    const fields = parseLinkFields(input)
    const email = normalizeEmail(input.email)
    const message = textOf(input.message, LIMITS.message, '留言')

    const store = await loadStore()
    const key = urlKey(fields.url)
    const existsInLinks = store.links.some((link) => urlKey(link.url) === key)
    const existsInPending = store.applications.some(
        (item) => item.status === 'pending' && urlKey(item.url) === key
    )
    if (existsInLinks) {
        throw fail(409, '该站点已在友链中', 'friend_exists')
    }
    if (existsInPending) {
        throw fail(409, '该站点已提交过申请，请耐心等待审核', 'friend_pending')
    }

    const application = {
        id: createId('fla'),
        ...fields,
        email,
        message,
        // 记录访客提交时站点语言，审核结果邮件按该语言发送
        locale: normalizeMailLocale(input.lang || input.locale),
        status: 'pending',
        reason: '',
        createdAt: new Date().toISOString(),
        reviewedAt: '',
    }
    await saveStore({ ...store, applications: [application, ...store.applications] })
    return { ok: true, application: { id: application.id, status: application.status } }
}

/** 后台：友链与申请列表 */
export async function getFriendLinksDashboard() {
    const store = await loadStore()
    return {
        links: [...store.links].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
        applications: [...store.applications].sort((a, b) =>
            String(b.createdAt).localeCompare(String(a.createdAt))
        ),
        mailConfigured: mailConfigured(),
    }
}

/** 后台：手动新增云端友链 */
export async function createFriendLink(input = {}) {
    const fields = parseLinkFields(input)
    const store = await loadStore()
    const key = urlKey(fields.url)
    if (store.links.some((link) => urlKey(link.url) === key)) {
        throw fail(409, '该站点链接已存在')
    }
    const link = {
        id: createId('fl'),
        ...fields,
        source: 'manual',
        createdAt: new Date().toISOString(),
    }
    await saveStore({ ...store, links: [link, ...store.links] })
    return link
}

/** 后台：编辑云端友链 */
export async function updateFriendLink(id, input = {}) {
    const store = await loadStore()
    const index = store.links.findIndex((link) => String(link.id) === String(id))
    if (index < 0) throw fail(404, '友链不存在')
    const fields = parseLinkFields(input)
    const key = urlKey(fields.url)
    const duplicated = store.links.some(
        (link, i) => i !== index && urlKey(link.url) === key
    )
    if (duplicated) throw fail(409, '该站点链接已存在')
    const next = [...store.links]
    next[index] = { ...store.links[index], ...fields }
    await saveStore({ ...store, links: next })
    return next[index]
}

/** 后台：删除云端友链（不影响本地配置中的友链） */
export async function deleteFriendLink(id) {
    const store = await loadStore()
    const next = store.links.filter((link) => String(link.id) !== String(id))
    if (next.length === store.links.length) throw fail(404, '友链不存在')
    await saveStore({ ...store, links: next })
    return { ok: true }
}

/**
 * 后台：审核申请
 * - approve：通过并加入云端友链；若申请填写了邮箱，发送通过通知
 * - reject：拒绝并记录原因；若申请填写了邮箱，发送含原因的拒绝通知
 * 邮件发送失败不会回滚审核结果，结果中返回 mailSent / mailError 供后台提示。
 */
export async function reviewFriendLink(id, { action, reason } = {}) {
    const mode = String(action || '').trim().toLowerCase()
    if (mode !== 'approve' && mode !== 'reject') {
        throw fail(400, '不支持的审核操作')
    }
    const store = await loadStore()
    const index = store.applications.findIndex((item) => String(item.id) === String(id))
    if (index < 0) throw fail(404, '申请不存在')
    const application = store.applications[index]
    if (application.status !== 'pending') {
        throw fail(400, '该申请已处理')
    }

    const rejectReason = mode === 'reject'
        ? textOf(reason, LIMITS.reason, '拒绝原因')
        : ''
    const reviewedAt = new Date().toISOString()
    let link = null
    let links = store.links

    if (mode === 'approve') {
        const key = urlKey(application.url)
        const existing = links.find((item) => urlKey(item.url) === key)
        if (existing) {
            link = existing
        } else {
            link = {
                id: createId('fl'),
                title: application.title,
                desc: application.desc,
                url: application.url,
                avatar: application.avatar,
                source: 'apply',
                createdAt: reviewedAt,
            }
            links = [link, ...links]
        }
    }

    const applications = [...store.applications]
    applications[index] = {
        ...application,
        status: mode === 'approve' ? 'approved' : 'rejected',
        reason: rejectReason,
        reviewedAt,
    }
    await saveStore({ links, applications })

    let mailSent = false
    let mailError = ''
    if (application.email) {
        try {
            await sendFriendReviewEmail({
                to: application.email,
                approved: mode === 'approve',
                name: application.title,
                url: link ? link.url : application.url,
                reason: rejectReason,
                lang: application.locale || 'zh',
            })
            mailSent = true
        } catch (error) {
            mailError = (error && error.message) || '邮件发送失败'
        }
    }

    return {
        application: applications[index],
        link,
        mailSent,
        mailError,
        mailSkipped: !application.email,
    }
}

/** 后台：删除申请记录 */
export async function deleteFriendLinkApplication(id) {
    const store = await loadStore()
    const next = store.applications.filter((item) => String(item.id) !== String(id))
    if (next.length === store.applications.length) throw fail(404, '申请不存在')
    await saveStore({ ...store, applications: next })
    return { ok: true }
}
