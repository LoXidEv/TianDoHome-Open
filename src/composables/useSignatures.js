import { reactive } from 'vue'
import { fetchJson } from '@/utils/api'

/**
 * 访客签名墙共享状态：
 * 展示页与导航栏签名画板共用同一份列表，提交后展示页即时更新。
 */
export const signatureState = reactive({
    items: [],
    page: 0,
    pageSize: 12,
    total: 0,
    hasMore: true,
    loading: false,
    loaded: false,
    error: '',
})

async function fetchPage(page, replace) {
    if (signatureState.loading) return
    signatureState.loading = true
    signatureState.error = ''
    try {
        const data = await fetchJson(
            `/api/signatures?page=${page}&pageSize=${signatureState.pageSize}`,
            { auth: false },
            10000
        )
        const items = Array.isArray(data && data.items) ? data.items : []
        if (replace) {
            signatureState.items = items
        } else {
            const known = new Set(signatureState.items.map((item) => item.id))
            signatureState.items = [...signatureState.items, ...items.filter((item) => !known.has(item.id))]
        }
        signatureState.page = Number(data && data.page) || page
        signatureState.total = Number(data && data.total) || 0
        signatureState.hasMore = Boolean(data && data.hasMore)
        signatureState.loaded = true
    } catch (error) {
        signatureState.error = (error && error.message) || ''
    } finally {
        signatureState.loading = false
    }
}

// 进站预热：首次进入网站时就把签名墙内容全部取回，避免打开签名页时等待
let preloadPromise = null
export function preloadSignatures() {
    if (preloadPromise) return preloadPromise
    preloadPromise = (async () => {
        if (!signatureState.loaded) await fetchPage(1, true)
        let guard = 0
        while (signatureState.loaded && signatureState.hasMore && !signatureState.error && guard < 20) {
            const before = signatureState.items.length
            await fetchPage(signatureState.page + 1, false)
            if (signatureState.items.length === before) break
            guard += 1
        }
    })().finally(() => {
        preloadPromise = null
    })
    return preloadPromise
}

export function useSignatures() {
    function loadSignatures() {
        return fetchPage(1, true)
    }

    function loadMore() {
        if (!signatureState.hasMore || signatureState.loading) return Promise.resolve()
        return fetchPage(signatureState.page + 1, false)
    }

    async function submitSignature(payload) {
        const data = await fetchJson(
            '/api/signatures',
            { method: 'POST', auth: false, body: payload },
            12000
        )
        const signature = data && data.signature
        if (signature) {
            const existed = signatureState.items.some((item) => item.id === signature.id)
            signatureState.items = [signature, ...signatureState.items.filter((item) => item.id !== signature.id)]
            if (!existed) signatureState.total += 1
            signatureState.loaded = true
        }
        // reward：令牌所属活动的奖励（链接 / 兑换码 / 说明），未分配活动时为 null
        return { signature: signature || null, reward: (data && data.reward) || null }
    }

    function verifySignatureToken(token) {
        return fetchJson(
            '/api/signatures/verify',
            { method: 'POST', auth: false, body: { token } },
            8000
        )
    }

    // 活动抽奖：提交签名后凭签名 ID + 邮箱参加，结果由后端通过 Resend 邮件通知
    function joinSignatureLottery(payload) {
        return fetchJson(
            '/api/signatures/lottery',
            { method: 'POST', auth: false, body: payload },
            20000
        )
    }

    return {
        loadSignatures,
        loadMore,
        submitSignature,
        verifySignatureToken,
        joinSignatureLottery,
    }
}
