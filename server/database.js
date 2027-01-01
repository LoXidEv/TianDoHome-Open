import { storageDriver } from './storage.js'
import { listDashboardPosts } from './posts.js'
import {
    listAdminSignatures,
    listLotteryEntries,
    listSignatureCampaigns,
    listSignatureTokens,
    clearSignatures,
    clearLotteryEntries,
    clearSignatureTokens,
    clearSignatureCampaigns,
} from './signatures.js'
import { EMAIL_TYPES, MAIL_LOCALES, getEmailTemplate, resetEmailTemplate, mailConfigured } from './mail.js'
import { listUsersSafe } from './auth.js'

/**
 * 后台数据库管理：
 * - 概览：存储驱动、各集合记录数与占用字节、功能统计、最近记录；
 * - 集合浏览：读取指定集合的完整数据（敏感字段已脱敏）；
 * - 清理：清空指定集合（路由层要求已登录且通过双因素验证）。
 */
function fail(status, message) {
    const error = new Error(message)
    error.status = status
    return error
}

function jsonBytes(value) {
    return Buffer.byteLength(JSON.stringify(value ?? null), 'utf8')
}

const CLEARERS = {
    signatures: clearSignatures,
    lottery: clearLotteryEntries,
    tokens: clearSignatureTokens,
    campaigns: clearSignatureCampaigns,
    email_template: async () => {
        await resetEmailTemplate()
        return { ok: true, removed: 1 }
    },
}

export function databaseCollections() {
    return ['posts', 'signatures', 'tokens', 'campaigns', 'lottery', 'email_template', 'users']
}

async function loadEverything() {
    const [posts, signatureData, tokens, campaigns, lottery, emailTemplate, users] = await Promise.all([
        listDashboardPosts(),
        listAdminSignatures(),
        listSignatureTokens(),
        listSignatureCampaigns(),
        listLotteryEntries(),
        getEmailTemplate(),
        listUsersSafe(),
    ])
    return {
        posts,
        signatures: signatureData.items,
        tokens,
        campaigns,
        lottery,
        email_template: [emailTemplate],
        users,
    }
}

export async function getDatabaseOverview() {
    const data = await loadEverything()
    const collectionMeta = [
        { name: 'posts', key: 'posts', clearable: false },
        { name: 'signatures', key: 'signature_store.signatures', clearable: true },
        { name: 'tokens', key: 'signature_store.tokens', clearable: true },
        { name: 'campaigns', key: 'signature_store.campaigns', clearable: true },
        { name: 'lottery', key: 'signature_store.lottery', clearable: true },
        { name: 'email_template', key: 'email_template', clearable: true },
        { name: 'users', key: 'users', clearable: false },
    ]
    const collections = collectionMeta.map((meta) => {
        const items = Array.isArray(data[meta.name]) ? data[meta.name] : []
        return {
            ...meta,
            count: items.length,
            bytes: jsonBytes(items),
        }
    })
    const totalBytes = collections.reduce((sum, item) => sum + item.bytes, 0)
    const activeTokens = data.tokens.filter((token) => (token.effectiveStatus || token.status) === 'active')
    const lotteryCampaigns = data.campaigns.filter((campaign) => campaign.lotteryEnabled)
    const winners = data.lottery.filter((entry) => entry.won)

    return {
        driver: storageDriver(),
        mailConfigured: mailConfigured(),
        generatedAt: new Date().toISOString(),
        collections,
        totalBytes,
        stats: {
            posts: {
                total: data.posts.length,
                enabled: data.posts.filter((post) => post.enabled !== false).length,
            },
            signatures: { total: data.signatures.length },
            tokens: {
                total: data.tokens.length,
                active: activeTokens.length,
                revoked: data.tokens.length - activeTokens.length,
            },
            campaigns: {
                total: data.campaigns.length,
                lottery: lotteryCampaigns.length,
            },
            lottery: {
                total: data.lottery.length,
                winners: winners.length,
            },
            email: {
                configured: Boolean(mailConfigured()),
                templateKeys: (() => {
                    const template = data.email_template[0]
                    if (!template) return 0
                    let count = 0
                    MAIL_LOCALES.forEach((locale) => {
                        const localeTemplate = template.locales && template.locales[locale]
                        if (!localeTemplate) return
                        if (String(localeTemplate.layoutHtml || '').trim()) count += 1
                        EMAIL_TYPES.forEach((type) => {
                            const entry = localeTemplate.emails && localeTemplate.emails[type]
                            if (!entry) return
                            count += ['subject', 'heading', 'body'].filter((key) =>
                                String(entry[key] || '').trim()
                            ).length
                        })
                    })
                    return count
                })(),
            },
        },
        recent: {
            posts: data.posts.slice(0, 5).map((post) => ({
                id: post.id,
                title: post.title,
                date: post.date || '',
                enabled: post.enabled !== false,
            })),
            signatures: data.signatures.slice(0, 5).map((item) => ({
                id: item.id,
                message: item.message || '',
                createdAt: item.createdAt || '',
            })),
            lottery: data.lottery.slice(0, 5),
        },
    }
}

export async function getDatabaseCollection(name) {
    const collection = String(name || '').trim()
    if (!databaseCollections().includes(collection)) {
        throw fail(400, '未知的数据集合')
    }
    const data = await loadEverything()
    const items = Array.isArray(data[collection]) ? data[collection] : []
    return {
        name: collection,
        count: items.length,
        bytes: jsonBytes(items),
        items,
    }
}

export async function clearDatabaseCollection(name) {
    const collection = String(name || '').trim()
    const clearer = CLEARERS[collection]
    if (!clearer) throw fail(400, '该集合不支持清空')
    return clearer()
}
