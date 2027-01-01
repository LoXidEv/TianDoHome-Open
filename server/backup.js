import { listDashboardPosts } from './posts.js'
import {
    listAdminSignatures,
    listLotteryEntries,
    listSignatureCampaigns,
    listSignatureTokens,
} from './signatures.js'

/**
 * 后台数据备份：导出文章（含原始 Markdown）、访客签名、签名令牌、活动奖励与抽奖记录为单个 JSON，
 * 用于站长自行存档。不包含管理员账号（密码哈希）与访客临时草稿。
 */
export async function buildBackup() {
    const [posts, signatures, signatureTokens, signatureCampaigns, lotteryEntries] = await Promise.all([
        listDashboardPosts(),
        listAdminSignatures(),
        listSignatureTokens(),
        listSignatureCampaigns(),
        listLotteryEntries(),
    ])
    return {
        app: 'TianDoHome',
        version: 1,
        exportedAt: new Date().toISOString(),
        posts,
        signatures: signatures.items,
        signatureTokens,
        signatureCampaigns,
        lotteryEntries,
    }
}
