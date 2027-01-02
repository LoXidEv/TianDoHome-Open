<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import QRCode from 'qrcode'
import config from '@/config'
import { clearToken, fetchJson, getToken, setToken } from '@/utils/api'
import { hideNotice, showNotice } from '@/utils/notice'
import { generateCampaignPoster } from '@/utils/campaignPoster'
import { hashPasswordForTransport } from '@/utils/password'

/**
 * 后台管理系统（/dashboard，全屏桌面端布局：侧边栏 + 顶栏）
 * - 登录：调用 /api/auth/login 获取令牌，保存在 localStorage；
 * - 总览：站点内容与运营数据统计；
 * - 文章管理：新建 / 编辑 / 删除 Markdown 文章；
 * - 活动奖励：配置签名后可领取的活动奖励（指向链接 / 兑换码 / 说明 / 抽奖）；
 * - 签名令牌：生成 / 停用 / 启用 / 删除访客签名许可令牌，并分配所属活动；
 * - 签名管理：查看并删除访客提交的签名（访客无法自行删除）；
 * - 数据库管理：浏览 / 导出 / 清理后端存储集合（启用双因素验证后需要验证码）；
 * - 账号安全：修改管理员密码、Google Authenticator 双因素验证；
 * 所有操作结果统一使用顶部面包屑提示展示。
 */
const { t, te, locale } = useI18n()

const checking = ref(true)
const user = ref(null)
const tab = ref('overview')

// 站点 Logo：侧边栏品牌用 SVG，海报 / 邮件预览用 PNG
const SITE_LOGO_SVG = '/img/logo/TianDoSLogo.svg'
const SITE_LOGO_PNG = '/img/logo/TDSLogo.png'
const brandLogo = SITE_LOGO_SVG

const TAB_TITLES = {
    overview: 'dashboard.overview.title',
    posts: 'dashboard.posts.title',
    campaigns: 'dashboard.campaigns.title',
    email: 'dashboard.email.title',
    rss: 'dashboard.rss.title',
    friendlinks: 'dashboard.friendLinks.title',
    tokens: 'dashboard.tokens.title',
    signatures: 'dashboard.signatures.title',
    database: 'dashboard.database.title',
    account: 'dashboard.account.title',
}

const activeTabTitle = computed(() => {
    const key = TAB_TITLES[tab.value]
    return key && te(key) ? t(key) : t('dashboard.title')
})

function tr(key, fallback = '') {
    return te(key) ? t(key) : fallback
}

function notify(message, tone = 'success') {
    showNotice(message, { tone, section: tr('dashboard.notice.section', 'Dashboard') })
}

// 后台数据加载中的顶部面包屑提示：只提示正在请求数据，不阻塞页面切换与内容展示
const DASHBOARD_NOTICE_ID = 'dashboard-loading'

function showDashboardLoading(message) {
    showNotice(message, {
        tone: 'loading',
        section: tr('dashboard.notice.section', 'Dashboard'),
        id: DASHBOARD_NOTICE_ID,
    })
}

function hideDashboardLoading() {
    hideNotice(DASHBOARD_NOTICE_ID)
}

/* ===== 登录 / 登出 ===== */
const loginForm = reactive({ username: '', password: '' })
const loginBusy = ref(false)

async function handleLogin() {
    if (!loginForm.username.trim() || !loginForm.password) {
        notify(t('dashboard.login.msgRequired'), 'error')
        return
    }
    loginBusy.value = true
    try {
        // 密码只以哈希形式传输，避免明文出现在网络请求与日志中
        const passwordHash = await hashPasswordForTransport(loginForm.password)
        const result = await fetchJson(
            '/api/auth/login',
            { method: 'POST', auth: false, body: { username: loginForm.username.trim(), passwordHash } },
            10000
        )
        setToken(result.token)
        user.value = result.user
        loginForm.password = ''
        // 后台面板立即展示，数据在后台加载期间只以顶部面包屑提示正在请求
        showDashboardLoading(t('dashboard.loadingData'))
        try {
            await Promise.all([loadOverview(), loadPosts(), loadCampaigns(), loadTokens(), loadSignatures(), loadEmailTemplate()])
        } finally {
            hideDashboardLoading()
        }
    } catch (error) {
        notify(error.message || t('dashboard.login.msgFailed'), 'error')
    } finally {
        loginBusy.value = false
    }
}

/* ===== 数据备份下载 ===== */
const backupBusy = ref(false)

async function downloadBackup() {
    if (backupBusy.value) return
    backupBusy.value = true
    try {
        const data = await fetchJson('/api/dashboard/backup', {}, 20000)
        const stamp = new Date().toISOString().replace(/\.\d+Z$/, '').replace(/[-:]/g, '').replace('T', '-')
        const fileName = `tiandohome-backup-${stamp}.json`
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = fileName
        document.body.appendChild(link)
        link.click()
        link.remove()
        URL.revokeObjectURL(url)
        notify(t('dashboard.head.msgBackupDownloaded', { file: fileName }))
    } catch (error) {
        notify(error.message || t('dashboard.head.msgBackupFailed'), 'error')
    } finally {
        backupBusy.value = false
    }
}

function handleLogout() {
    clearToken()
    user.value = null
    posts.value = []
    campaigns.value = []
    tokens.value = []
    signatures.value = []
    overview.value = null
    editorOpen.value = false
    campaignEditorOpen.value = false
    tab.value = 'overview'
    // 清理双因素与数据库访问状态
    resetTwoFactorState()
    lockDatabase()
    notify(t('dashboard.head.loggedOut'), 'info')
}

/* ===== 文章管理 ===== */
const posts = ref([])
const postsLoading = ref(false)
const editorOpen = ref(false)
const editingId = ref('')
const postSaving = ref(false)
const postForm = reactive({
    id: '',
    title: '',
    excerpt: '',
    date: '',
    category: '',
    tags: '',
    cover: '',
    coverAlt: '',
    readingTime: '',
    origin: 'original',
    source: '',
    sourceUrl: '',
    enabled: true,
    content: '',
})

const ORIGIN_LABEL_KEYS = {
    original: 'originOriginal',
    repost: 'originRepost',
    collected: 'originCollected',
}

function originLabel(value) {
    return t(`dashboard.posts.${ORIGIN_LABEL_KEYS[value] || 'originOriginal'}`)
}

function todayString() {
    return new Date().toISOString().slice(0, 10)
}

// 下载为站点本地文章格式（frontmatter + Markdown），可直接放入 src/content/blog/<id>.md
function downloadPost(post) {
    if (!post || !post.markdown) {
        notify(t('dashboard.posts.msgDownloadFailed'), 'error')
        return
    }
    const blob = new Blob([post.markdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${post.id}.md`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    notify(t('dashboard.posts.msgDownloaded', { id: post.id }))
}

/* ===== 上传 Markdown 文件并解析 frontmatter 自动填写文章表单 ===== */
const fileInput = ref(null)

function cleanScalar(text) {
    const value = String(text || '').trim()
    if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
    ) {
        return value.slice(1, -1)
    }
    if (value === 'true') return true
    if (value === 'false') return false
    if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value)
    return value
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

function parseFrontmatter(source) {
    const text = String(source || '').replace(/^\uFEFF/, '')
    const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text)
    if (!match) return { data: {}, body: text }
    const data = {}
    match[1].split(/\r?\n/).forEach((line) => {
        const index = line.indexOf(':')
        if (index < 0) return
        const key = line.slice(0, index).trim()
        if (!key) return
        data[key] = parseScalar(line.slice(index + 1))
    })
    return { data, body: text.slice(match[0].length) }
}

function triggerUpload() {
    if (!fileInput.value) return
    // 清空后允许重复选择同一个文件
    fileInput.value.value = ''
    fileInput.value.click()
}

async function handleUpload(event) {
    const file = event.target.files && event.target.files[0]
    if (!file) return
    try {
        const raw = await file.text()
        const { data, body } = parseFrontmatter(raw)
        const fileId = file.name.replace(/\.md$/i, '')
        editingId.value = ''
        resetPostForm()
        Object.assign(postForm, {
            id: String(data.id || fileId),
            title: String(data.title || fileId),
            excerpt: String(data.excerpt || ''),
            date: data.date ? String(data.date) : todayString(),
            category: String(data.category || ''),
            tags: Array.isArray(data.tags) ? data.tags.join(', ') : String(data.tags || ''),
            cover: String(data.cover || ''),
            coverAlt: String(data.coverAlt || ''),
            readingTime: data.readingTime ? String(data.readingTime) : '',
            origin: ['original', 'repost', 'collected'].includes(String(data.origin || ''))
                ? String(data.origin)
                : 'original',
            source: String(data.source || ''),
            sourceUrl: String(data.sourceUrl || ''),
            enabled: data.enabled !== false,
            content: body.replace(/^\r?\n+/, ''),
        })
        editorOpen.value = true
        notify(t('dashboard.posts.msgUploaded', { name: file.name }))
    } catch {
        notify(t('dashboard.posts.msgUploadFailed'), 'error')
    }
}

function resetPostForm() {
    Object.assign(postForm, {
        id: '',
        title: '',
        excerpt: '',
        date: todayString(),
        category: '',
        tags: '',
        cover: '',
        coverAlt: '',
        readingTime: '',
        origin: 'original',
        source: '',
        sourceUrl: '',
        enabled: true,
        content: '',
    })
}

async function loadPosts() {
    postsLoading.value = true
    try {
        const data = await fetchJson('/api/dashboard/posts')
        posts.value = Array.isArray(data.posts) ? data.posts : []
    } catch (error) {
        notify(error.message || t('dashboard.posts.msgLoadFailed'), 'error')
    } finally {
        postsLoading.value = false
    }
}

function newPost() {
    editingId.value = ''
    resetPostForm()
    editorOpen.value = true
}

function editPost(post) {
    editingId.value = post.id
    Object.assign(postForm, {
        id: post.id,
        title: post.title || '',
        excerpt: post.excerpt || '',
        date: post.date || todayString(),
        category: post.category || '',
        tags: Array.isArray(post.tags) ? post.tags.join(', ') : '',
        cover: post.cover || '',
        coverAlt: post.coverAlt || '',
        readingTime: post.readingTime || '',
        origin: ['original', 'repost', 'collected'].includes(post.origin)
            ? post.origin
            : 'original',
        source: post.source || '',
        sourceUrl: post.sourceUrl || '',
        enabled: post.enabled !== false,
        content: post.content || '',
    })
    editorOpen.value = true
}

function cancelEdit() {
    editorOpen.value = false
    editingId.value = ''
}

async function savePost() {
    if (!editingId.value && !postForm.id.trim()) {
        notify(t('dashboard.posts.msgIdRequired'), 'error')
        return
    }
    if (!postForm.title.trim()) {
        notify(t('dashboard.posts.msgTitleRequired'), 'error')
        return
    }
    const payload = {
        id: postForm.id.trim(),
        title: postForm.title.trim(),
        excerpt: postForm.excerpt.trim(),
        date: postForm.date,
        category: postForm.category.trim(),
        tags: postForm.tags
            .split(',')
            .map((tag) => tag.trim())
            .filter(Boolean),
        cover: postForm.cover.trim(),
        coverAlt: postForm.coverAlt.trim(),
        readingTime: postForm.readingTime ? Number(postForm.readingTime) : undefined,
        origin: postForm.origin,
        source: postForm.origin === 'original' ? '' : postForm.source.trim(),
        sourceUrl: postForm.origin === 'original' ? '' : postForm.sourceUrl.trim(),
        enabled: postForm.enabled,
        content: postForm.content,
    }
    postSaving.value = true
    try {
        if (editingId.value) {
            await fetchJson(`/api/dashboard/posts?id=${encodeURIComponent(editingId.value)}`, {
                method: 'PUT',
                body: payload,
            })
            notify(t('dashboard.posts.msgUpdated'))
        } else {
            await fetchJson('/api/dashboard/posts', { method: 'POST', body: payload })
            notify(t('dashboard.posts.msgCreated'))
        }
        editorOpen.value = false
        editingId.value = ''
        await loadPosts()
    } catch (error) {
        notify(error.message || t('dashboard.posts.msgSaveFailed'), 'error')
    } finally {
        postSaving.value = false
    }
}

async function deletePost(post) {
    if (!window.confirm(t('dashboard.posts.msgDeleteConfirm', { title: post.title }))) return
    try {
        await fetchJson(`/api/dashboard/posts?id=${encodeURIComponent(post.id)}`, { method: 'DELETE' })
        if (editingId.value === post.id) cancelEdit()
        await loadPosts()
        notify(t('dashboard.posts.msgDeleted'))
    } catch (error) {
        notify(error.message || t('dashboard.posts.msgDeleteFailed'), 'error')
    }
}

/* ===== 签名活动奖励管理 ===== */
const campaigns = ref([])
const campaignsLoading = ref(false)
const campaignSaving = ref(false)
const campaignEditorOpen = ref(false)
const campaignEditingId = ref('')
const campaignForm = reactive({
    name: '',
    rewardTitle: '',
    rewardLink: '',
    // 兑换码池：每行一个，发放给访客后自动移出可用池
    rewardCodesText: '',
    rewardNote: '',
    lotteryEnabled: false,
    // 抽奖限制：中奖人数上限与持续时间（小时），确保不会一直有人中奖、也不会永久抽奖
    lotteryWinnerLimit: '',
    lotteryDurationHours: '',
    // 开奖方式：instant 参与即开奖 / count 达到参与人数自动开奖 / time 到时间自动开奖
    lotteryDrawMode: 'instant',
    lotteryDrawCount: '',
    // 持续时间方式：hours 按小时数计算 / token 与绑定令牌的到期时间一致
    lotteryDurationMode: 'hours',
    // 奖品与概率（%）：概率之和不超过 100，剩余部分为未中奖
    prizes: [{ name: '', probability: '' }],
})

function resetCampaignForm() {
    Object.assign(campaignForm, {
        name: '',
        rewardTitle: '',
        rewardLink: '',
        rewardCodesText: '',
        rewardNote: '',
        lotteryEnabled: false,
        lotteryWinnerLimit: '',
        lotteryDurationHours: '',
        lotteryDrawMode: 'instant',
        lotteryDrawCount: '',
        lotteryDurationMode: 'hours',
        prizes: [{ name: '', probability: '' }],
    })
}

function addCampaignPrize() {
    if (campaignForm.prizes.length >= 10) return
    campaignForm.prizes.push({ name: '', probability: '' })
}

function removeCampaignPrize(index) {
    campaignForm.prizes.splice(index, 1)
    if (!campaignForm.prizes.length) campaignForm.prizes.push({ name: '', probability: '' })
}

// 单个奖品概率上限 100%，超出时直接钳制
function clampPrizeProbability(prize) {
    if (prize.probability === '' || prize.probability === null) return
    const value = Number(prize.probability)
    if (!Number.isFinite(value)) {
        prize.probability = ''
        return
    }
    if (value > 100) prize.probability = '100'
    else if (value < 0) prize.probability = ''
}

function campaignPrizeRemaining() {
    const total = campaignForm.prizes.reduce((sum, prize) => {
        const value = Number(prize.probability)
        return sum + (Number.isFinite(value) && value > 0 ? value : 0)
    }, 0)
    return Math.max(0, Math.round((100 - total) * 100) / 100)
}

// 活动列表里的抽奖摘要，例如「定制明信片 10% / 贴纸 5%」
function campaignLotteryText(campaign) {
    return (campaign.prizes || []).map((prize) => `${prize.name} ${prize.probability}%`).join(' / ')
}

// 抽奖参与记录（参与邮箱与中奖名单）折叠状态
const lotteryRecordsOpen = ref({})

function toggleLotteryRecords(id) {
    lotteryRecordsOpen.value = { ...lotteryRecordsOpen.value, [id]: !lotteryRecordsOpen.value[id] }
}

function campaignLotteryWinners(campaign) {
    return (campaign.lotteryList || []).filter((entry) => entry.won)
}

// 删除单个参与邮箱：删除后该签名 / 邮箱可重新参加，中奖名额同步释放
async function deleteLotteryEntryItem(entry) {
    if (!entry || !entry.id) return
    if (!window.confirm(t('dashboard.campaigns.msgLotteryEntryDeleteConfirm', { email: entry.email || '' }))) return
    try {
        await fetchJson(`/api/dashboard/lottery-entries?id=${encodeURIComponent(entry.id)}`, { method: 'DELETE' })
        await loadCampaigns()
        notify(t('dashboard.campaigns.msgLotteryEntryDeleted'))
    } catch (error) {
        notify(error.message || t('dashboard.campaigns.msgLotteryEntryDeleteFailed'), 'error')
    }
}

/* ===== 活动海报生成（一键导出 PNG，方便发布） ===== */
const posterOpen = ref(false)
const posterLoading = ref(false)
const posterUrl = ref('')
const posterFilename = ref('')
// 海报默认 Logo（站内 Logo，加载失败时退回本地 Logo）
const POSTER_DEFAULT_LOGO = '/img/logo/TDSLogo.png'

function posterSiteUrl() {
    if (typeof window === 'undefined') return '/signatures'
    return `${window.location.host}/signatures`
}

// 该活动可用的签名许可令牌（启用中，印在海报上方便访客直接输入）
function campaignPosterTokens(campaign) {
    return (tokens.value || [])
        .filter(
            (token) =>
                token &&
                token.campaignId === campaign.id &&
                (token.effectiveStatus || token.status) === 'active' &&
                token.token
        )
        .map((token) => ({ label: token.label || '', token: token.token }))
}

function posterTexts(campaign) {
    const localeTag = locale.value === 'tc' ? 'zh-TW' : locale.value === 'en' ? 'en-US' : 'zh-CN'
    let deadline = ''
    if (campaign.lotteryEnabled && campaign.lotteryEndsAt) {
        const date = new Date(campaign.lotteryEndsAt)
        if (!Number.isNaN(date.getTime())) {
            try {
                deadline = new Intl.DateTimeFormat(localeTag, {
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                }).format(date)
            } catch {
                deadline = date.toLocaleString()
            }
        }
    }
    const prizes = Array.isArray(campaign.prizes) ? campaign.prizes : []
    return {
        badge: campaign.lotteryEnabled
            ? t('dashboard.posters.badgeLottery')
            : t('dashboard.posters.badgeReward'),
        prizesLabel: t('dashboard.posters.prizesLabel'),
        prizeMore: prizes.length > 2 ? t('dashboard.posters.prizeMore', { count: prizes.length }) : '',
        winnersChip: campaign.lotteryWinnerLimit
            ? t('dashboard.posters.winnersChip', { count: campaign.lotteryWinnerLimit })
            : '',
        deadlineChip: deadline ? t('dashboard.posters.deadlineChip', { time: deadline }) : '',
        rewardLabel: t('dashboard.posters.rewardLabel'),
        rewardFallback: t('dashboard.posters.rewardFallback'),
        tokensLabel: t('dashboard.posters.tokensLabel'),
        tokenMore: '',
        howTo: t('dashboard.posters.howTo'),
        cta: t('dashboard.posters.cta'),
        url: posterSiteUrl(),
    }
}

async function generatePoster(campaign) {
    if (posterLoading.value) return
    posterLoading.value = true
    try {
        const posterTokens = campaignPosterTokens(campaign)
        const texts = posterTexts(campaign)
        if (posterTokens.length > 2) {
            texts.tokenMore = t('dashboard.posters.tokenMore', { count: posterTokens.length })
        }
        const blob = await generateCampaignPoster({
            campaign,
            texts,
            tokens: posterTokens,
            logoUrl: POSTER_DEFAULT_LOGO,
            fallbackLogoUrl: SITE_LOGO_PNG,
            siteName: t('website.name'),
        })
        closePoster()
        posterUrl.value = URL.createObjectURL(blob)
        posterFilename.value = `${campaign.name || 'campaign'}-poster.png`
        posterOpen.value = true
    } catch (error) {
        notify(error.message || t('dashboard.posters.msgFailed'), 'error')
    } finally {
        posterLoading.value = false
    }
}

function closePoster() {
    posterOpen.value = false
    if (posterUrl.value) {
        URL.revokeObjectURL(posterUrl.value)
        posterUrl.value = ''
    }
}

function downloadPoster() {
    if (!posterUrl.value) return
    const link = document.createElement('a')
    link.href = posterUrl.value
    link.download = posterFilename.value || 'poster.png'
    document.body.appendChild(link)
    link.click()
    link.remove()
}

async function loadCampaigns() {
    campaignsLoading.value = true
    try {
        const data = await fetchJson('/api/dashboard/signature-campaigns')
        campaigns.value = Array.isArray(data.campaigns) ? data.campaigns : []
    } catch (error) {
        notify(error.message || t('dashboard.campaigns.msgLoadFailed'), 'error')
    } finally {
        campaignsLoading.value = false
    }
}

function newCampaign() {
    campaignEditingId.value = ''
    resetCampaignForm()
    campaignEditorOpen.value = true
}

function editCampaign(campaign) {
    campaignEditingId.value = campaign.id
    Object.assign(campaignForm, {
        name: campaign.name || '',
        rewardTitle: campaign.rewardTitle || '',
        rewardLink: campaign.rewardLink || '',
        rewardCodesText: (campaign.rewardCodes || []).map((item) => item.code).join('\n'),
        rewardNote: campaign.rewardNote || '',
        lotteryEnabled: Boolean(campaign.lotteryEnabled),
        lotteryWinnerLimit: campaign.lotteryWinnerLimit ? String(campaign.lotteryWinnerLimit) : '',
        lotteryDurationHours: campaign.lotteryDurationHours ? String(campaign.lotteryDurationHours) : '',
        lotteryDrawMode: campaign.lotteryDrawMode || 'instant',
        lotteryDrawCount: campaign.lotteryDrawCount ? String(campaign.lotteryDrawCount) : '',
        lotteryDurationMode: campaign.lotteryDurationMode === 'token' ? 'token' : 'hours',
        prizes:
            Array.isArray(campaign.prizes) && campaign.prizes.length
                ? campaign.prizes.map((prize) => ({
                      name: prize.name || '',
                      probability: prize.probability != null ? String(prize.probability) : '',
                  }))
                : [{ name: '', probability: '' }],
    })
    campaignEditorOpen.value = true
}

function cancelCampaign() {
    campaignEditorOpen.value = false
    campaignEditingId.value = ''
}

async function saveCampaign() {
    if (campaignSaving.value) return
    if (!campaignForm.name.trim()) {
        notify(t('dashboard.campaigns.msgNameRequired'), 'error')
        return
    }
    const lotteryEnabled = Boolean(campaignForm.lotteryEnabled)
    const prizes = []
    let winnerLimit = 0
    let durationHours = 0
    const drawMode = campaignForm.lotteryDrawMode === 'count' || campaignForm.lotteryDrawMode === 'time'
        ? campaignForm.lotteryDrawMode
        : 'instant'
    const durationMode = campaignForm.lotteryDurationMode === 'token' ? 'token' : 'hours'
    let drawCount = 0
    if (lotteryEnabled) {
        if (!campaignForm.prizes.length) {
            notify(t('dashboard.campaigns.msgPrizesRequired'), 'error')
            return
        }
        winnerLimit = Number(campaignForm.lotteryWinnerLimit)
        if (!Number.isFinite(winnerLimit) || winnerLimit < 1 || !Number.isInteger(winnerLimit)) {
            notify(t('dashboard.campaigns.msgInvalidWinnerLimit'), 'error')
            return
        }
        if (drawMode === 'count') {
            drawCount = Number(campaignForm.lotteryDrawCount)
            if (!Number.isFinite(drawCount) || drawCount < 1 || !Number.isInteger(drawCount)) {
                notify(t('dashboard.campaigns.msgInvalidDrawCount'), 'error')
                return
            }
        }
        // 持续时间与令牌到期时间一致时不填写小时数
        if (durationMode === 'hours') {
            durationHours = Number(campaignForm.lotteryDurationHours)
            if (!Number.isFinite(durationHours) || durationHours < 1 || durationHours > 8760) {
                notify(t('dashboard.campaigns.msgInvalidDuration'), 'error')
                return
            }
        }
        let total = 0
        for (const item of campaignForm.prizes) {
            const name = String(item.name || '').trim()
            if (!name) {
                notify(t('dashboard.campaigns.msgPrizeNameRequired'), 'error')
                return
            }
            const probability = Number(item.probability)
            if (!Number.isFinite(probability) || probability <= 0 || probability > 100) {
                notify(t('dashboard.campaigns.msgInvalidProbability'), 'error')
                return
            }
            total = Math.round((total + probability) * 100) / 100
            if (total > 100) {
                notify(t('dashboard.campaigns.msgProbabilityExceeded'), 'error')
                return
            }
            prizes.push({ name, probability })
        }
    } else if (
        !campaignForm.rewardLink.trim() &&
        !campaignForm.rewardCodesText.trim() &&
        !campaignForm.rewardNote.trim()
    ) {
        notify(t('dashboard.campaigns.msgRewardRequired'), 'error')
        return
    }
    const rewardCodes = campaignForm.rewardCodesText
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter(Boolean)
    const payload = {
        name: campaignForm.name.trim(),
        // 开启抽奖时不再需要固定奖励（指向链接与兑换码）
        rewardTitle: lotteryEnabled ? '' : campaignForm.rewardTitle.trim(),
        rewardLink: lotteryEnabled ? '' : campaignForm.rewardLink.trim(),
        rewardCodes: lotteryEnabled ? [] : rewardCodes,
        rewardNote: campaignForm.rewardNote.trim(),
        lotteryEnabled,
        lotteryWinnerLimit: lotteryEnabled ? winnerLimit : 0,
        lotteryDurationHours: lotteryEnabled ? durationHours : 0,
        lotteryDrawMode: lotteryEnabled ? drawMode : 'instant',
        lotteryDrawCount: lotteryEnabled ? drawCount : 0,
        lotteryDurationMode: lotteryEnabled ? durationMode : 'hours',
        prizes,
    }
    campaignSaving.value = true
    try {
        if (campaignEditingId.value) {
            await fetchJson(
                `/api/dashboard/signature-campaigns?id=${encodeURIComponent(campaignEditingId.value)}`,
                { method: 'PUT', body: payload }
            )
        } else {
            await fetchJson('/api/dashboard/signature-campaigns', { method: 'POST', body: payload })
        }
        campaignEditorOpen.value = false
        campaignEditingId.value = ''
        // 令牌列表里的活动名称同步刷新
        await Promise.all([loadCampaigns(), loadTokens()])
        notify(t('dashboard.campaigns.msgSaved'))
    } catch (error) {
        notify(error.message || t('dashboard.campaigns.msgSaveFailed'), 'error')
    } finally {
        campaignSaving.value = false
    }
}

async function deleteCampaign(campaign) {
    if (!window.confirm(t('dashboard.campaigns.msgDeleteConfirm'))) return
    try {
        await fetchJson(`/api/dashboard/signature-campaigns?id=${encodeURIComponent(campaign.id)}`, {
            method: 'DELETE',
        })
        if (campaignEditingId.value === campaign.id) cancelCampaign()
        await Promise.all([loadCampaigns(), loadTokens()])
        notify(t('dashboard.campaigns.msgDeleted'))
    } catch (error) {
        notify(error.message || t('dashboard.campaigns.msgDeleteFailed'), 'error')
    }
}

/* ===== 邮件模板：按语言分组 + 统一版式 + 各邮件专属文案 ===== */
const emailLocales = [
    { key: 'zh', labelKey: 'dashboard.email.localeZh' },
    { key: 'tc', labelKey: 'dashboard.email.localeTc' },
    { key: 'en', labelKey: 'dashboard.email.localeEn' },
]
const emailTypes = [
    { key: 'lotteryWin', labelKey: 'dashboard.email.typeWin' },
    { key: 'lotteryLose', labelKey: 'dashboard.email.typeLose' },
    { key: 'friendApproved', labelKey: 'dashboard.email.typeFriendApproved' },
    { key: 'friendRejected', labelKey: 'dashboard.email.typeFriendRejected' },
]
function createEmailLocaleForm() {
    return {
        layoutHtml: '',
        emails: Object.fromEntries(
            emailTypes.map(({ key }) => [key, { subject: '', heading: '', body: '' }])
        ),
    }
}
const emailForm = reactive({
    locales: {
        zh: createEmailLocaleForm(),
        tc: createEmailLocaleForm(),
        en: createEmailLocaleForm(),
    },
})
const emailLocale = ref('zh')
const emailLoading = ref(false)
const emailSaving = ref(false)
const emailPreviewOpen = ref(true)
const emailPreviewKind = ref('lotteryWin')
const emailPreviewFrame = ref(null)
const currentEmailLocale = computed(
    () => emailLocales.find((item) => item.key === emailLocale.value) || emailLocales[0]
)
const currentEmailTemplate = computed(
    () => emailForm.locales[emailLocale.value] || emailForm.locales.zh
)
const currentEmailType = computed(
    () => emailTypes.find((item) => item.key === emailPreviewKind.value) || emailTypes[0]
)

function applyEmailTemplate(template) {
    const tpl = template && typeof template === 'object' ? template : {}
    const sourceLocales = tpl.locales && typeof tpl.locales === 'object' ? tpl.locales : null
    emailLocales.forEach(({ key }) => {
        // 兼容旧版单语言模板：仅简体中文使用旧结构，其余使用默认值
        const localeTpl = sourceLocales ? (sourceLocales[key] || {}) : (key === 'zh' ? tpl : {})
        const target = emailForm.locales[key]
        target.layoutHtml = localeTpl.layoutHtml || ''
        const emails = localeTpl.emails && typeof localeTpl.emails === 'object' ? localeTpl.emails : {}
        emailTypes.forEach(({ key: type }) => {
            const entry = emails[type] && typeof emails[type] === 'object' ? emails[type] : {}
            Object.assign(target.emails[type], {
                subject: entry.subject || '',
                heading: entry.heading || '',
                body: entry.body || '',
            })
        })
    })
}

async function loadEmailTemplate() {
    emailLoading.value = true
    try {
        const data = await fetchJson('/api/dashboard/email-template')
        applyEmailTemplate(data && data.template)
    } catch (error) {
        notify(error.message || t('dashboard.email.msgLoadFailed'), 'error')
    } finally {
        emailLoading.value = false
    }
}

async function saveEmailTemplate() {
    if (emailSaving.value) return
    emailSaving.value = true
    try {
        const data = await fetchJson('/api/dashboard/email-template', {
            method: 'PUT',
            body: {
                locales: Object.fromEntries(
                    emailLocales.map(({ key: locale }) => [
                        locale,
                        {
                            layoutHtml: emailForm.locales[locale].layoutHtml,
                            emails: Object.fromEntries(
                                emailTypes.map(({ key }) => [
                                    key,
                                    {
                                        subject: emailForm.locales[locale].emails[key].subject,
                                        heading: emailForm.locales[locale].emails[key].heading,
                                        body: emailForm.locales[locale].emails[key].body,
                                    },
                                ])
                            ),
                        },
                    ])
                ),
            },
        })
        applyEmailTemplate(data && data.template)
        notify(t('dashboard.email.msgSaved'))
    } catch (error) {
        notify(error.message || t('dashboard.email.msgSaveFailed'), 'error')
    } finally {
        emailSaving.value = false
    }
}

async function resetEmailTemplate() {
    if (emailSaving.value) return
    if (!window.confirm(t('dashboard.email.msgResetConfirm'))) return
    emailSaving.value = true
    try {
        const data = await fetchJson('/api/dashboard/email-template', {
            method: 'PUT',
            body: { reset: true },
        })
        applyEmailTemplate(data && data.template)
        notify(t('dashboard.email.msgReset'))
    } catch (error) {
        notify(error.message || t('dashboard.email.msgResetFailed'), 'error')
    } finally {
        emailSaving.value = false
    }
}

function escapePreviewHtml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;')
}

// 效果预览：当前语言版式 + 当前选中邮件的专属文案，把占位符替换为示例值
function emailPreviewHtml() {
    const template = currentEmailTemplate.value || createEmailLocaleForm()
    const entry = template.emails[emailPreviewKind.value] || { heading: '', body: '' }
    const vars = {
        siteName: t('website.name'),
        campaign: t('dashboard.email.previewCampaign'),
        prize: t('dashboard.email.previewPrize'),
        friendName: t('dashboard.email.previewFriendName'),
        friendUrl: 'https://example.com/',
        reason: t('dashboard.email.previewReason'),
        email: 'visitor@example.com',
        logo: SITE_LOGO_PNG,
    }
    const fillVars = (source, escape = false) =>
        String(source || '').replace(
            /\{(siteName|campaign|prize|email|logo|friendName|friendUrl|reason)\}/g,
            (_, key) => (escape ? escapePreviewHtml(vars[key] || '') : (vars[key] || ''))
        )
    const heading = fillVars(entry.heading)
    const content = fillVars(entry.body, true)
    return String(template.layoutHtml || '').replace(
        /\{(heading|content|logo|siteName|campaign|prize|email|friendName|friendUrl|reason)\}/g,
        (match, key) => {
            if (key === 'heading') return escapePreviewHtml(heading)
            if (key === 'content') return content
            return vars[key] !== undefined ? vars[key] : match
        }
    )
}

// 切换邮件类型时自动展开预览
function setEmailPreviewKind(kind) {
    emailPreviewKind.value = kind
    emailPreviewOpen.value = true
}

// 让预览 iframe 高度跟随邮件内容，避免底部被裁切
function resizeEmailPreview() {
    const frame = emailPreviewFrame.value
    if (!frame) return
    try {
        const doc = frame.contentDocument
        if (!doc || !doc.documentElement) return
        frame.style.height = '0px'
        // 加上 4px 边框高度，避免 border-box 下出现内部滚动
        const height = doc.documentElement.scrollHeight + 4
        frame.style.height = `${Math.max(320, Math.min(1600, height))}px`
    } catch {
        frame.style.height = ''
    }
}

/* ===== 朋友圈 RSS 订阅管理 ===== */
const rssSources = ref([])
const rssLoading = ref(false)
const rssSaving = ref(false)
const rssRefreshing = ref(false)
const rssLoaded = ref(false)
const rssForm = reactive({ name: '', url: '', siteUrl: '', avatar: '' })

function resetRssForm() {
    Object.assign(rssForm, { name: '', url: '', siteUrl: '', avatar: '' })
}

async function loadRss() {
    rssLoading.value = true
    try {
        const data = await fetchJson('/api/dashboard/rss', {}, 15000)
        rssSources.value = Array.isArray(data && data.sources) ? data.sources : []
        rssLoaded.value = true
    } catch (error) {
        notify(error.message || t('dashboard.rss.msgLoadFailed'), 'error')
    } finally {
        rssLoading.value = false
    }
}

async function createRssSource() {
    if (rssSaving.value) return
    const url = rssForm.url.trim()
    if (!url) {
        notify(t('dashboard.rss.msgUrlRequired'), 'error')
        return
    }
    rssSaving.value = true
    try {
        const data = await fetchJson(
            '/api/dashboard/rss',
            {
                method: 'POST',
                body: {
                    name: rssForm.name.trim(),
                    url,
                    siteUrl: rssForm.siteUrl.trim(),
                    avatar: rssForm.avatar.trim(),
                },
            },
            20000
        )
        const source = data && data.source
        if (source) {
            rssSources.value = [...rssSources.value.filter((item) => item.id !== source.id), source]
            if (source.lastError) {
                notify(t('dashboard.rss.msgCreatedWithError', { error: source.lastError }), 'error')
            } else {
                notify(t('dashboard.rss.msgCreated', { count: source.itemCount || 0 }))
            }
        }
        resetRssForm()
    } catch (error) {
        notify(error.message || t('dashboard.rss.msgCreateFailed'), 'error')
    } finally {
        rssSaving.value = false
    }
}

async function refreshRss(id = '') {
    if (rssRefreshing.value) return
    rssRefreshing.value = true
    try {
        const data = await fetchJson(
            '/api/dashboard/rss?action=refresh',
            { method: 'POST', body: id ? { action: 'refresh', id } : { action: 'refresh' } },
            30000
        )
        if (data && Array.isArray(data.sources)) rssSources.value = data.sources
        notify(
            t('dashboard.rss.msgRefreshed', {
                refreshed: (data && data.refreshed) || 0,
                failed: (data && data.failed) || 0,
            })
        )
    } catch (error) {
        notify(error.message || t('dashboard.rss.msgRefreshFailed'), 'error')
    } finally {
        rssRefreshing.value = false
    }
}

async function toggleRssSource(source) {
    try {
        const data = await fetchJson(
            `/api/dashboard/rss?id=${encodeURIComponent(source.id)}`,
            { method: 'PUT', body: { enabled: !source.enabled } },
            20000
        )
        if (data && data.source) {
            rssSources.value = rssSources.value.map((item) =>
                item.id === data.source.id ? data.source : item
            )
        }
        notify(t('dashboard.rss.msgUpdated'))
    } catch (error) {
        notify(error.message || t('dashboard.rss.msgUpdateFailed'), 'error')
    }
}

async function deleteRssSource(source) {
    if (!window.confirm(t('dashboard.rss.msgDeleteConfirm', { name: source.name || source.url }))) return
    try {
        await fetchJson(`/api/dashboard/rss?id=${encodeURIComponent(source.id)}`, { method: 'DELETE' })
        rssSources.value = rssSources.value.filter((item) => item.id !== source.id)
        notify(t('dashboard.rss.msgDeleted'))
    } catch (error) {
        notify(error.message || t('dashboard.rss.msgDeleteFailed'), 'error')
    }
}

/* ===== 友链云配置与申请审核 ===== */
const friendLinksData = ref([])
const friendApplications = ref([])
const friendLinksLoading = ref(false)
const friendLinksLoaded = ref(false)
const friendLinksSaving = ref(false)
const friendLinksMailConfigured = ref(false)
const friendLinkEditingId = ref('')
const friendLinkForm = reactive({ title: '', desc: '', url: '', avatar: '' })
const friendLinkEditorEl = ref(null)
const friendRejectId = ref('')
const friendRejectReason = ref('')
const friendReviewingId = ref('')

// 本地配置文件（src/config/website.jsonc → friend.links）里的友链：只读展示，方便在后台统一查看
const localFriendLinks = computed(() =>
    (((config.friend && config.friend.links) || []))
        .filter((item) => item && item.enabled !== false && item.link)
        .map((item, index) => ({
            id: `local_${index}`,
            title: item.title || '',
            desc: item.content || '',
            url: item.link || '',
            avatar: item.logo || '',
        }))
)

function resetFriendLinkForm() {
    friendLinkEditingId.value = ''
    Object.assign(friendLinkForm, { title: '', desc: '', url: '', avatar: '' })
}

async function loadFriendLinks() {
    friendLinksLoading.value = true
    try {
        const data = await fetchJson('/api/dashboard/friend-links', {}, 15000)
        friendLinksData.value = Array.isArray(data && data.links) ? data.links : []
        friendApplications.value = Array.isArray(data && data.applications) ? data.applications : []
        friendLinksMailConfigured.value = Boolean(data && data.mailConfigured)
        friendLinksLoaded.value = true
    } catch (error) {
        notify(error.message || t('dashboard.friendLinks.msgLoadFailed'), 'error')
    } finally {
        friendLinksLoading.value = false
    }
}

function editFriendLink(link) {
    friendLinkEditingId.value = link.id
    Object.assign(friendLinkForm, {
        title: link.title || '',
        desc: link.desc || '',
        url: link.url || '',
        avatar: link.avatar || '',
    })
    // 编辑表单位于页面上方：点击编辑后滚动到表单并聚焦第一个输入框，避免看不到编辑状态
    nextTick(() => {
        const el = friendLinkEditorEl.value
        if (el && typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
        const input = el && typeof el.querySelector === 'function' ? el.querySelector('input') : null
        if (input && typeof input.focus === 'function') input.focus({ preventScroll: true })
    })
}

async function saveFriendLink() {
    if (friendLinksSaving.value) return
    if (!friendLinkForm.title.trim() || !friendLinkForm.url.trim() || !friendLinkForm.desc.trim()) {
        notify(t('dashboard.friendLinks.msgRequired'), 'error')
        return
    }
    friendLinksSaving.value = true
    try {
        const payload = {
            title: friendLinkForm.title.trim(),
            desc: friendLinkForm.desc.trim(),
            url: friendLinkForm.url.trim(),
            avatar: friendLinkForm.avatar.trim(),
        }
        const editing = friendLinkEditingId.value
        const data = await fetchJson(
            editing
                ? `/api/dashboard/friend-links?id=${encodeURIComponent(editing)}`
                : '/api/dashboard/friend-links',
            { method: editing ? 'PUT' : 'POST', body: payload }
        )
        const link = data && data.link
        if (link) {
            friendLinksData.value = editing
                ? friendLinksData.value.map((item) => (item.id === link.id ? link : item))
                : [link, ...friendLinksData.value]
        }
        notify(t(editing ? 'dashboard.friendLinks.msgSaved' : 'dashboard.friendLinks.msgCreated'))
        resetFriendLinkForm()
    } catch (error) {
        notify(error.message || t('dashboard.friendLinks.msgSaveFailed'), 'error')
    } finally {
        friendLinksSaving.value = false
    }
}

async function deleteFriendLinkItem(link) {
    if (!window.confirm(t('dashboard.friendLinks.msgDeleteConfirm', { title: link.title || link.url }))) return
    try {
        await fetchJson(`/api/dashboard/friend-links?id=${encodeURIComponent(link.id)}`, { method: 'DELETE' })
        friendLinksData.value = friendLinksData.value.filter((item) => item.id !== link.id)
        if (friendLinkEditingId.value === link.id) resetFriendLinkForm()
        notify(t('dashboard.friendLinks.msgDeleted'))
    } catch (error) {
        notify(error.message || t('dashboard.friendLinks.msgDeleteFailed'), 'error')
    }
}

function reviewResultNotice(result, application, decision) {
    const prefix = decision === 'approve' ? 'msgApproved' : 'msgRejected'
    if (result.mailSkipped) {
        return { message: t(`dashboard.friendLinks.${prefix}NoEmail`), tone: 'success' }
    }
    if (result.mailSent) {
        return {
            message: t(`dashboard.friendLinks.${prefix}Mail`, { email: application.email }),
            tone: 'success',
        }
    }
    return {
        message: t(`dashboard.friendLinks.${prefix}MailFailed`, { error: result.mailError || '' }),
        tone: 'error',
    }
}

async function submitFriendReview(application, decision, reason = '') {
    if (friendReviewingId.value) return
    friendReviewingId.value = application.id
    try {
        const data = await fetchJson('/api/dashboard/friend-links/review', {
            method: 'POST',
            body: { id: application.id, decision, reason },
        })
        if (data && data.application) {
            friendApplications.value = friendApplications.value.map((item) =>
                item.id === data.application.id ? data.application : item
            )
        }
        if (data && data.link) {
            friendLinksData.value = [
                data.link,
                ...friendLinksData.value.filter((item) => item.id !== data.link.id),
            ]
        }
        friendRejectId.value = ''
        friendRejectReason.value = ''
        const notice = reviewResultNotice(data || {}, application, decision)
        notify(notice.message, notice.tone)
    } catch (error) {
        notify(error.message || t('dashboard.friendLinks.msgReviewFailed'), 'error')
    } finally {
        friendReviewingId.value = ''
    }
}

function approveFriendApplication(application) {
    submitFriendReview(application, 'approve')
}

function startRejectFriendApplication(application) {
    friendRejectId.value = application.id
    friendRejectReason.value = ''
}

function cancelRejectFriendApplication() {
    friendRejectId.value = ''
    friendRejectReason.value = ''
}

function confirmRejectFriendApplication(application) {
    submitFriendReview(application, 'reject', friendRejectReason.value.trim())
}

async function deleteFriendApplication(application) {
    if (!window.confirm(t('dashboard.friendLinks.msgDeleteApplicationConfirm', { title: application.title || application.url }))) return
    try {
        await fetchJson(`/api/dashboard/friend-links/applications?id=${encodeURIComponent(application.id)}`, {
            method: 'DELETE',
        })
        friendApplications.value = friendApplications.value.filter((item) => item.id !== application.id)
        notify(t('dashboard.friendLinks.msgDeletedApplication'))
    } catch (error) {
        notify(error.message || t('dashboard.friendLinks.msgDeleteFailed'), 'error')
    }
}

function applicationStatusLabel(status) {
    if (status === 'approved') return t('dashboard.friendLinks.statusApproved')
    if (status === 'rejected') return t('dashboard.friendLinks.statusRejected')
    return t('dashboard.friendLinks.statusPending')
}

/* ===== 签名许可令牌管理 ===== */
const tokens = ref([])
const tokensLoading = ref(false)
const tokenSaving = ref(false)
const copiedTokenId = ref('')
let copiedTokenTimer = null
const tokenForm = reactive({
    label: '',
    expiresInDays: '',
    maxUses: '',
    campaignId: '',
})

function formatTokenDate(value) {
    if (!value) return ''
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return String(value)
    const tag = locale.value === 'tc' ? 'zh-TW' : locale.value === 'en' ? 'en-US' : 'zh-CN'
    try {
        return new Intl.DateTimeFormat(tag, {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        }).format(date)
    } catch {
        return date.toLocaleString()
    }
}

function tokenStatusLabel(token) {
    const status = token.effectiveStatus || token.status || 'active'
    const key = `dashboard.tokens.status.${status}`
    return te(key) ? t(key) : status
}

async function loadTokens() {
    tokensLoading.value = true
    try {
        const data = await fetchJson('/api/dashboard/signature-tokens')
        tokens.value = Array.isArray(data.tokens) ? data.tokens : []
    } catch (error) {
        notify(error.message || t('dashboard.tokens.msgLoadFailed'), 'error')
    } finally {
        tokensLoading.value = false
    }
}

async function createToken() {
    if (tokenSaving.value) return
    let expiresInDays = null
    if (String(tokenForm.expiresInDays).trim() !== '') {
        const days = Number(tokenForm.expiresInDays)
        if (!Number.isInteger(days) || days < 1 || days > 3650) {
            notify(t('dashboard.tokens.msgInvalidExpires'), 'error')
            return
        }
        expiresInDays = days
    }
    let maxUses = 0
    if (String(tokenForm.maxUses).trim() !== '') {
        const uses = Number(tokenForm.maxUses)
        if (!Number.isInteger(uses) || uses < 0 || uses > 1000000) {
            notify(t('dashboard.tokens.msgInvalidMaxUses'), 'error')
            return
        }
        maxUses = uses
    }
    tokenSaving.value = true
    try {
        const data = await fetchJson('/api/dashboard/signature-tokens', {
            method: 'POST',
            body: {
                label: tokenForm.label.trim(),
                expiresInDays,
                maxUses,
                campaignId: tokenForm.campaignId || '',
            },
        })
        if (data && data.token) {
            tokens.value = [data.token, ...tokens.value.filter((item) => item.id !== data.token.id)]
            notify(t('dashboard.tokens.msgCreated', { token: data.token.token }))
        }
        tokenForm.label = ''
        tokenForm.expiresInDays = ''
        tokenForm.maxUses = ''
        tokenForm.campaignId = ''
    } catch (error) {
        notify(error.message || t('dashboard.tokens.msgCreateFailed'), 'error')
    } finally {
        tokenSaving.value = false
    }
}

async function toggleTokenStatus(token) {
    const nextStatus = token.status === 'revoked' ? 'active' : 'revoked'
    try {
        const data = await fetchJson(`/api/dashboard/signature-tokens?id=${encodeURIComponent(token.id)}`, {
            method: 'PUT',
            body: { status: nextStatus },
        })
        if (data && data.token) {
            tokens.value = tokens.value.map((item) => (item.id === data.token.id ? data.token : item))
        }
        notify(t('dashboard.tokens.msgUpdated'))
    } catch (error) {
        notify(error.message || t('dashboard.tokens.msgUpdateFailed'), 'error')
    }
}

async function updateTokenCampaign(token, campaignId) {
    try {
        const data = await fetchJson(`/api/dashboard/signature-tokens?id=${encodeURIComponent(token.id)}`, {
            method: 'PUT',
            body: { campaignId },
        })
        if (data && data.token) {
            tokens.value = tokens.value.map((item) => (item.id === data.token.id ? data.token : item))
        }
        notify(t('dashboard.tokens.msgUpdated'))
    } catch (error) {
        notify(error.message || t('dashboard.tokens.msgUpdateFailed'), 'error')
        loadTokens()
    }
}

async function deleteToken(token) {
    if (!window.confirm(t('dashboard.tokens.msgDeleteConfirm'))) return
    try {
        await fetchJson(`/api/dashboard/signature-tokens?id=${encodeURIComponent(token.id)}`, {
            method: 'DELETE',
        })
        tokens.value = tokens.value.filter((item) => item.id !== token.id)
        notify(t('dashboard.tokens.msgDeleted'))
    } catch (error) {
        notify(error.message || t('dashboard.tokens.msgDeleteFailed'), 'error')
    }
}

async function copyToken(token) {
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(token.token)
        } else {
            const input = document.createElement('textarea')
            input.value = token.token
            input.setAttribute('readonly', '')
            input.style.position = 'fixed'
            input.style.opacity = '0'
            document.body.appendChild(input)
            input.select()
            document.execCommand('copy')
            document.body.removeChild(input)
        }
        copiedTokenId.value = token.id
        clearTimeout(copiedTokenTimer)
        copiedTokenTimer = setTimeout(() => {
            copiedTokenId.value = ''
        }, 1600)
        notify(t('dashboard.tokens.msgCopied'), 'info')
    } catch {
        copiedTokenId.value = ''
    }
}

// 通用复制文本到剪贴板（双因素密钥等）
async function copyText(text) {
    const value = String(text || '')
    if (!value) return
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(value)
        } else {
            const input = document.createElement('textarea')
            input.value = value
            input.setAttribute('readonly', '')
            input.style.position = 'fixed'
            input.style.opacity = '0'
            document.body.appendChild(input)
            input.select()
            document.execCommand('copy')
            document.body.removeChild(input)
        }
        notify(t('dashboard.security.copied'), 'info')
    } catch {
        // 复制失败时忽略
    }
}

/* ===== 访客签名管理（仅后台可删除） ===== */
const signatures = ref([])
const signaturesLoading = ref(false)

async function loadSignatures() {
    signaturesLoading.value = true
    try {
        const data = await fetchJson('/api/dashboard/signatures')
        signatures.value = Array.isArray(data.items) ? data.items : []
    } catch (error) {
        notify(error.message || t('dashboard.signatures.msgLoadFailed'), 'error')
    } finally {
        signaturesLoading.value = false
    }
}

async function deleteSignature(item) {
    if (!window.confirm(t('dashboard.signatures.msgDeleteConfirm'))) return
    try {
        await fetchJson(`/api/dashboard/signatures?id=${encodeURIComponent(item.id)}`, { method: 'DELETE' })
        signatures.value = signatures.value.filter((sig) => sig.id !== item.id)
        notify(t('dashboard.signatures.msgDeleted'))
    } catch (error) {
        notify(error.message || t('dashboard.signatures.msgDeleteFailed'), 'error')
    }
}

/* ===== 账号安全 ===== */
const passwordForm = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' })
const passwordBusy = ref(false)

async function changePassword() {
    if (!passwordForm.currentPassword || !passwordForm.newPassword) {
        notify(t('dashboard.account.msgRequired'), 'error')
        return
    }
    if (passwordForm.newPassword.length < 6) {
        notify(t('dashboard.account.msgTooShort'), 'error')
        return
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
        notify(t('dashboard.account.msgMismatch'), 'error')
        return
    }
    passwordBusy.value = true
    try {
        // 当前密码与新密码同样只传输哈希值
        const [currentPasswordHash, newPasswordHash] = await Promise.all([
            hashPasswordForTransport(passwordForm.currentPassword),
            hashPasswordForTransport(passwordForm.newPassword),
        ])
        await fetchJson('/api/auth/change-password', {
            method: 'POST',
            body: { currentPasswordHash, newPasswordHash },
        })
        passwordForm.currentPassword = ''
        passwordForm.newPassword = ''
        passwordForm.confirmPassword = ''
        notify(t('dashboard.account.msgUpdated'))
    } catch (error) {
        notify(error.message || t('dashboard.account.msgFailed'), 'error')
    } finally {
        passwordBusy.value = false
    }
}

/* ===== 总览：站点内容与运营数据 ===== */
const overview = ref(null)
const overviewLoading = ref(false)

function formatBytes(bytes) {
    const value = Number(bytes) || 0
    if (value < 1024) return `${value} B`
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
    return `${(value / 1024 / 1024).toFixed(2)} MB`
}

async function loadOverview() {
    overviewLoading.value = true
    try {
        overview.value = await fetchJson('/api/dashboard/overview', {}, 15000)
    } catch (error) {
        notify(error.message || t('dashboard.overview.msgLoadFailed'), 'error')
    } finally {
        overviewLoading.value = false
    }
}

const overviewCards = computed(() => {
    const data = overview.value
    if (!data) return []
    const stats = data.stats || {}
    const posts = stats.posts || {}
    const signatures = stats.signatures || {}
    const tokens = stats.tokens || {}
    const campaigns = stats.campaigns || {}
    const lottery = stats.lottery || {}
    return [
        {
            id: 'posts',
            label: t('dashboard.overview.cards.posts'),
            value: posts.total ?? 0,
            sub: t('dashboard.overview.postsSub', { enabled: posts.enabled ?? 0, total: posts.total ?? 0 }),
            target: 'posts',
        },
        {
            id: 'signatures',
            label: t('dashboard.overview.cards.signatures'),
            value: signatures.total ?? 0,
            sub: t('dashboard.overview.signaturesSub'),
            target: 'signatures',
        },
        {
            id: 'tokens',
            label: t('dashboard.overview.cards.tokens'),
            value: tokens.total ?? 0,
            sub: t('dashboard.overview.tokensSub', { active: tokens.active ?? 0, revoked: tokens.revoked ?? 0 }),
            target: 'tokens',
        },
        {
            id: 'campaigns',
            label: t('dashboard.overview.cards.campaigns'),
            value: campaigns.total ?? 0,
            sub: t('dashboard.overview.campaignsSub', { count: campaigns.lottery ?? 0 }),
            target: 'campaigns',
        },
        {
            id: 'lottery',
            label: t('dashboard.overview.cards.lottery'),
            value: lottery.total ?? 0,
            sub: t('dashboard.overview.lotterySub', { total: lottery.total ?? 0 }),
            target: 'campaigns',
        },
        {
            id: 'winners',
            label: t('dashboard.overview.cards.winners'),
            value: lottery.winners ?? 0,
            sub: t('dashboard.overview.winnersSub', { total: lottery.total ?? 0 }),
            target: 'campaigns',
        },
    ]
})

const overviewSystem = computed(() => {
    const data = overview.value
    if (!data) return []
    return [
        {
            id: 'storage',
            label: t('dashboard.overview.storage'),
            value: data.driver === 'upstash' ? t('dashboard.overview.storageUpstash') : t('dashboard.overview.storageFile'),
        },
        {
            id: 'mail',
            label: t('dashboard.overview.mail'),
            value: data.mailConfigured ? t('dashboard.overview.mailOn') : t('dashboard.overview.mailOff'),
            tone: data.mailConfigured ? 'on' : 'off',
        },
        {
            id: 'twoFactor',
            label: t('dashboard.overview.twoFactor'),
            value: user.value && user.value.twoFactorEnabled ? t('dashboard.overview.twoFactorOn') : t('dashboard.overview.twoFactorOff'),
            tone: user.value && user.value.twoFactorEnabled ? 'on' : 'off',
        },
        {
            id: 'size',
            label: t('dashboard.overview.totalSize'),
            value: formatBytes(data.totalBytes),
        },
    ]
})

function gotoOverviewTarget(target) {
    if (!target) return
    tab.value = target
}

/* ===== 数据库管理（读取与清理都需要通过双因素验证） ===== */
const dbOverview = ref(null)
const dbLoading = ref(false)
const dbLocked = ref(false)
// 未绑定双因素验证器：数据库管理不可用，需先到「账号安全」绑定
const dbSetupRequired = ref(false)
const dbCode = ref('')
const dbVerifying = ref(false)
const dbCollection = ref(null)
const dbCollectionName = ref('')
const dbCollectionLoading = ref(false)
const dbSearch = ref('')
const dbClearing = ref('')

function dbHeaders() {
    const code = String(dbCode.value || '').trim()
    return code ? { 'X-2FA-Code': code } : {}
}

function lockDatabase() {
    dbLocked.value = false
    dbSetupRequired.value = false
    dbOverview.value = null
    dbCollection.value = null
    dbCollectionName.value = ''
    dbCode.value = ''
    dbSearch.value = ''
}

function handleDatabaseAuthError(error) {
    if (error && error.status === 403) {
        if (error.reason === 'totp_not_enabled') {
            // 未绑定双因素验证器：整个数据库管理不可用
            dbSetupRequired.value = true
            dbLocked.value = false
            dbOverview.value = null
            dbCollection.value = null
            return true
        }
        dbSetupRequired.value = false
        dbLocked.value = true
        dbCollection.value = null
        if (error.reason === 'totp_invalid') {
            notify(t('dashboard.database.msgCodeInvalid'), 'error')
        }
        return true
    }
    return false
}

async function loadDatabaseOverview() {
    dbLoading.value = true
    try {
        const data = await fetchJson('/api/dashboard/database?action=overview', { headers: dbHeaders() }, 15000)
        dbOverview.value = data
        dbLocked.value = false
        dbSetupRequired.value = false
    } catch (error) {
        if (!handleDatabaseAuthError(error)) {
            notify(error.message || t('dashboard.database.loadFailed'), 'error')
        }
    } finally {
        dbLoading.value = false
    }
}

async function unlockDatabase() {
    const code = String(dbCode.value || '').trim()
    if (!/^\d{6}$/.test(code)) {
        notify(t('dashboard.database.msgCodeRequired'), 'error')
        return
    }
    dbVerifying.value = true
    try {
        const data = await fetchJson(
            '/api/dashboard/database?action=overview',
            { headers: { 'X-2FA-Code': code } },
            15000
        )
        dbOverview.value = data
        dbLocked.value = false
        dbSetupRequired.value = false
        notify(t('dashboard.database.verified'))
    } catch (error) {
        if (error.reason === 'totp_not_enabled') {
            dbSetupRequired.value = true
            dbLocked.value = false
        } else if (error.reason === 'totp_invalid') {
            notify(t('dashboard.database.msgCodeInvalid'), 'error')
        } else {
            notify(error.message || t('dashboard.database.loadFailed'), 'error')
        }
    } finally {
        dbVerifying.value = false
    }
}

function collectionLabel(name) {
    const key = `dashboard.database.collectionNames.${name}`
    return te(key) ? t(key) : name
}

async function viewCollection(name) {
    dbCollectionName.value = name
    dbCollectionLoading.value = true
    dbSearch.value = ''
    try {
        const data = await fetchJson(
            `/api/dashboard/database?action=collection&name=${encodeURIComponent(name)}`,
            { headers: dbHeaders() },
            20000
        )
        dbCollection.value = data
    } catch (error) {
        if (!handleDatabaseAuthError(error)) {
            dbCollection.value = null
            notify(error.message || t('dashboard.database.collectionLoadFailed'), 'error')
        }
    } finally {
        dbCollectionLoading.value = false
    }
}

function closeCollection() {
    dbCollection.value = null
    dbCollectionName.value = ''
    dbSearch.value = ''
}

const dbFilteredItems = computed(() => {
    const items = (dbCollection.value && dbCollection.value.items) || []
    const keyword = dbSearch.value.trim().toLowerCase()
    if (!keyword) return items
    return items.filter((item) => JSON.stringify(item).toLowerCase().includes(keyword))
})

const dbJsonText = computed(() => JSON.stringify(dbFilteredItems.value, null, 2))

function downloadCollection() {
    const name = dbCollectionName.value || dbCollection.value?.name || 'collection'
    const blob = new Blob([JSON.stringify(dbCollection.value?.items || [], null, 2)], {
        type: 'application/json;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${name}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
}

async function clearCollection(name) {
    if (dbClearing.value) return
    const label = collectionLabel(name)
    if (!window.confirm(t('dashboard.database.clearConfirm', { name: label }))) return
    dbClearing.value = name
    try {
        const data = await fetchJson(
            '/api/dashboard/database',
            { method: 'POST', headers: dbHeaders(), body: { action: 'clear', name } },
            15000
        )
        notify(t('dashboard.database.clearDone', { name: label, removed: (data && data.removed) || 0 }))
        if (dbCollection.value && dbCollection.value.name === name) closeCollection()
        await Promise.all([
            loadDatabaseOverview(),
            loadOverview(),
            loadPosts(),
            loadCampaigns(),
            loadTokens(),
            loadSignatures(),
            loadEmailTemplate(),
        ])
    } catch (error) {
        if (!handleDatabaseAuthError(error)) {
            notify(error.message || t('dashboard.database.clearFailed'), 'error')
        }
    } finally {
        dbClearing.value = ''
    }
}

/* ===== 账号安全：Google Authenticator 双因素验证 ===== */
const twoFactor = reactive({
    enabled: false,
    pending: false,
    secret: '',
    otpauthUrl: '',
    qr: '',
    code: '',
    disableCode: '',
    busy: false,
})

function resetTwoFactorState() {
    twoFactor.enabled = false
    twoFactor.pending = false
    twoFactor.secret = ''
    twoFactor.otpauthUrl = ''
    twoFactor.qr = ''
    twoFactor.code = ''
    twoFactor.disableCode = ''
    twoFactor.busy = false
}

async function loadTwoFactor() {
    if (!user.value) return
    try {
        const data = await fetchJson('/api/auth/2fa', {}, 10000)
        twoFactor.enabled = Boolean(data.enabled)
        twoFactor.pending = Boolean(data.pending)
        if (data.user) user.value = data.user
    } catch {
        // 读取双因素状态失败不影响其他功能
    }
}

async function setupTwoFactor() {
    if (twoFactor.busy) return
    twoFactor.busy = true
    try {
        const data = await fetchJson('/api/auth/2fa-setup', { method: 'POST' }, 10000)
        twoFactor.secret = data.secret || ''
        twoFactor.otpauthUrl = data.otpauthUrl || ''
        twoFactor.pending = Boolean(data.secret)
        twoFactor.code = ''
        twoFactor.qr = data.otpauthUrl
            ? await QRCode.toDataURL(data.otpauthUrl, {
                  width: 220,
                  margin: 1,
                  color: { dark: '#333333', light: '#ffffff' },
              })
            : ''
    } catch (error) {
        notify(error.message || t('dashboard.security.msgSetupFailed'), 'error')
    } finally {
        twoFactor.busy = false
    }
}

async function enableTwoFactor() {
    if (twoFactor.busy) return
    const code = String(twoFactor.code || '').trim()
    if (!/^\d{6}$/.test(code)) {
        notify(t('dashboard.security.msgCodeRequired'), 'error')
        return
    }
    twoFactor.busy = true
    try {
        const data = await fetchJson('/api/auth/2fa-enable', { method: 'POST', body: { code } }, 10000)
        if (data.user) user.value = data.user
        resetTwoFactorState()
        twoFactor.enabled = true
        dbCode.value = ''
        dbLocked.value = false
        dbSetupRequired.value = false
        dbOverview.value = null
        notify(t('dashboard.security.enabledMsg'))
    } catch (error) {
        notify(error.message || t('dashboard.security.msgCodeInvalid'), 'error')
    } finally {
        twoFactor.busy = false
    }
}

async function disableTwoFactor() {
    if (twoFactor.busy) return
    const code = String(twoFactor.disableCode || '').trim()
    if (!/^\d{6}$/.test(code)) {
        notify(t('dashboard.security.msgCodeRequired'), 'error')
        return
    }
    twoFactor.busy = true
    try {
        const data = await fetchJson('/api/auth/2fa-disable', { method: 'POST', body: { code } }, 10000)
        if (data.user) user.value = data.user
        resetTwoFactorState()
        dbCode.value = ''
        dbLocked.value = false
        dbOverview.value = null
        dbCollection.value = null
        dbCollectionName.value = ''
        notify(t('dashboard.security.disabledMsg'))
    } catch (error) {
        notify(error.message || t('dashboard.security.msgCodeInvalid'), 'error')
    } finally {
        twoFactor.busy = false
    }
}

// 切换到数据库管理页时按需加载概览
watch(tab, (value) => {
    if (value === 'database' && !dbOverview.value && !dbLoading.value) {
        loadDatabaseOverview()
    }
    if (value === 'overview' && !overview.value && !overviewLoading.value) {
        loadOverview()
    }
    if (value === 'rss' && !rssLoaded.value && !rssLoading.value) {
        loadRss()
    }
    if (value === 'friendlinks' && !friendLinksLoaded.value && !friendLinksLoading.value) {
        loadFriendLinks()
    }
})

onMounted(async () => {
    if (typeof document !== 'undefined') {
        document.title = `${t('dashboard.title')} · ${t('website.name')}`
    }
    // 有令牌时先以面包屑提示正在请求数据，不阻塞页面进入：先确认登录，再在后台加载各列表
    if (getToken()) {
        showDashboardLoading(t('dashboard.checking'))
        try {
            const data = await fetchJson('/api/auth/me')
            user.value = data.user
        } catch {
            clearToken()
            user.value = null
        }
    }
    checking.value = false
    if (user.value) {
        showDashboardLoading(t('dashboard.loadingData'))
        try {
            // 各面板自带加载占位，数据请求期间不阻塞后台界面展示
            await Promise.all([
                loadOverview(),
                loadPosts(),
                loadCampaigns(),
                loadTokens(),
                loadSignatures(),
                loadEmailTemplate(),
                loadTwoFactor(),
            ])
        } catch {
            // 单个列表失败已在各自函数内提示，不影响其余面板
        }
    }
    hideDashboardLoading()
})

onBeforeUnmount(() => {
    clearTimeout(copiedTokenTimer)
    closePoster()
    hideNotice()
    if (typeof document !== 'undefined') document.title = t('website.title')
})
</script>

<template>
    <div class="dashboard">
        <!-- 登录状态检查 -->
        <div v-if="checking" class="dashboard_loading">{{ t('dashboard.checking') }}</div>

        <!-- 登录：元素内嵌居中，不使用卡片容器 -->
        <section v-else-if="!user" class="dashboard_login">
            <div class="dashboard_login_inner">
                <h1 class="dashboard_login_title">{{ t('dashboard.login.title') }}</h1>
                <p class="dashboard_login_tip">{{ t('dashboard.login.tip') }}</p>
                <form class="dashboard_form dashboard_login_form" @submit.prevent="handleLogin">
                    <label class="dashboard_field">
                        <span>{{ t('dashboard.login.username') }}</span>
                        <input v-model="loginForm.username" type="text" autocomplete="username"
                            placeholder="dashboard" :disabled="loginBusy">
                    </label>
                    <label class="dashboard_field">
                        <span>{{ t('dashboard.login.password') }}</span>
                        <input v-model="loginForm.password" type="password" autocomplete="current-password"
                            :placeholder="t('dashboard.login.passwordPlaceholder')" :disabled="loginBusy">
                    </label>
                    <button class="loxi_button loxi_button--primary dashboard_login_submit" type="submit"
                        :disabled="loginBusy">
                        {{ loginBusy ? t('dashboard.login.submitting') : t('dashboard.login.submit') }}
                    </button>
                </form>
                <RouterLink to="/" class="dashboard_back">← {{ t('dashboard.login.back') }}</RouterLink>
            </div>
        </section>

        <!-- 已登录：全屏桌面端后台（侧边栏 + 顶栏） -->
        <div v-else class="dash_shell">
            <aside class="dash_sidebar">
                <div class="dash_brand">
                    <img v-if="brandLogo" class="dash_brand_logo" :src="brandLogo" alt="">
                    <div class="dash_brand_text">
                        <div class="dash_brand_name">{{ t('website.name') }}</div>
                        <div class="dash_brand_sub">{{ t('dashboard.title') }}</div>
                    </div>
                </div>

                <nav class="dash_nav" :aria-label="t('dashboard.title')">
                    <div class="dash_nav_group">
                        <span class="dash_nav_label">{{ t('dashboard.nav.overview') }}</span>
                        <button type="button" :class="['dash_nav_item', { is_active: tab === 'overview' }]"
                            @click="tab = 'overview'">{{ t('dashboard.tabs.overview') }}</button>
                    </div>
                    <div class="dash_nav_group">
                        <span class="dash_nav_label">{{ t('dashboard.nav.content') }}</span>
                        <button type="button" :class="['dash_nav_item', { is_active: tab === 'posts' }]"
                            @click="tab = 'posts'">{{ t('dashboard.tabs.posts') }}</button>
                        <button type="button" :class="['dash_nav_item', { is_active: tab === 'campaigns' }]"
                            @click="tab = 'campaigns'">{{ t('dashboard.tabs.campaigns') }}</button>
                        <button type="button" :class="['dash_nav_item', { is_active: tab === 'email' }]"
                            @click="tab = 'email'">{{ t('dashboard.tabs.email') }}</button>
                        <button type="button" :class="['dash_nav_item', { is_active: tab === 'rss' }]"
                            @click="tab = 'rss'">{{ t('dashboard.tabs.rss') }}</button>
                        <button type="button" :class="['dash_nav_item', { is_active: tab === 'friendlinks' }]"
                            @click="tab = 'friendlinks'">{{ t('dashboard.tabs.friendlinks') }}</button>
                    </div>
                    <div class="dash_nav_group">
                        <span class="dash_nav_label">{{ t('dashboard.nav.visitors') }}</span>
                        <button type="button" :class="['dash_nav_item', { is_active: tab === 'tokens' }]"
                            @click="tab = 'tokens'">{{ t('dashboard.tabs.tokens') }}</button>
                        <button type="button" :class="['dash_nav_item', { is_active: tab === 'signatures' }]"
                            @click="tab = 'signatures'">{{ t('dashboard.tabs.signatures') }}</button>
                    </div>
                    <div class="dash_nav_group">
                        <span class="dash_nav_label">{{ t('dashboard.nav.system') }}</span>
                        <button type="button" :class="['dash_nav_item', { is_active: tab === 'database' }]"
                            @click="tab = 'database'">{{ t('dashboard.tabs.database') }}</button>
                        <button type="button" :class="['dash_nav_item', { is_active: tab === 'account' }]"
                            @click="tab = 'account'">{{ t('dashboard.tabs.account') }}</button>
                    </div>
                </nav>

                <div class="dash_sidebar_foot">
                    <div class="dash_user">
                        <span class="dash_user_avatar">{{ String(user.username || '?').slice(0, 1).toUpperCase() }}</span>
                        <div class="dash_user_text">
                            <div class="dash_user_name">{{ user.username }}</div>
                            <div class="dash_user_role">{{ user.role || 'dashboard' }}</div>
                        </div>
                    </div>
                    <button class="dash_logout" type="button" @click="handleLogout">
                        {{ t('dashboard.head.logout') }}
                    </button>
                </div>
            </aside>

            <div class="dash_main">
                <header class="dash_topbar">
                    <div class="dash_topbar_heading">
                        <h1 class="dash_topbar_title">{{ activeTabTitle }}</h1>
                        <p class="dash_topbar_sub">{{ t('dashboard.head.accountInfo', { username: user.username }) }}</p>
                    </div>
                    <div class="dashboard_actions">
                        <button class="loxi_button" type="button" :disabled="backupBusy" @click="downloadBackup">
                            {{ backupBusy ? t('dashboard.head.backingUp') : t('dashboard.head.backup') }}
                        </button>
                        <RouterLink to="/" class="loxi_button">{{ t('dashboard.head.viewSite') }}</RouterLink>
                    </div>
                </header>

                <main class="dash_content">
            <!-- 总览 -->
            <section v-if="tab === 'overview'" class="dashboard_panel dash_panel">
                <div class="dashboard_panel_head">
                    <div>
                        <h2 class="dashboard_panel_title">{{ t('dashboard.overview.title') }}</h2>
                        <p class="dashboard_tip">{{ t('dashboard.overview.desc') }}</p>
                    </div>
                    <div class="dashboard_actions">
                        <button class="loxi_button" type="button" :disabled="overviewLoading" @click="loadOverview">
                            {{ overviewLoading ? t('dashboard.overview.loading') : t('dashboard.overview.refresh') }}
                        </button>
                        <button class="loxi_button" type="button" @click="tab = 'database'">
                            {{ t('dashboard.overview.goDatabase') }}
                        </button>
                    </div>
                </div>

                <div v-if="overviewLoading && !overview" class="dashboard_loading">{{ t('dashboard.overview.loading') }}</div>
                <template v-else-if="overview">
                    <div class="dash_stat_grid">
                        <button v-for="card in overviewCards" :key="card.id" type="button" class="dash_stat"
                            @click="gotoOverviewTarget(card.target)">
                            <span class="dash_stat_label">{{ card.label }}</span>
                            <span class="dash_stat_value">{{ card.value }}</span>
                            <span class="dash_stat_sub">{{ card.sub }}</span>
                        </button>
                    </div>

                    <div class="dash_system_strip">
                        <div v-for="item in overviewSystem" :key="item.id" class="dash_system_item">
                            <span class="dash_system_label">{{ item.label }}</span>
                            <span :class="['dash_system_value', item.tone ? `is_${item.tone}` : '']">{{ item.value }}</span>
                        </div>
                    </div>

                    <div class="dash_recent_grid">
                        <div class="dash_recent_card">
                            <div class="dash_recent_head">
                                <span class="dash_recent_title">{{ t('dashboard.overview.recentSignatures') }}</span>
                                <button type="button" class="dash_link" @click="tab = 'signatures'">
                                    {{ t('dashboard.overview.goSignatures') }}
                                </button>
                            </div>
                            <p v-if="!overview.recent.signatures.length" class="dash_recent_empty">
                                {{ t('dashboard.overview.noData') }}
                            </p>
                            <div v-for="item in overview.recent.signatures" :key="item.id" class="dash_recent_row">
                                <span class="dash_recent_text">{{ item.message || t('dashboard.signatures.unknownMessage') }}</span>
                                <span class="dash_recent_time">{{ formatTokenDate(item.createdAt) }}</span>
                            </div>
                        </div>

                        <div class="dash_recent_card">
                            <div class="dash_recent_head">
                                <span class="dash_recent_title">{{ t('dashboard.overview.recentLottery') }}</span>
                                <button type="button" class="dash_link" @click="tab = 'campaigns'">
                                    {{ t('dashboard.overview.goCampaigns') }}
                                </button>
                            </div>
                            <p v-if="!overview.recent.lottery.length" class="dash_recent_empty">
                                {{ t('dashboard.overview.noData') }}
                            </p>
                            <div v-for="entry in overview.recent.lottery" :key="entry.id" class="dash_recent_row">
                                <span class="dash_recent_text">{{ entry.email }}</span>
                                <span :class="['dash_recent_tag', entry.won ? 'is_winner' : '']">
                                    {{ entry.won ? t('dashboard.overview.wonTag') : t('dashboard.overview.noWonTag') }}
                                </span>
                                <span v-if="entry.won && entry.prize" class="dash_recent_prize">{{ entry.prize }}</span>
                                <span class="dash_recent_time">{{ formatTokenDate(entry.createdAt) }}</span>
                            </div>
                        </div>

                        <div class="dash_recent_card">
                            <div class="dash_recent_head">
                                <span class="dash_recent_title">{{ t('dashboard.overview.recentPosts') }}</span>
                                <button type="button" class="dash_link" @click="tab = 'posts'">
                                    {{ t('dashboard.overview.goPosts') }}
                                </button>
                            </div>
                            <p v-if="!overview.recent.posts.length" class="dash_recent_empty">
                                {{ t('dashboard.overview.noData') }}
                            </p>
                            <div v-for="post in overview.recent.posts" :key="post.id" class="dash_recent_row">
                                <span class="dash_recent_text">{{ post.title }}</span>
                                <span class="dash_recent_time">{{ post.date || t('dashboard.posts.noDate') }}</span>
                            </div>
                        </div>
                    </div>
                </template>
            </section>

            <!-- 文章管理 -->
            <section v-else-if="tab === 'posts'" class="dashboard_panel dash_panel">
                <div class="dashboard_panel_head">
                    <div>
                        <h2 class="dashboard_panel_title">{{ t('dashboard.posts.title') }}</h2>
                        <p class="dashboard_tip">{{ t('dashboard.posts.desc') }}</p>
                    </div>
                    <div class="dashboard_actions">
                        <input ref="fileInput" type="file" accept=".md,text/markdown,text/plain"
                            class="dashboard_file_input" @change="handleUpload">
                        <button class="loxi_button" type="button"
                            @click="triggerUpload">{{ t('dashboard.posts.upload') }}</button>
                        <button class="loxi_button loxi_button--primary" type="button"
                            @click="newPost">{{ t('dashboard.posts.newPost') }}</button>
                    </div>
                </div>

                <!-- 文章编辑表单 -->
                <div v-if="editorOpen" class="dashboard_post_editor">
                    <h3 class="dashboard_editor_title">
                        {{ editingId ? t('dashboard.posts.editTitle') : t('dashboard.posts.newTitle') }}
                    </h3>
                    <div class="dashboard_grid">
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.posts.id') }}</span>
                            <input v-model="postForm.id" type="text" placeholder="about-tiandohome"
                                :disabled="Boolean(editingId)">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.posts.postTitle') }}</span>
                            <input v-model="postForm.title" type="text"
                                :placeholder="t('dashboard.posts.postTitlePlaceholder')">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.posts.date') }}</span>
                            <input v-model="postForm.date" type="date">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.posts.category') }}</span>
                            <input v-model="postForm.category" type="text"
                                :placeholder="t('dashboard.posts.categoryPlaceholder')">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.posts.tags') }}</span>
                            <input v-model="postForm.tags" type="text"
                                :placeholder="t('dashboard.posts.tagsPlaceholder')">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.posts.readingTime') }}</span>
                            <input v-model="postForm.readingTime" type="number" min="1"
                                :placeholder="t('dashboard.posts.readingTimePlaceholder')">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.posts.origin') }}</span>
                            <select v-model="postForm.origin">
                                <option value="original">{{ t('dashboard.posts.originOriginal') }}</option>
                                <option value="repost">{{ t('dashboard.posts.originRepost') }}</option>
                                <option value="collected">{{ t('dashboard.posts.originCollected') }}</option>
                            </select>
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.posts.cover') }}</span>
                            <input v-model="postForm.cover" type="text" placeholder="/img/placeholder/banner.svg">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.posts.coverAlt') }}</span>
                            <input v-model="postForm.coverAlt" type="text"
                                :placeholder="t('dashboard.posts.coverAltPlaceholder')">
                        </label>
                        <template v-if="postForm.origin !== 'original'">
                            <label class="dashboard_field">
                                <span>{{ t('dashboard.posts.source') }}</span>
                                <input v-model="postForm.source" type="text"
                                    :placeholder="t('dashboard.posts.sourcePlaceholder')">
                            </label>
                            <label class="dashboard_field">
                                <span>{{ t('dashboard.posts.sourceUrl') }}</span>
                                <input v-model="postForm.sourceUrl" type="text"
                                    :placeholder="t('dashboard.posts.sourceUrlPlaceholder')">
                            </label>
                        </template>
                        <label class="dashboard_check">
                            <input v-model="postForm.enabled" type="checkbox">
                            <span>{{ t('dashboard.posts.enabled') }}</span>
                        </label>
                    </div>
                    <label class="dashboard_field">
                        <span>{{ t('dashboard.posts.excerpt') }}</span>
                        <textarea v-model="postForm.excerpt" rows="2"
                            :placeholder="t('dashboard.posts.excerptPlaceholder')"></textarea>
                    </label>
                    <label class="dashboard_field">
                        <span>{{ t('dashboard.posts.content') }}</span>
                        <textarea v-model="postForm.content" class="dashboard_markdown" spellcheck="false"
                            :placeholder="t('dashboard.posts.contentPlaceholder')"></textarea>
                    </label>
                    <div class="dashboard_actions dashboard_actions_end">
                        <button class="loxi_button" type="button" :disabled="postSaving"
                            @click="cancelEdit">{{ t('dashboard.posts.cancel') }}</button>
                        <button class="loxi_button loxi_button--primary" type="button"
                            :disabled="postSaving" @click="savePost">
                            {{ postSaving ? t('dashboard.posts.saving') : t('dashboard.posts.save') }}
                        </button>
                    </div>
                </div>

                <div v-if="postsLoading" class="dashboard_loading">{{ t('dashboard.posts.loading') }}</div>
                <div v-else class="dashboard_post_list">
                    <p v-if="!posts.length" class="dashboard_empty">{{ t('dashboard.posts.empty') }}</p>
                    <article v-for="post in posts" :key="post.id" class="dashboard_post_item">
                        <div class="dashboard_post_info">
                            <div class="dashboard_post_title">
                                {{ post.title }}
                                <span v-if="post.enabled === false" class="dashboard_badge">{{ t('dashboard.posts.hidden') }}</span>
                            </div>
                            <div class="dashboard_post_meta">
                                {{ post.id }} · {{ post.date || t('dashboard.posts.noDate') }}
                                · {{ originLabel(post.origin) }}
                                <template v-if="post.category"> · {{ post.category }}</template>
                            </div>
                        </div>
                        <div class="dashboard_post_actions">
                            <button class="loxi_button dashboard_small" type="button"
                                @click="editPost(post)">{{ t('dashboard.posts.edit') }}</button>
                            <button class="loxi_button dashboard_small" type="button"
                                @click="downloadPost(post)">{{ t('dashboard.posts.download') }}</button>
                            <button class="loxi_button dashboard_small" type="button"
                                @click="deletePost(post)">{{ t('dashboard.posts.delete') }}</button>
                        </div>
                    </article>
                </div>
            </section>

            <!-- 活动奖励管理 -->
            <section v-else-if="tab === 'campaigns'" class="dashboard_panel dash_panel">
                <div class="dashboard_panel_head">
                    <div>
                        <h2 class="dashboard_panel_title">{{ t('dashboard.campaigns.title') }}</h2>
                        <p class="dashboard_tip">{{ t('dashboard.campaigns.desc') }}</p>
                    </div>
                    <div class="dashboard_actions">
                        <button class="loxi_button loxi_button--primary" type="button" @click="newCampaign">
                            {{ t('dashboard.campaigns.new') }}
                        </button>
                    </div>
                </div>

                <div v-if="campaignEditorOpen" class="dashboard_post_editor">
                    <h3 class="dashboard_editor_title">
                        {{ campaignEditingId ? t('dashboard.campaigns.editTitle') : t('dashboard.campaigns.newTitle') }}
                    </h3>
                    <div class="dashboard_grid">
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.campaigns.name') }}</span>
                            <input v-model="campaignForm.name" type="text" maxlength="60"
                                :placeholder="t('dashboard.campaigns.namePlaceholder')">
                        </label>
                        <template v-if="!campaignForm.lotteryEnabled">
                            <label class="dashboard_field">
                                <span>{{ t('dashboard.campaigns.rewardTitle') }}</span>
                                <input v-model="campaignForm.rewardTitle" type="text" maxlength="60"
                                    :placeholder="t('dashboard.campaigns.rewardTitlePlaceholder')">
                            </label>
                            <label class="dashboard_field">
                                <span>{{ t('dashboard.campaigns.rewardLink') }}</span>
                                <input v-model="campaignForm.rewardLink" type="text" maxlength="500"
                                    :placeholder="t('dashboard.campaigns.rewardLinkPlaceholder')">
                            </label>
                        </template>
                        <label class="dashboard_check">
                            <input v-model="campaignForm.lotteryEnabled" type="checkbox">
                            <span>{{ t('dashboard.campaigns.lotteryEnabled') }}</span>
                        </label>
                    </div>

                    <!-- 兑换码池：可配置多个，访客领取后自动从可用池移除 -->
                    <label v-if="!campaignForm.lotteryEnabled" class="dashboard_field">
                        <span>{{ t('dashboard.campaigns.rewardCode') }}</span>
                        <textarea v-model="campaignForm.rewardCodesText" rows="4" spellcheck="false"
                            :placeholder="t('dashboard.campaigns.rewardCodesPlaceholder')"></textarea>
                        <span class="dashboard_tip">{{ t('dashboard.campaigns.rewardCodesTip') }}</span>
                    </label>

                    <!-- 抽奖规则：开奖方式（立即 / 到人数 / 到时间）、中奖人数上限与持续时间 -->
                    <template v-if="campaignForm.lotteryEnabled">
                        <div class="dashboard_grid">
                            <label class="dashboard_field">
                                <span>{{ t('dashboard.campaigns.lotteryWinnerLimit') }}</span>
                                <input v-model="campaignForm.lotteryWinnerLimit" type="number" min="1" max="1000000"
                                    step="1" :placeholder="t('dashboard.campaigns.lotteryWinnerLimitPlaceholder')">
                            </label>
                            <label class="dashboard_field">
                                <span>{{ t('dashboard.campaigns.lotteryDrawMode') }}</span>
                                <select v-model="campaignForm.lotteryDrawMode">
                                    <option value="instant">{{ t('dashboard.campaigns.drawModeInstant') }}</option>
                                    <option value="count">{{ t('dashboard.campaigns.drawModeCount') }}</option>
                                    <option value="time">{{ t('dashboard.campaigns.drawModeTime') }}</option>
                                </select>
                            </label>
                        </div>
                        <div class="dashboard_grid">
                            <label v-if="campaignForm.lotteryDrawMode === 'count'" class="dashboard_field">
                                <span>{{ t('dashboard.campaigns.lotteryDrawCount') }}</span>
                                <input v-model="campaignForm.lotteryDrawCount" type="number" min="1" max="1000000"
                                    step="1" :placeholder="t('dashboard.campaigns.lotteryDrawCountPlaceholder')">
                            </label>
                            <label class="dashboard_field">
                                <span>{{ t('dashboard.campaigns.lotteryDurationMode') }}</span>
                                <select v-model="campaignForm.lotteryDurationMode">
                                    <option value="hours">{{ t('dashboard.campaigns.durationModeHours') }}</option>
                                    <option value="token">{{ t('dashboard.campaigns.durationModeToken') }}</option>
                                </select>
                            </label>
                            <label v-if="campaignForm.lotteryDurationMode === 'hours'" class="dashboard_field">
                                <span>{{ t('dashboard.campaigns.lotteryDurationHours') }}</span>
                                <input v-model="campaignForm.lotteryDurationHours" type="number" min="1" max="8760"
                                    step="1" :placeholder="t('dashboard.campaigns.lotteryDurationHoursPlaceholder')">
                            </label>
                        </div>
                        <p v-if="campaignForm.lotteryDurationMode === 'token'" class="dashboard_tip">
                            {{ t('dashboard.campaigns.durationModeTokenTip') }}
                        </p>
                        <p class="dashboard_tip">
                            {{ t('dashboard.campaigns.lotteryLimitTip') }}
                        </p>
                    </template>

                    <!-- 抽奖奖品与概率（概率之和不超过 100，剩余为未中奖） -->
                    <div v-if="campaignForm.lotteryEnabled" class="dashboard_field">
                        <span>{{ t('dashboard.campaigns.prizes') }}</span>
                        <div class="dashboard_prize_list">
                            <div v-for="(prize, index) in campaignForm.prizes" :key="index" class="dashboard_prize_row">
                                <input v-model="prize.name" type="text" maxlength="60" class="dashboard_prize_name"
                                    :placeholder="t('dashboard.campaigns.prizeNamePlaceholder')">
                                <input v-model="prize.probability" type="number" min="0.01" max="100" step="0.01"
                                    class="dashboard_prize_prob" @input="clampPrizeProbability(prize)"
                                    :placeholder="t('dashboard.campaigns.prizeProbabilityPlaceholder')">
                                <span class="dashboard_prize_unit">%</span>
                                <button class="loxi_button dashboard_small" type="button"
                                    :disabled="campaignForm.prizes.length <= 1" @click="removeCampaignPrize(index)">
                                    {{ t('dashboard.campaigns.removePrize') }}
                                </button>
                            </div>
                        </div>
                        <div class="dashboard_prize_footer">
                            <button class="loxi_button dashboard_small" type="button"
                                :disabled="campaignForm.prizes.length >= 10" @click="addCampaignPrize">
                                {{ t('dashboard.campaigns.addPrize') }}
                            </button>
                            <span class="dashboard_tip">
                                {{ t('dashboard.campaigns.probabilityRemaining', { percent: campaignPrizeRemaining() }) }}
                            </span>
                        </div>
                    </div>
                    <label class="dashboard_field">
                        <span>{{ t('dashboard.campaigns.rewardNote') }}</span>
                        <textarea v-model="campaignForm.rewardNote" rows="2" maxlength="200"
                            :placeholder="t('dashboard.campaigns.rewardNotePlaceholder')"></textarea>
                    </label>
                    <div class="dashboard_actions dashboard_actions_end">
                        <button class="loxi_button" type="button" :disabled="campaignSaving"
                            @click="cancelCampaign">{{ t('dashboard.campaigns.cancel') }}</button>
                        <button class="loxi_button loxi_button--primary" type="button" :disabled="campaignSaving"
                            @click="saveCampaign">
                            {{ campaignSaving ? t('dashboard.campaigns.saving') : t('dashboard.campaigns.save') }}
                        </button>
                    </div>
                </div>

                <div v-if="campaignsLoading" class="dashboard_loading">{{ t('dashboard.campaigns.loading') }}</div>
                <div v-else class="dashboard_post_list">
                    <p v-if="!campaigns.length" class="dashboard_empty">{{ t('dashboard.campaigns.empty') }}</p>
                    <article v-for="campaign in campaigns" :key="campaign.id"
                        class="dashboard_post_item dashboard_campaign_item">
                        <div class="dashboard_campaign_row">
                            <div class="dashboard_post_info">
                                <div class="dashboard_post_title">{{ campaign.name }}</div>
                                <div class="dashboard_post_meta dashboard_token_meta">
                                    <span v-if="campaign.rewardTitle">{{ campaign.rewardTitle }}</span>
                                    <span v-if="campaign.rewardLink">{{ campaign.rewardLink }}</span>
                                    <span v-if="campaign.rewardCodesTotal">
                                        {{ t('dashboard.campaigns.rewardCodesInline', { remaining: campaign.rewardCodesRemaining, total: campaign.rewardCodesTotal }) }}
                                    </span>
                                    <span v-if="campaign.rewardNote">{{ campaign.rewardNote }}</span>
                                    <span v-if="campaign.lotteryEnabled">
                                        {{ t('dashboard.campaigns.lotteryInline', { prizes: campaignLotteryText(campaign), entries: campaign.lotteryEntries, won: campaign.lotteryWinnersCount }) }}
                                    </span>
                                    <span v-if="campaign.lotteryEnabled && campaign.lotteryWinnerLimit">
                                        {{ t('dashboard.campaigns.lotteryWinnerLimitInline', { won: campaign.lotteryWinnersCount, limit: campaign.lotteryWinnerLimit }) }}
                                    </span>
                                    <span v-if="campaign.lotteryEnabled && campaign.lotteryEndsAt">
                                        {{ campaign.lotteryEnded
                                            ? t('dashboard.campaigns.lotteryEndedInline')
                                            : t('dashboard.campaigns.lotteryEndsInline', { time: formatTokenDate(campaign.lotteryEndsAt) }) }}
                                    </span>
                                    <span v-if="campaign.lotteryEnabled && !campaign.lotteryEndsAt">
                                        {{ t('dashboard.campaigns.lotteryEndsPendingInline') }}
                                    </span>
                                    <span v-if="campaign.lotteryEnabled && campaign.lotteryDrawMode === 'count'">
                                        {{ t('dashboard.campaigns.lotteryDrawCountInline', { count: campaign.lotteryDrawCount }) }}
                                    </span>
                                    <span v-if="campaign.lotteryEnabled && campaign.lotteryDrawnAt">
                                        {{ t('dashboard.campaigns.lotteryDrawnInline', { time: formatTokenDate(campaign.lotteryDrawnAt) }) }}
                                    </span>
                                </div>
                            </div>
                            <div class="dashboard_post_actions">
                                <button class="loxi_button dashboard_small" type="button" :disabled="posterLoading"
                                    @click="generatePoster(campaign)">
                                    {{ t('dashboard.posters.generate') }}
                                </button>
                                <button class="loxi_button dashboard_small" type="button" @click="editCampaign(campaign)">
                                    {{ t('dashboard.campaigns.edit') }}
                                </button>
                                <button class="loxi_button dashboard_small" type="button" @click="deleteCampaign(campaign)">
                                    {{ t('dashboard.campaigns.delete') }}
                                </button>
                            </div>
                        </div>

                        <!-- 抽奖参与记录：中奖者单独列出，同时展示全部参与邮箱 -->
                        <div v-if="campaign.lotteryEnabled && campaign.lotteryEntries" class="dashboard_lottery">
                            <div class="dashboard_lottery_toggle">
                                <button type="button" class="loxi_button dashboard_small"
                                    @click="toggleLotteryRecords(campaign.id)">
                                    {{ lotteryRecordsOpen[campaign.id]
                                        ? t('dashboard.campaigns.lotteryRecordsHide')
                                        : t('dashboard.campaigns.lotteryRecordsToggle', { entries: campaign.lotteryEntries, won: campaign.lotteryWinnersCount }) }}
                                </button>
                            </div>
                            <div v-if="lotteryRecordsOpen[campaign.id]" class="dashboard_lottery_body">
                                <div v-if="campaignLotteryWinners(campaign).length" class="dashboard_lottery_section">
                                    <div class="dashboard_lottery_subtitle">
                                        {{ t('dashboard.campaigns.lotteryWinnersTitle', { count: campaignLotteryWinners(campaign).length }) }}
                                    </div>
                                    <div v-for="entry in campaignLotteryWinners(campaign)" :key="'win-' + entry.id"
                                        class="dashboard_lottery_row is_winner">
                                        <span class="dashboard_lottery_email">{{ entry.email }}</span>
                                        <span class="dashboard_lottery_tag">{{ t('dashboard.campaigns.lotteryWinnerTag') }}</span>
                                        <span v-if="entry.prize" class="dashboard_lottery_prize">{{ entry.prize }}</span>
                                        <span class="dashboard_lottery_mail">
                                            {{ entry.emailSent
                                                ? t('dashboard.campaigns.lotteryMailSentTag')
                                                : t('dashboard.campaigns.lotteryMailUnsentTag') }}
                                        </span>
                                        <span class="dashboard_lottery_time">{{ formatTokenDate(entry.createdAt) }}</span>
                                        <button class="loxi_button dashboard_small" type="button"
                                            @click="deleteLotteryEntryItem(entry)">
                                            {{ t('dashboard.campaigns.lotteryEntryDelete') }}
                                        </button>
                                    </div>
                                </div>

                                <div class="dashboard_lottery_section">
                                    <div class="dashboard_lottery_subtitle">
                                        {{ t('dashboard.campaigns.lotteryEntriesTitle', { count: campaign.lotteryEntries }) }}
                                    </div>
                                    <div v-for="entry in campaign.lotteryList" :key="'all-' + entry.id"
                                        class="dashboard_lottery_row" :class="{ is_winner: entry.won }">
                                        <span class="dashboard_lottery_email">{{ entry.email }}</span>
                                        <span class="dashboard_lottery_status">
                                            {{ entry.pending
                                                ? t('dashboard.campaigns.lotteryPendingTag')
                                                : entry.won
                                                    ? t('dashboard.campaigns.lotteryWinnerTag')
                                                    : t('dashboard.campaigns.lotteryLoserTag') }}
                                        </span>
                                        <span v-if="entry.won && entry.prize" class="dashboard_lottery_prize">{{ entry.prize }}</span>
                                        <span class="dashboard_lottery_time">{{ formatTokenDate(entry.createdAt) }}</span>
                                        <button class="loxi_button dashboard_small" type="button"
                                            @click="deleteLotteryEntryItem(entry)">
                                            {{ t('dashboard.campaigns.lotteryEntryDelete') }}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </article>
                </div>

                <!-- 活动海报预览（一键生成后下载发布） -->
                <div v-if="posterOpen" class="dashboard_poster_mask" @click.self="closePoster">
                    <div class="dashboard_poster_dialog" role="dialog" :aria-label="t('dashboard.posters.title')">
                        <div class="dashboard_poster_head">
                            <span class="dashboard_poster_title">{{ t('dashboard.posters.title') }}</span>
                            <button class="loxi_button dashboard_small" type="button" @click="closePoster">
                                {{ t('dashboard.posters.close') }}
                            </button>
                        </div>
                        <img v-if="posterUrl" class="dashboard_poster_img" :src="posterUrl"
                            :alt="t('dashboard.posters.title')">
                        <div class="dashboard_poster_actions">
                            <button class="loxi_button loxi_button--primary" type="button" @click="downloadPoster">
                                {{ t('dashboard.posters.download') }}
                            </button>
                        </div>
                    </div>
                </div>
            </section>

            <!-- 邮件模板：统一版式 + 各邮件专属文案 -->
            <section v-else-if="tab === 'email'" class="dashboard_panel dash_panel">
                <div class="dashboard_panel_head">
                    <div>
                        <h2 class="dashboard_panel_title">{{ t('dashboard.email.title') }}</h2>
                        <p class="dashboard_tip">{{ t('dashboard.email.desc') }}</p>
                    </div>
                    <div class="dashboard_actions">
                        <button class="loxi_button" type="button" :disabled="emailSaving" @click="resetEmailTemplate">
                            {{ t('dashboard.email.reset') }}
                        </button>
                        <button class="loxi_button loxi_button--primary" type="button" :disabled="emailSaving"
                            @click="saveEmailTemplate">
                            {{ emailSaving ? t('dashboard.email.saving') : t('dashboard.email.save') }}
                        </button>
                    </div>
                </div>

                <p class="dashboard_tip">{{ t('dashboard.email.localeTip') }}</p>
                <div class="dashboard_actions dashboard_email_type_tabs">
                    <button v-for="item in emailLocales" :key="'locale-' + item.key" type="button"
                        :class="['loxi_button', 'dashboard_small', { 'loxi_button--primary': emailLocale === item.key }]"
                        @click="emailLocale = item.key">{{ t(item.labelKey) }}</button>
                </div>
                <p class="dashboard_tip dashboard_email_placeholders">
                    {{ t('dashboard.email.layoutPlaceholders') }}
                    <code v-for="name in ['logo', 'siteName', 'heading', 'content', 'email']" :key="'layout-' + name"
                        class="dashboard_email_ph">{{ '{' + name + '}' }}</code>
                </p>
                <p class="dashboard_tip dashboard_email_placeholders">
                    {{ t('dashboard.email.bodyPlaceholders') }}
                    <code v-for="name in ['siteName', 'campaign', 'prize', 'friendName', 'friendUrl', 'reason', 'email']"
                        :key="'body-' + name" class="dashboard_email_ph">{{ '{' + name + '}' }}</code>
                </p>

                <div v-if="emailLoading" class="dashboard_loading">{{ t('dashboard.email.loading') }}</div>
                <div v-else class="dashboard_email_body">
                    <label class="dashboard_field">
                        <span>{{ t('dashboard.email.layoutTitle') }} · {{ t(currentEmailLocale.labelKey) }}</span>
                        <textarea v-model="currentEmailTemplate.layoutHtml" class="dashboard_email_html"
                            spellcheck="false"></textarea>
                    </label>

                    <h3 class="dashboard_editor_title">{{ t('dashboard.email.emailsTitle') }}</h3>
                    <div class="dashboard_actions dashboard_email_type_tabs">
                        <button v-for="item in emailTypes" :key="item.key" type="button"
                            :class="['loxi_button', 'dashboard_small', { 'loxi_button--primary': emailPreviewKind === item.key }]"
                            @click="setEmailPreviewKind(item.key)">{{ t(item.labelKey) }}</button>
                    </div>

                    <div class="dashboard_grid">
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.email.subject') }}</span>
                            <input v-model="currentEmailTemplate.emails[emailPreviewKind].subject" type="text"
                                maxlength="200">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.email.heading') }}</span>
                            <input v-model="currentEmailTemplate.emails[emailPreviewKind].heading" type="text"
                                maxlength="200">
                        </label>
                    </div>
                    <label class="dashboard_field">
                        <span>{{ t('dashboard.email.body') }}</span>
                        <textarea v-model="currentEmailTemplate.emails[emailPreviewKind].body"
                            class="dashboard_email_html" spellcheck="false"></textarea>
                    </label>

                    <div class="dashboard_email_preview_head">
                        <span class="dashboard_email_preview_title">
                            {{ t('dashboard.email.preview') }} · {{ t(currentEmailLocale.labelKey) }} ·
                            {{ t(currentEmailType.labelKey) }}
                        </span>
                        <div class="dashboard_actions">
                            <button type="button" class="loxi_button dashboard_small"
                                @click="emailPreviewOpen = !emailPreviewOpen">
                                {{ emailPreviewOpen ? t('dashboard.email.previewHide') : t('dashboard.email.previewShow') }}
                            </button>
                        </div>
                    </div>
                    <iframe v-if="emailPreviewOpen" ref="emailPreviewFrame" class="dashboard_email_preview"
                        :srcdoc="emailPreviewHtml()" :title="t('dashboard.email.preview')"
                        @load="resizeEmailPreview"></iframe>
                </div>
            </section>

            <!-- 朋友圈 RSS 订阅 -->
            <section v-else-if="tab === 'rss'" class="dashboard_panel dash_panel">
                <div class="dashboard_panel_head">
                    <div>
                        <h2 class="dashboard_panel_title">{{ t('dashboard.rss.title') }}</h2>
                        <p class="dashboard_tip">{{ t('dashboard.rss.desc') }}</p>
                    </div>
                    <div class="dashboard_actions">
                        <RouterLink to="/friends" class="loxi_button">{{ t('dashboard.rss.viewPage') }}</RouterLink>
                        <button class="loxi_button" type="button" :disabled="rssRefreshing" @click="refreshRss()">
                            {{ rssRefreshing ? t('dashboard.rss.refreshing') : t('dashboard.rss.refreshAll') }}
                        </button>
                    </div>
                </div>

                <div class="dashboard_token_create">
                    <div class="dashboard_grid">
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.rss.url') }}</span>
                            <input v-model="rssForm.url" type="url" maxlength="500"
                                placeholder="https://example.com/feed.xml">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.rss.name') }}</span>
                            <input v-model="rssForm.name" type="text" maxlength="60"
                                :placeholder="t('dashboard.rss.namePlaceholder')">
                        </label>
                    </div>
                    <div class="dashboard_grid">
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.rss.siteUrl') }}</span>
                            <input v-model="rssForm.siteUrl" type="url" maxlength="500"
                                :placeholder="t('dashboard.rss.siteUrlPlaceholder')">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.rss.avatar') }}</span>
                            <input v-model="rssForm.avatar" type="text" maxlength="500"
                                :placeholder="t('dashboard.rss.avatarPlaceholder')">
                        </label>
                    </div>
                    <div class="dashboard_actions">
                        <button class="loxi_button loxi_button--primary" type="button" :disabled="rssSaving"
                            @click="createRssSource">
                            {{ rssSaving ? t('dashboard.rss.creating') : t('dashboard.rss.create') }}
                        </button>
                    </div>
                </div>

                <div v-if="rssLoading" class="dashboard_loading">{{ t('dashboard.rss.loading') }}</div>
                <div v-else class="dashboard_post_list">
                    <p v-if="!rssSources.length" class="dashboard_empty">{{ t('dashboard.rss.empty') }}</p>
                    <article v-for="source in rssSources" :key="source.id" class="dashboard_post_item">
                        <div class="dashboard_post_info">
                            <div class="dashboard_post_title">
                                {{ source.name || source.url }}
                                <span class="dashboard_badge">
                                    {{ source.enabled ? t('dashboard.rss.statusEnabled') : t('dashboard.rss.statusDisabled') }}
                                </span>
                            </div>
                            <div class="dashboard_post_meta dashboard_token_meta">
                                <span>{{ source.url }}</span>
                                <span v-if="source.siteUrl">{{ source.siteUrl }}</span>
                                <span v-if="source.lastFetchedAt">
                                    {{ t('dashboard.rss.lastFetched', { time: formatTokenDate(source.lastFetchedAt) }) }}
                                </span>
                                <span v-else>{{ t('dashboard.rss.neverFetched') }}</span>
                                <span>{{ t('dashboard.rss.itemCount', { count: source.itemCount || 0 }) }}</span>
                                <span v-if="source.lastError" class="dashboard_rss_error">
                                    {{ t('dashboard.rss.fetchError', { error: source.lastError }) }}
                                </span>
                            </div>
                        </div>
                        <div class="dashboard_post_actions">
                            <button class="loxi_button dashboard_small" type="button" :disabled="rssRefreshing"
                                @click="refreshRss(source.id)">{{ t('dashboard.rss.refreshOne') }}</button>
                            <button class="loxi_button dashboard_small" type="button" @click="toggleRssSource(source)">
                                {{ source.enabled ? t('dashboard.rss.disable') : t('dashboard.rss.enable') }}
                            </button>
                            <button class="loxi_button dashboard_small" type="button" @click="deleteRssSource(source)">
                                {{ t('dashboard.rss.delete') }}
                            </button>
                        </div>
                    </article>
                </div>
            </section>

            <!-- 友链管理 -->
            <section v-else-if="tab === 'friendlinks'" class="dashboard_panel dash_panel">
                <div class="dashboard_panel_head">
                    <div>
                        <h2 class="dashboard_panel_title">{{ t('dashboard.friendLinks.title') }}</h2>
                        <p class="dashboard_tip">{{ t('dashboard.friendLinks.desc') }}</p>
                        <p class="dashboard_tip">{{ t('dashboard.friendLinks.localNote') }}</p>
                    </div>
                    <div class="dashboard_actions">
                        <RouterLink to="/#friend" class="loxi_button">{{ t('dashboard.friendLinks.viewSite') }}</RouterLink>
                        <button class="loxi_button" type="button" :disabled="friendLinksLoading" @click="loadFriendLinks">
                            {{ friendLinksLoading ? t('dashboard.friendLinks.loading') : t('dashboard.friendLinks.refresh') }}
                        </button>
                    </div>
                </div>

                <p v-if="!friendLinksMailConfigured" class="dashboard_tip dashboard_friend_mail_tip">
                    {{ t('dashboard.friendLinks.mailNotConfigured') }}
                </p>

                <h3 class="dashboard_editor_title">
                    {{ friendLinkEditingId ? t('dashboard.friendLinks.editTitle') : t('dashboard.friendLinks.addTitle') }}
                </h3>
                <div ref="friendLinkEditorEl" class="dashboard_token_create"
                    :class="{ is_editing: Boolean(friendLinkEditingId) }">
                    <div class="dashboard_grid">
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.friendLinks.siteTitle') }}</span>
                            <input v-model="friendLinkForm.title" type="text" maxlength="60"
                                :placeholder="t('dashboard.friendLinks.siteTitlePlaceholder')">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.friendLinks.siteUrl') }}</span>
                            <input v-model="friendLinkForm.url" type="text" maxlength="500"
                                placeholder="https://example.com/">
                        </label>
                    </div>
                    <div class="dashboard_grid">
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.friendLinks.siteDesc') }}</span>
                            <input v-model="friendLinkForm.desc" type="text" maxlength="200"
                                :placeholder="t('dashboard.friendLinks.siteDescPlaceholder')">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.friendLinks.siteAvatar') }}</span>
                            <input v-model="friendLinkForm.avatar" type="text" maxlength="500"
                                :placeholder="t('dashboard.friendLinks.siteAvatarPlaceholder')">
                        </label>
                    </div>
                    <div class="dashboard_actions dashboard_actions_end">
                        <button v-if="friendLinkEditingId" class="loxi_button" type="button"
                            :disabled="friendLinksSaving" @click="resetFriendLinkForm">
                            {{ t('dashboard.friendLinks.cancel') }}
                        </button>
                        <button class="loxi_button loxi_button--primary" type="button" :disabled="friendLinksSaving"
                            @click="saveFriendLink">
                            {{ friendLinksSaving ? t('dashboard.friendLinks.saving')
                                : (friendLinkEditingId ? t('dashboard.friendLinks.saveEdit') : t('dashboard.friendLinks.add')) }}
                        </button>
                    </div>
                </div>

                <h3 class="dashboard_editor_title">{{ t('dashboard.friendLinks.applicationsTitle') }}</h3>
                <div v-if="friendLinksLoading && !friendApplications.length" class="dashboard_loading">
                    {{ t('dashboard.friendLinks.loading') }}
                </div>
                <div v-else class="dashboard_post_list">
                    <p v-if="!friendApplications.length" class="dashboard_empty">
                        {{ t('dashboard.friendLinks.applicationsEmpty') }}
                    </p>
                    <article v-for="app in friendApplications" :key="app.id"
                        class="dashboard_post_item dashboard_friend_application">
                        <div class="dashboard_post_info">
                            <div class="dashboard_post_title">
                                {{ app.title }}
                                <span :class="['dashboard_badge', `is_${app.status}`]">
                                    {{ applicationStatusLabel(app.status) }}
                                </span>
                            </div>
                            <div class="dashboard_post_meta dashboard_token_meta">
                                <span>{{ app.url }}</span>
                                <span>{{ app.desc }}</span>
                                <span v-if="app.email">{{ app.email }}</span>
                                <span v-else>{{ t('dashboard.friendLinks.noEmail') }}</span>
                                <span v-if="app.createdAt">{{ formatTokenDate(app.createdAt) }}</span>
                                <span v-if="app.avatar">{{ app.avatar }}</span>
                            </div>
                            <p v-if="app.message" class="dashboard_friend_message">{{ app.message }}</p>
                            <p v-if="app.status === 'rejected' && app.reason" class="dashboard_friend_reason">
                                {{ t('dashboard.friendLinks.rejectReasonLabel') }}：{{ app.reason }}
                            </p>
                            <div v-if="app.status === 'pending' && friendRejectId === app.id"
                                class="dashboard_friend_reject_box">
                                <label class="dashboard_field">
                                    <span>{{ t('dashboard.friendLinks.rejectReasonLabel') }}</span>
                                    <textarea v-model="friendRejectReason" rows="2" maxlength="500"
                                        :placeholder="t('dashboard.friendLinks.rejectReasonPlaceholder')"></textarea>
                                </label>
                                <div class="dashboard_actions">
                                    <button class="loxi_button dashboard_small" type="button"
                                        :disabled="friendReviewingId === app.id"
                                        @click="cancelRejectFriendApplication">
                                        {{ t('dashboard.friendLinks.cancel') }}
                                    </button>
                                    <button class="loxi_button loxi_button--primary dashboard_small" type="button"
                                        :disabled="friendReviewingId === app.id"
                                        @click="confirmRejectFriendApplication(app)">
                                        {{ t('dashboard.friendLinks.confirmReject') }}
                                    </button>
                                </div>
                            </div>
                        </div>
                        <div class="dashboard_post_actions">
                            <template v-if="app.status === 'pending'">
                                <button class="loxi_button loxi_button--primary dashboard_small" type="button"
                                    :disabled="friendReviewingId === app.id"
                                    @click="approveFriendApplication(app)">
                                    {{ t('dashboard.friendLinks.approve') }}
                                </button>
                                <button class="loxi_button dashboard_small" type="button"
                                    :disabled="friendReviewingId === app.id"
                                    @click="startRejectFriendApplication(app)">
                                    {{ t('dashboard.friendLinks.reject') }}
                                </button>
                            </template>
                            <button class="loxi_button dashboard_small" type="button"
                                @click="deleteFriendApplication(app)">
                                {{ t('dashboard.friendLinks.delete') }}
                            </button>
                        </div>
                    </article>
                </div>

                <h3 class="dashboard_editor_title">{{ t('dashboard.friendLinks.linksTitle') }}</h3>
                <div class="dashboard_post_list">
                    <p v-if="!friendLinksData.length" class="dashboard_empty">
                        {{ t('dashboard.friendLinks.linksEmpty') }}
                    </p>
                    <article v-for="link in friendLinksData" :key="link.id" class="dashboard_post_item">
                        <div class="dashboard_post_info">
                            <div class="dashboard_post_title">
                                {{ link.title }}
                                <span class="dashboard_badge">
                                    {{ link.source === 'apply'
                                        ? t('dashboard.friendLinks.sourceApply')
                                        : t('dashboard.friendLinks.sourceManual') }}
                                </span>
                            </div>
                            <div class="dashboard_post_meta dashboard_token_meta">
                                <span>{{ link.url }}</span>
                                <span>{{ link.desc }}</span>
                                <span v-if="link.avatar">{{ link.avatar }}</span>
                            </div>
                        </div>
                        <div class="dashboard_post_actions">
                            <button class="loxi_button dashboard_small" type="button" @click="editFriendLink(link)">
                                {{ t('dashboard.friendLinks.edit') }}
                            </button>
                            <button class="loxi_button dashboard_small" type="button"
                                @click="deleteFriendLinkItem(link)">
                                {{ t('dashboard.friendLinks.delete') }}
                            </button>
                        </div>
                    </article>
                </div>

                <!-- 本地配置友链（website.jsonc）：只读展示，与云端友链在首页合并去重 -->
                <h3 class="dashboard_editor_title">{{ t('dashboard.friendLinks.localLinksTitle') }}</h3>
                <p class="dashboard_tip">{{ t('dashboard.friendLinks.localLinksNote') }}</p>
                <div class="dashboard_post_list">
                    <p v-if="!localFriendLinks.length" class="dashboard_empty">
                        {{ t('dashboard.friendLinks.localLinksEmpty') }}
                    </p>
                    <article v-for="link in localFriendLinks" :key="link.id" class="dashboard_post_item">
                        <div class="dashboard_post_info">
                            <div class="dashboard_post_title">
                                {{ link.title }}
                                <span class="dashboard_badge">{{ t('dashboard.friendLinks.sourceLocal') }}</span>
                            </div>
                            <div class="dashboard_post_meta dashboard_token_meta">
                                <span>{{ link.url }}</span>
                                <span>{{ link.desc }}</span>
                                <span v-if="link.avatar">{{ link.avatar }}</span>
                            </div>
                        </div>
                    </article>
                </div>
            </section>

            <!-- 签名令牌管理 -->
            <section v-else-if="tab === 'tokens'" class="dashboard_panel dash_panel">
                <div class="dashboard_panel_head">
                    <div>
                        <h2 class="dashboard_panel_title">{{ t('dashboard.tokens.title') }}</h2>
                        <p class="dashboard_tip">{{ t('dashboard.tokens.desc') }}</p>
                    </div>
                </div>

                <div class="dashboard_token_create">
                    <div class="dashboard_grid">
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.tokens.label') }}</span>
                            <input v-model="tokenForm.label" type="text" maxlength="60"
                                :placeholder="t('dashboard.tokens.labelPlaceholder')">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.tokens.expiresInDays') }}</span>
                            <input v-model="tokenForm.expiresInDays" type="number" min="1" max="3650"
                                :placeholder="t('dashboard.tokens.expiresInDaysPlaceholder')">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.tokens.maxUses') }}</span>
                            <input v-model="tokenForm.maxUses" type="number" min="0" max="1000000"
                                :placeholder="t('dashboard.tokens.maxUsesPlaceholder')">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.tokens.campaign') }}</span>
                            <select v-model="tokenForm.campaignId">
                                <option value="">{{ t('dashboard.tokens.noCampaign') }}</option>
                                <option v-for="campaign in campaigns" :key="campaign.id" :value="campaign.id">
                                    {{ campaign.name }}
                                </option>
                            </select>
                        </label>
                    </div>
                    <div class="dashboard_actions">
                        <button class="loxi_button loxi_button--primary" type="button" :disabled="tokenSaving"
                            @click="createToken">
                            {{ tokenSaving ? t('dashboard.tokens.creating') : t('dashboard.tokens.create') }}
                        </button>
                    </div>
                </div>

                <div v-if="tokensLoading" class="dashboard_loading">{{ t('dashboard.tokens.loading') }}</div>
                <div v-else class="dashboard_post_list">
                    <p v-if="!tokens.length" class="dashboard_empty">{{ t('dashboard.tokens.empty') }}</p>
                    <article v-for="token in tokens" :key="token.id" class="dashboard_post_item">
                        <div class="dashboard_post_info">
                            <div class="dashboard_token_value">
                                <code class="dashboard_token_code">{{ token.token }}</code>
                                <button class="loxi_button dashboard_small" type="button" @click="copyToken(token)">
                                    {{ copiedTokenId === token.id ? t('dashboard.tokens.copied') : t('dashboard.tokens.copy') }}
                                </button>
                                <span class="dashboard_badge">{{ tokenStatusLabel(token) }}</span>
                            </div>
                            <div class="dashboard_post_meta dashboard_token_meta">
                                <span v-if="token.label">{{ token.label }}</span>
                                <span v-if="token.campaignName">{{ t('dashboard.tokens.campaignInline', { name: token.campaignName }) }}</span>
                                <span>{{ t('dashboard.tokens.used', { used: token.usedCount, max: token.maxUses ? token.maxUses : t('dashboard.tokens.unlimited') }) }}</span>
                                <span>{{ token.expiresAt ? t('dashboard.tokens.expiresAt', { date: formatTokenDate(token.expiresAt) }) : t('dashboard.tokens.permanent') }}</span>
                                <span>{{ t('dashboard.tokens.createdAt', { date: formatTokenDate(token.createdAt) }) }}</span>
                            </div>
                        </div>
                        <div class="dashboard_post_actions">
                            <select class="dashboard_small dashboard_campaign_select" :value="token.campaignId || ''"
                                :aria-label="t('dashboard.tokens.campaign')"
                                @change="updateTokenCampaign(token, $event.target.value)">
                                <option value="">{{ t('dashboard.tokens.noCampaign') }}</option>
                                <option v-for="campaign in campaigns" :key="campaign.id" :value="campaign.id">
                                    {{ campaign.name }}
                                </option>
                            </select>
                            <button class="loxi_button dashboard_small" type="button" @click="toggleTokenStatus(token)">
                                {{ token.status === 'revoked' ? t('dashboard.tokens.activate') : t('dashboard.tokens.revoke') }}
                            </button>
                            <button class="loxi_button dashboard_small" type="button" @click="deleteToken(token)">
                                {{ t('dashboard.tokens.delete') }}
                            </button>
                        </div>
                    </article>
                </div>
            </section>

            <!-- 访客签名管理（仅后台可删除） -->
            <section v-else-if="tab === 'signatures'" class="dashboard_panel dash_panel">
                <div class="dashboard_panel_head">
                    <div>
                        <h2 class="dashboard_panel_title">{{ t('dashboard.signatures.title') }}</h2>
                        <p class="dashboard_tip">{{ t('dashboard.signatures.desc') }}</p>
                    </div>
                    <div class="dashboard_actions">
                        <button class="loxi_button" type="button" @click="loadSignatures">
                            {{ t('dashboard.signatures.refresh') }}
                        </button>
                    </div>
                </div>

                <div v-if="signaturesLoading" class="dashboard_loading">{{ t('dashboard.signatures.loading') }}</div>
                <div v-else class="dashboard_post_list">
                    <p v-if="!signatures.length" class="dashboard_empty">{{ t('dashboard.signatures.empty') }}</p>
                    <article v-for="item in signatures" :key="item.id" class="dashboard_post_item">
                        <div class="dashboard_signature_info">
                            <div class="dashboard_signature_art" v-html="item.svg"></div>
                            <div class="dashboard_post_info">
                                <div class="dashboard_post_title">
                                    {{ item.message || t('dashboard.signatures.unknownMessage') }}
                                </div>
                                <div class="dashboard_post_meta">
                                    {{ item.id }} · {{ t('dashboard.signatures.createdAt', { date: formatTokenDate(item.createdAt) }) }}
                                </div>
                            </div>
                        </div>
                        <div class="dashboard_post_actions">
                            <button class="loxi_button dashboard_small" type="button" @click="deleteSignature(item)">
                                {{ t('dashboard.signatures.delete') }}
                            </button>
                        </div>
                    </article>
                </div>
            </section>

            <!-- 数据库管理（需要登录 + 双因素验证） -->
            <section v-else-if="tab === 'database'" class="dashboard_panel dash_panel">
                <div class="dashboard_panel_head">
                    <div>
                        <h2 class="dashboard_panel_title">{{ t('dashboard.database.title') }}</h2>
                        <p class="dashboard_tip">{{ t('dashboard.database.desc') }}</p>
                    </div>
                    <div class="dashboard_actions">
                        <button v-if="!dbLocked && !dbSetupRequired" class="loxi_button" type="button"
                            :disabled="dbLoading" @click="loadDatabaseOverview">
                            {{ dbLoading ? t('dashboard.database.loading') : t('dashboard.database.refresh') }}
                        </button>
                    </div>
                </div>

                <!-- 未绑定双因素验证器：不允许操作数据库 -->
                <div v-if="dbSetupRequired" class="dash_db_lock">
                    <h3 class="dash_db_lock_title">{{ t('dashboard.database.setupRequiredTitle') }}</h3>
                    <p class="dashboard_tip">{{ t('dashboard.database.setupRequiredTip') }}</p>
                    <button class="loxi_button loxi_button--primary" type="button" @click="tab = 'account'">
                        {{ t('dashboard.database.goSetup') }}
                    </button>
                </div>

                <!-- 双因素验证入口 -->
                <div v-else-if="dbLocked" class="dash_db_lock">
                    <h3 class="dash_db_lock_title">{{ t('dashboard.database.verifyTitle') }}</h3>
                    <p class="dashboard_tip">{{ t('dashboard.database.verifyTip') }}</p>
                    <form class="dash_db_lock_form" @submit.prevent="unlockDatabase">
                        <input v-model="dbCode" class="dash_code_input" type="text" inputmode="numeric"
                            maxlength="6" autocomplete="one-time-code"
                            :placeholder="t('dashboard.database.codePlaceholder')" :disabled="dbVerifying">
                        <button class="loxi_button loxi_button--primary" type="submit" :disabled="dbVerifying">
                            {{ dbVerifying ? t('dashboard.database.verifying') : t('dashboard.database.verify') }}
                        </button>
                    </form>
                    <button type="button" class="dash_link" @click="tab = 'account'">
                        {{ t('dashboard.database.setupLink') }}
                    </button>
                </div>

                <template v-else>
                    <div v-if="dbLoading && !dbOverview" class="dashboard_loading">{{ t('dashboard.database.loading') }}</div>
                    <template v-else-if="dbOverview">
                        <div class="dash_system_strip">
                            <div class="dash_system_item">
                                <span class="dash_system_label">{{ t('dashboard.database.driver') }}</span>
                                <span class="dash_system_value">{{ dbOverview.driver === 'upstash' ? t('dashboard.overview.storageUpstash') : t('dashboard.overview.storageFile') }}</span>
                            </div>
                            <div class="dash_system_item">
                                <span class="dash_system_label">{{ t('dashboard.overview.totalSize') }}</span>
                                <span class="dash_system_value">{{ formatBytes(dbOverview.totalBytes) }}</span>
                            </div>
                            <div class="dash_system_item">
                                <span class="dash_system_label">{{ t('dashboard.database.exportedAt') }}</span>
                                <span class="dash_system_value">{{ formatTokenDate(dbOverview.generatedAt) }}</span>
                            </div>
                        </div>

                        <div class="dash_db_list">
                            <article v-for="item in dbOverview.collections" :key="item.name" class="dash_db_item">
                                <div class="dash_db_info">
                                    <div class="dash_db_name">
                                        {{ collectionLabel(item.name) }}
                                        <code class="dash_db_key">{{ item.key }}</code>
                                    </div>
                                    <div class="dashboard_post_meta">
                                        {{ t('dashboard.database.recordCount', { count: item.count }) }} · {{ formatBytes(item.bytes) }}
                                    </div>
                                </div>
                                <div class="dash_db_actions">
                                    <button class="loxi_button dashboard_small" type="button"
                                        @click="viewCollection(item.name)">
                                        {{ t('dashboard.database.browse') }}
                                    </button>
                                    <button v-if="item.clearable" class="loxi_button dashboard_small" type="button"
                                        :disabled="dbClearing === item.name" @click="clearCollection(item.name)">
                                        {{ dbClearing === item.name ? t('dashboard.database.clearing') : t('dashboard.database.clear') }}
                                    </button>
                                    <span v-else class="dash_db_protected">{{ t('dashboard.database.protected') }}</span>
                                </div>
                            </article>
                        </div>

                        <!-- 集合数据查看 -->
                        <div class="dash_db_viewer">
                            <div class="dash_db_viewer_head">
                                <div class="dash_db_viewer_title">
                                    {{ dbCollection ? collectionLabel(dbCollection.name) : collectionLabel(dbCollectionName) }}
                                    <span v-if="dbCollection" class="dashboard_tip">
                                        {{ t('dashboard.database.recordCount', { count: dbCollection.count }) }}
                                    </span>
                                </div>
                                <div class="dashboard_actions">
                                    <input v-if="dbCollection" v-model="dbSearch" type="text" class="dash_db_search"
                                        :placeholder="t('dashboard.database.searchPlaceholder')">
                                    <button v-if="dbCollection" class="loxi_button dashboard_small" type="button"
                                        @click="downloadCollection">
                                        {{ t('dashboard.database.download') }}
                                    </button>
                                    <button v-if="dbCollection" class="loxi_button dashboard_small" type="button"
                                        @click="closeCollection">
                                        {{ t('dashboard.database.close') }}
                                    </button>
                                </div>
                            </div>
                            <div v-if="dbCollectionLoading" class="dashboard_loading">{{ t('dashboard.database.collectionLoading') }}</div>
                            <p v-else-if="!dbCollection" class="dashboard_empty">{{ t('dashboard.database.pickTip') }}</p>
                            <p v-else-if="!dbFilteredItems.length" class="dashboard_empty">{{ t('dashboard.database.empty') }}</p>
                            <pre v-else class="dash_db_json">{{ dbJsonText }}</pre>
                        </div>
                    </template>
                </template>
            </section>

            <!-- 账号安全 -->
            <section v-else class="dashboard_panel dash_panel">
                <div class="dashboard_panel_head">
                    <div>
                        <h2 class="dashboard_panel_title">{{ t('dashboard.account.title') }}</h2>
                        <p class="dashboard_tip">{{ t('dashboard.account.desc', { username: user.username }) }}</p>
                    </div>
                </div>

                <div class="dash_account_grid">
                    <form class="dashboard_form dashboard_password_form dash_account_card" @submit.prevent="changePassword">
                        <h3 class="dash_account_title">{{ t('dashboard.account.passwordTitle') }}</h3>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.account.currentPassword') }}</span>
                            <input v-model="passwordForm.currentPassword" type="password"
                                autocomplete="current-password" :disabled="passwordBusy">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.account.newPassword') }}</span>
                            <input v-model="passwordForm.newPassword" type="password"
                                autocomplete="new-password" :disabled="passwordBusy">
                        </label>
                        <label class="dashboard_field">
                            <span>{{ t('dashboard.account.confirmPassword') }}</span>
                            <input v-model="passwordForm.confirmPassword" type="password"
                                autocomplete="new-password" :disabled="passwordBusy">
                        </label>
                        <button class="loxi_button loxi_button--primary dashboard_submit" type="submit"
                            :disabled="passwordBusy">
                            {{ passwordBusy ? t('dashboard.account.submitting') : t('dashboard.account.submit') }}
                        </button>
                    </form>

                    <!-- 双因素验证（Google Authenticator，仅用于数据库操作） -->
                    <div class="dash_account_card dash_twofa">
                        <div class="dash_twofa_head">
                            <h3 class="dash_account_title">{{ t('dashboard.security.twoFactorTitle') }}</h3>
                            <span :class="['dash_status', twoFactor.enabled ? 'is_on' : 'is_off']">
                                {{ twoFactor.enabled ? t('dashboard.security.statusOn') : t('dashboard.security.statusOff') }}
                            </span>
                        </div>
                        <p class="dashboard_tip">{{ t('dashboard.security.twoFactorDesc') }}</p>

                        <template v-if="!twoFactor.enabled">
                            <button v-if="!twoFactor.secret" class="loxi_button loxi_button--primary" type="button"
                                :disabled="twoFactor.busy" @click="setupTwoFactor">
                                {{ twoFactor.busy ? t('dashboard.security.generating') : t('dashboard.security.start') }}
                            </button>
                            <div v-else class="dash_twofa_setup">
                                <p class="dashboard_tip">{{ t('dashboard.security.scanTip') }}</p>
                                <div class="dash_twofa_body">
                                    <img v-if="twoFactor.qr" class="dash_twofa_qr" :src="twoFactor.qr"
                                        :alt="t('dashboard.security.twoFactorTitle')">
                                    <div class="dash_twofa_meta">
                                        <div class="dash_twofa_field">
                                            <span class="dash_twofa_label">{{ t('dashboard.security.secret') }}</span>
                                            <code class="dash_twofa_secret">{{ twoFactor.secret }}</code>
                                            <button class="loxi_button dashboard_small" type="button"
                                                @click="copyText(twoFactor.secret)">
                                                {{ t('dashboard.security.copySecret') }}
                                            </button>
                                        </div>
                                        <div class="dash_twofa_field">
                                            <span class="dash_twofa_label">{{ t('dashboard.security.account') }}</span>
                                            <span class="dash_twofa_value">{{ user.username }}</span>
                                        </div>
                                    </div>
                                </div>
                                <form class="dash_twofa_form" @submit.prevent="enableTwoFactor">
                                    <input v-model="twoFactor.code" class="dash_code_input" type="text"
                                        inputmode="numeric" maxlength="6" autocomplete="one-time-code"
                                        :placeholder="t('dashboard.security.codePlaceholder')" :disabled="twoFactor.busy">
                                    <button class="loxi_button loxi_button--primary" type="submit"
                                        :disabled="twoFactor.busy">
                                        {{ twoFactor.busy ? t('dashboard.security.enabling') : t('dashboard.security.enable') }}
                                    </button>
                                </form>
                            </div>
                        </template>

                        <form v-else class="dash_twofa_form" @submit.prevent="disableTwoFactor">
                            <p class="dashboard_tip">{{ t('dashboard.security.disableTip') }}</p>
                            <input v-model="twoFactor.disableCode" class="dash_code_input" type="text"
                                inputmode="numeric" maxlength="6" autocomplete="one-time-code"
                                :placeholder="t('dashboard.security.codePlaceholder')" :disabled="twoFactor.busy">
                            <button class="loxi_button" type="submit" :disabled="twoFactor.busy">
                                {{ twoFactor.busy ? t('dashboard.security.disabling') : t('dashboard.security.disable') }}
                            </button>
                        </form>
                    </div>
                </div>
            </section>
                </main>
            </div>
        </div>
    </div>
</template>

<style scoped>
.dashboard {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 100vh;
    /* 背景透明，透出站点视差背景，与全站保持一致 */
    background-color: transparent;
}

/* ===== 全屏后台外壳：侧边栏 + 主区域 ===== */
.dash_shell {
    display: flex;
    width: 100%;
    height: 100vh;
    overflow: hidden;
}

.dash_sidebar {
    display: flex;
    flex-direction: column;
    gap: 18px;
    flex-shrink: 0;
    width: 232px;
    /* 桌面端底部仅保留常规内边距，账号信息贴近侧边栏底部 */
    padding: 20px 14px 18px;
    box-sizing: border-box;
    background-color: var(--theme-color-2);
    overflow-y: auto;
}

.dash_brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 6px;
}

.dash_brand_logo {
    width: 36px;
    height: 36px;
    padding: 5px;
    box-sizing: border-box;
    object-fit: contain;
    background-color: var(--logo-background, #f3f3f3);
    border-radius: var(--border-radius);
}

.dash_brand_text {
    min-width: 0;
}

.dash_brand_name {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 14px;
    font-weight: 700;
    color: var(--text-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.dash_brand_sub {
    margin-top: 2px;
    font-size: 11px;
    color: #9a9a9a;
}

.dash_nav {
    display: flex;
    flex-direction: column;
    gap: 16px;
    flex: 1;
}

.dash_nav_group {
    display: flex;
    flex-direction: column;
    gap: 3px;
}

.dash_nav_label {
    padding: 0 10px 4px;
    font-size: 11px;
    letter-spacing: 0.08em;
    color: #a6a6a6;
}

.dash_nav_item {
    display: flex;
    align-items: center;
    width: 100%;
    padding: 9px 12px;
    font-family: inherit;
    font-size: 13px;
    text-align: left;
    color: var(--text-color);
    background-color: transparent;
    border: none;
    border-radius: var(--border-radius);
    cursor: pointer;
    transition: var(--transition-base);
}

.dash_nav_item:hover {
    color: var(--theme-color);
    background-color: var(--theme-color-3);
}

.dash_nav_item.is_active {
    color: var(--theme-color);
    background-color: var(--background-color);
}

.dash_sidebar_foot {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 6px 0;
}

.dash_user {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
}

.dash_user_avatar {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    font-size: 13px;
    font-weight: 700;
    color: #ffffff;
    background-color: var(--theme-color);
    border-radius: 50%;
}

.dash_user_text {
    min-width: 0;
}

.dash_user_name {
    font-size: 13px;
    color: var(--text-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.dash_user_role {
    font-size: 11px;
    color: #9a9a9a;
}

.dash_logout {
    padding: 8px 10px;
    font-family: inherit;
    font-size: 12px;
    text-align: left;
    color: #9a9a9a;
    background-color: transparent;
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
    cursor: pointer;
    transition: var(--transition-base);
}

.dash_logout:hover {
    color: var(--theme-color);
    border-color: var(--theme-color);
}

.dash_main {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    height: 100%;
}

.dash_topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-shrink: 0;
    padding: 16px 28px;
    background-color: var(--theme-color-2);
}

.dash_topbar_heading {
    min-width: 0;
}

.dash_topbar_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 20px;
    font-weight: 700;
    line-height: 1.3;
    color: var(--text-color);
}

.dash_topbar_sub {
    margin-top: 4px;
    font-size: 12px;
    color: #9a9a9a;
}

.dash_content {
    display: flex;
    flex-direction: column;
    gap: 16px;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    /* 底部留白：避免底部悬浮导航栏遮挡最后一块内容 */
    padding: 24px 28px 112px;
}

.dash_panel {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 22px 24px;
    background-color: var(--theme-color-2);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
}

/* ===== 总览 ===== */
.dash_stat_grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 12px;
}

.dash_stat {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    padding: 16px 18px;
    font-family: inherit;
    text-align: left;
    background-color: var(--background-color);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
    cursor: pointer;
    transition: var(--transition-base);
}

.dash_stat:hover {
    background-color: var(--theme-color-3);
}

.dash_stat_label {
    font-size: 12px;
    color: #9a9a9a;
}

.dash_stat_value {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 28px;
    font-weight: 700;
    line-height: 1.1;
    color: var(--text-color);
}

.dash_stat_sub {
    font-size: 11px;
    color: #a6a6a6;
}

.dash_system_strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 10px;
    padding: 14px 16px;
    background-color: var(--background-color);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
}

.dash_system_item {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
}

.dash_system_label {
    font-size: 11px;
    color: #9a9a9a;
}

.dash_system_value {
    font-size: 13px;
    color: var(--text-color);
    word-break: break-word;
}

.dash_system_value.is_on {
    color: #4a9a6a;
}

.dash_system_value.is_off {
    color: #9a9a9a;
}

.dash_recent_grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 12px;
}

.dash_recent_card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 14px 16px;
    background-color: var(--background-color);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
}

.dash_recent_head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}

.dash_recent_title {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-color);
}

.dash_link {
    padding: 0;
    font-family: inherit;
    font-size: 12px;
    color: var(--theme-color);
    background-color: transparent;
    border: none;
    cursor: pointer;
}

.dash_link:hover {
    text-decoration: underline;
}

.dash_recent_empty {
    padding: 6px 0;
    font-size: 12px;
    color: #9a9a9a;
}

.dash_recent_row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 4px 0;
    font-size: 12px;
    color: #7a7a7a;
}

.dash_recent_text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--text-color);
}

.dash_recent_time {
    flex-shrink: 0;
    font-size: 11px;
    color: #b0b0b0;
}

.dash_recent_tag {
    flex-shrink: 0;
    padding: 1px 8px;
    font-size: 11px;
    color: #9a9a9a;
    background-color: var(--theme-color-2);
    border-radius: 999px;
}

.dash_recent_tag.is_winner {
    color: #ffffff;
    background-color: var(--theme-color);
}

.dash_recent_prize {
    flex-shrink: 0;
    font-size: 11px;
    font-weight: 600;
    color: var(--theme-color);
}

/* ===== 数据库管理 ===== */
.dash_db_lock {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 24px;
    background-color: var(--background-color);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
}

.dash_db_lock_title {
    font-family: 'Poppins SemiBold', 'GenSenRounded-B';
    font-size: 15px;
    font-weight: 600;
    color: var(--text-color);
}

.dash_db_lock_form,
.dash_twofa_form {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}

.dash_code_input {
    box-sizing: border-box;
    width: 180px;
    padding: 10px 14px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 16px;
    letter-spacing: 0.3em;
    text-align: center;
    color: var(--text-color);
    background-color: var(--theme-color-2);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
    outline: none;
    transition: border-color 0.3s var(--ease-out);
}

.dash_code_input:focus {
    border-color: var(--theme-color);
}

.dash_db_list {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.dash_db_item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 16px;
    background-color: var(--background-color);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
}

.dash_db_info {
    min-width: 0;
}

.dash_db_name {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 14px;
    color: var(--text-color);
}

.dash_db_key {
    padding: 1px 6px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    color: var(--theme-color);
    background-color: var(--theme-color-2);
    border-radius: 6px;
}

.dash_db_actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    flex-shrink: 0;
}

.dash_db_protected {
    font-size: 11px;
    color: #9a9a9a;
}

.dash_db_viewer {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 16px;
    background-color: var(--background-color);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
}

.dash_db_viewer_head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
}

.dash_db_viewer_title {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 13px;
    font-weight: 600;
    color: var(--text-color);
}

.dash_db_viewer_title .dashboard_tip {
    margin-top: 0;
    font-weight: 400;
}

.dash_db_search {
    box-sizing: border-box;
    width: 200px;
    padding: 6px 10px;
    font-family: inherit;
    font-size: 12px;
    color: var(--text-color);
    background-color: var(--theme-color-2);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
    outline: none;
    transition: border-color 0.3s var(--ease-out);
}

.dash_db_search:focus {
    border-color: var(--theme-color);
}

.dash_db_json {
    margin: 0;
    padding: 12px 14px;
    max-height: 420px;
    overflow: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    line-height: 1.6;
    color: var(--text-color);
    background-color: var(--theme-color-2);
    border-radius: var(--border-radius);
    white-space: pre;
}

/* ===== 账号安全与双因素验证 ===== */
.dash_account_grid {
    display: grid;
    grid-template-columns: minmax(0, 320px) minmax(0, 1fr);
    gap: 16px;
    align-items: start;
}

.dash_account_card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 18px 20px;
    background-color: var(--background-color);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
}

.dashboard_form.dash_account_card {
    margin-top: 0;
}

.dash_account_title {
    font-family: 'Poppins SemiBold', 'GenSenRounded-B';
    font-size: 14px;
    font-weight: 600;
    color: var(--text-color);
}

.dash_twofa_head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
}

.dash_status {
    padding: 2px 10px;
    font-size: 11px;
    border-radius: 999px;
}

.dash_status.is_on {
    color: #ffffff;
    background-color: #4a9a6a;
}

.dash_status.is_off {
    color: #9a9a9a;
    background-color: var(--theme-color-2);
}

.dash_twofa .dashboard_tip {
    margin-top: 0;
}

.dash_twofa_setup {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.dash_twofa_body {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    flex-wrap: wrap;
}

.dash_twofa_qr {
    width: 176px;
    height: 176px;
    padding: 6px;
    box-sizing: border-box;
    background-color: #ffffff;
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
}

.dash_twofa_meta {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
}

.dash_twofa_field {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
}

.dash_twofa_label {
    font-size: 11px;
    color: #9a9a9a;
}

.dash_twofa_secret {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
    letter-spacing: 0.08em;
    color: var(--text-color);
    word-break: break-all;
}

.dash_twofa_value {
    font-size: 13px;
    color: var(--text-color);
}

.dashboard_card {
    padding: 18px 20px;
    background-color: var(--theme-color-2);
    border-radius: var(--border-radius);
}

.dashboard_loading {
    padding: 26px 4px;
    font-size: 13px;
    color: #9a9a9a;
    text-align: center;
}

/* ===== 登录：元素直接内嵌在页面中，整体居中，不使用卡片 ===== */
.dashboard_login {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: calc(100vh - 200px);
    padding: 48px 0 80px;
}

.dashboard_login_inner {
    width: min(360px, 100%);
    text-align: center;
}

.dashboard_login_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: clamp(28px, 4vw + 10px, 40px);
    font-weight: 700;
    line-height: 1.2;
    color: var(--text-color);
}

.dashboard_login_tip {
    margin-top: 10px;
    font-size: 13px;
    line-height: 1.7;
    color: #7a7a7a;
}

.dashboard_login_form {
    margin-top: 28px;
    gap: 14px;
    text-align: left;
}

.dashboard_login_submit {
    align-self: stretch;
    justify-content: center;
    width: 100%;
    margin-top: 6px;
}

.dashboard_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 24px;
    font-weight: 700;
    line-height: 1.3;
    color: var(--text-color);
}

.dashboard_tip {
    margin-top: 6px;
    font-size: 13px;
    line-height: 1.7;
    color: #7a7a7a;
}

.dashboard_back {
    display: inline-block;
    margin-top: 22px;
    font-size: 13px;
    color: var(--theme-color);
    text-decoration: none;
}

.dashboard_back:hover {
    text-decoration: underline;
}

.dashboard_head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
}

.dashboard_head_info {
    min-width: 0;
}

.dashboard_actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}

.dashboard_actions_end {
    justify-content: flex-end;
}

.dashboard_actions .loxi_button {
    padding: 7px 14px;
    font-size: 12px;
}

.dashboard_tabs {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    padding: 8px;
}

.dashboard_tab {
    padding: 8px 14px;
    font-family: inherit;
    font-size: 13px;
    color: var(--text-color);
    background-color: transparent;
    border: none;
    border-radius: 8px;
    cursor: pointer;
    transition: var(--transition-base);
}

.dashboard_tab:hover {
    color: var(--theme-color);
    background-color: var(--theme-color-3);
}

.dashboard_tab.is_active {
    color: var(--theme-color);
    background-color: var(--background-color);
}

.dashboard_panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.dashboard_panel_head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
}

.dashboard_panel_title {
    font-family: 'Poppins SemiBold', 'GenSenRounded-B';
    font-size: 16px;
    font-weight: 600;
    color: var(--text-color);
}

.dashboard_markdown {
    width: 100%;
    min-height: 260px;
    padding: 12px 14px;
    font-family: 'MonaspaceKryptonVarVF', monospace;
    font-size: 12px;
    line-height: 1.65;
    color: var(--text-color);
    background-color: var(--background-color);
    border: 1px solid transparent;
    border-radius: var(--border-radius);
    outline: none;
    resize: vertical;
    transition: border-color 0.3s var(--ease-out);
}

.dashboard_markdown:focus {
    border-color: var(--theme-color);
}

/* ===== 表单与文章管理 ===== */
.dashboard_form {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 18px;
}

.dashboard_login_form {
    margin-top: 28px;
}

.dashboard_grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
}

.dashboard_field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
}

.dashboard_field > span {
    font-size: 12px;
    color: #9a9a9a;
}

.dashboard_field input,
.dashboard_field textarea,
.dashboard_field select {
    box-sizing: border-box;
    width: 100%;
    padding: 9px 12px;
    font-family: inherit;
    font-size: 13px;
    line-height: 1.5;
    color: var(--text-color);
    background-color: var(--background-color);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
    outline: none;
    transition: border-color 0.3s var(--ease-out);
}

.dashboard_field select {
    cursor: pointer;
}

.dashboard_field input:focus,
.dashboard_field textarea:focus,
.dashboard_field select:focus {
    border-color: var(--theme-color);
}

.dashboard_field input:disabled,
.dashboard_field select:disabled {
    color: #9a9a9a;
    cursor: not-allowed;
}

.dashboard_field textarea {
    resize: vertical;
}

.dashboard_check {
    display: flex;
    align-items: center;
    gap: 8px;
    align-self: end;
    padding-bottom: 8px;
    font-size: 13px;
    color: var(--text-color);
    cursor: pointer;
}

.dashboard_check input {
    width: 16px;
    height: 16px;
    accent-color: var(--theme-color);
}

.dashboard_submit {
    align-self: flex-start;
    margin-top: 4px;
}

.dashboard_post_editor {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    background-color: var(--background-color);
    border-radius: var(--border-radius);
}

.dashboard_editor_title {
    font-family: 'Poppins SemiBold', 'GenSenRounded-B';
    font-size: 14px;
    color: var(--text-color);
}

.dashboard_post_list {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.dashboard_post_item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 14px;
    background-color: var(--background-color);
    border-radius: var(--border-radius);
}

.dashboard_post_info {
    min-width: 0;
}

.dashboard_post_title {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 14px;
    line-height: 1.5;
    color: var(--text-color);
}

.dashboard_post_meta {
    margin-top: 4px;
    font-size: 12px;
    color: #9a9a9a;
    word-break: break-all;
}

.dashboard_badge {
    padding: 2px 8px;
    font-size: 11px;
    color: #9a9a9a;
    background-color: var(--theme-color-2);
    border-radius: 999px;
}

.dashboard_post_actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
}

.dashboard_small {
    padding: 5px 12px;
    font-size: 12px;
}

.dashboard_email_type_tabs {
    flex-wrap: wrap;
}

/* ===== 友链管理 ===== */
.dashboard_friend_application {
    align-items: flex-start;
}

.dashboard_friend_mail_tip {
    color: var(--theme-color);
}

.dashboard_badge.is_approved {
    color: var(--theme-color);
    background-color: color-mix(in srgb, var(--theme-color) 14%, transparent);
}

.dashboard_badge.is_rejected {
    color: #b04a4a;
    background-color: color-mix(in srgb, #b04a4a 12%, transparent);
}

.dashboard_friend_message {
    margin: 8px 0 0;
    padding: 8px 10px;
    font-size: 12px;
    line-height: 1.7;
    color: #7a7a7a;
    background-color: var(--theme-color-2);
    border-radius: var(--border-radius);
    white-space: pre-wrap;
    word-break: break-word;
}

.dashboard_friend_reason {
    margin: 8px 0 0;
    font-size: 12px;
    line-height: 1.7;
    color: #b04a4a;
}

.dashboard_friend_reject_box {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 10px;
    padding: 10px 12px;
    background-color: var(--theme-color-2);
    border-radius: var(--border-radius);
}

/* ===== 签名令牌管理 ===== */
.dashboard_token_create {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
    border-radius: var(--border-radius);
    background-color: var(--background-color);
}

/* 正在编辑已有条目（如友链）：用配色变量区分表单状态 */
.dashboard_token_create.is_editing {
    background-color: var(--theme-color-3);
}

.dashboard_token_value {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
}

.dashboard_token_code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
    color: var(--text-color);
    letter-spacing: 0.02em;
}

.dashboard_token_meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin-top: 4px;
}

.dashboard_rss_error {
    color: #c05a5a;
}

/* ===== 活动抽奖参与记录（参与邮箱 / 中奖名单） ===== */
.dashboard_campaign_item {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
}

.dashboard_campaign_row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
}

.dashboard_lottery {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.dashboard_lottery_toggle {
    display: flex;
}

.dashboard_lottery_body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 10px 12px;
    background-color: var(--theme-color-2);
    border-radius: var(--border-radius);
}

.dashboard_lottery_section {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.dashboard_lottery_subtitle {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-color);
}

.dashboard_lottery_row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 10px;
    font-size: 12px;
    line-height: 1.6;
    color: #9a9a9a;
}

.dashboard_lottery_email {
    color: var(--text-color);
    word-break: break-all;
}

.dashboard_lottery_row.is_winner .dashboard_lottery_email {
    font-weight: 600;
}

.dashboard_lottery_tag {
    padding: 1px 8px;
    font-size: 11px;
    color: #ffffff;
    background-color: var(--theme-color);
    border-radius: 999px;
}

.dashboard_lottery_status {
    font-size: 11px;
    color: #9a9a9a;
}

.dashboard_lottery_row.is_winner .dashboard_lottery_status {
    font-weight: 600;
    color: var(--theme-color);
}

.dashboard_lottery_prize {
    font-size: 12px;
    font-weight: 600;
    color: var(--theme-color);
}

.dashboard_lottery_mail {
    font-size: 11px;
    color: #9a9a9a;
}

.dashboard_lottery_time {
    margin-left: auto;
    font-size: 11px;
    color: #b5b5b5;
}

.dashboard_campaign_select {
    box-sizing: border-box;
    max-width: 150px;
    height: 30px;
    padding: 0 8px;
    font-family: inherit;
    font-size: 12px;
    color: var(--text-color);
    background-color: var(--background-color);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
    outline: none;
    cursor: pointer;
    transition: border-color 0.3s var(--ease-out);
}

.dashboard_campaign_select:focus {
    border-color: var(--theme-color);
}

/* ===== 邮件模板 ===== */
.dashboard_email_placeholders {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: 0;
}

.dashboard_email_ph {
    padding: 1px 6px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    color: var(--theme-color);
    background-color: var(--background-color);
    border-radius: 6px;
}

.dashboard_email_body {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.dashboard_field .dashboard_email_html {
    min-height: 180px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    line-height: 1.6;
}

.dashboard_email_preview_head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
}

.dashboard_email_preview_title {
    font-size: 12px;
    color: #9a9a9a;
}

.dashboard_email_preview {
    width: 100%;
    height: 480px;
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
    background-color: #ffffff;
}

/* ===== 活动抽奖：奖品与概率 ===== */
.dashboard_prize_list {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.dashboard_prize_row {
    display: flex;
    align-items: center;
    gap: 8px;
}

.dashboard_prize_row .dashboard_prize_name {
    flex: 1;
    min-width: 0;
    width: auto;
}

.dashboard_prize_row .dashboard_prize_prob {
    width: 100px;
    flex-shrink: 0;
}

.dashboard_prize_unit {
    font-size: 12px;
    color: #9a9a9a;
}

.dashboard_prize_footer {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
}

.dashboard_prize_footer .dashboard_tip {
    margin-top: 0;
}

/* ===== 访客签名管理 ===== */
.dashboard_signature_info {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
}

.dashboard_signature_art {
    flex-shrink: 0;
    width: 120px;
    height: 48px;
    padding: 6px;
    box-sizing: border-box;
    background-color: var(--theme-color-2);
    border-radius: var(--border-radius);
}

.dashboard_signature_art :deep(svg) {
    display: block;
    width: 100%;
    height: 100%;
}

.dashboard_file_input {
    display: none;
}

.dashboard_empty {
    padding: 18px 0;
    font-size: 13px;
    color: #9a9a9a;
    text-align: center;
}

.dashboard_password_form {
    max-width: 420px;
}

/* ===== 活动海报预览 ===== */
.dashboard_poster_mask {
    position: fixed;
    inset: 0;
    z-index: 1200;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background-color: rgba(0, 0, 0, 0.45);
}

.dashboard_poster_dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(520px, 100%);
    max-height: calc(100vh - 40px);
    padding: 16px;
    background-color: var(--background-color);
    border-radius: var(--border-radius);
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.18);
}

.dashboard_poster_head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
}

.dashboard_poster_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 15px;
    font-weight: 700;
    color: var(--text-color);
}

.dashboard_poster_img {
    display: block;
    width: 100%;
    height: auto;
    max-height: calc(100vh - 190px);
    object-fit: contain;
    background-color: #f4f1eb;
    border-radius: var(--border-radius);
}

.dashboard_poster_actions {
    display: flex;
    justify-content: flex-end;
}

@media screen and (max-width: 1080px) {
    .dash_account_grid {
        grid-template-columns: 1fr;
    }
}

/* 平板 / 手机：侧栏折叠为顶部区域，导航横向滑动，内容随页面滚动 */
@media screen and (max-width: 900px) {
    .dash_shell {
        flex-direction: column;
        height: auto;
        min-height: 100vh;
        overflow: visible;
    }

    .dash_sidebar {
        width: 100%;
        flex-direction: column;
        align-items: stretch;
        gap: 10px;
        padding: 12px 12px 10px;
        overflow: visible;
    }

    .dash_brand {
        padding: 0 4px;
    }

    .dash_nav {
        flex-direction: row;
        flex-wrap: nowrap;
        gap: 6px;
        width: 100%;
        padding-bottom: 2px;
        overflow-x: auto;
        scrollbar-width: none;
        -webkit-overflow-scrolling: touch;
    }

    .dash_nav::-webkit-scrollbar {
        display: none;
    }

    .dash_nav_group {
        flex-direction: row;
        flex-wrap: nowrap;
        align-items: center;
        flex-shrink: 0;
        gap: 6px;
    }

    .dash_nav_label {
        display: none;
    }

    .dash_nav_item {
        width: auto;
        flex-shrink: 0;
        padding: 8px 12px;
        white-space: nowrap;
    }

    .dash_sidebar_foot {
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 4px 2px 0;
    }

    .dash_logout {
        flex-shrink: 0;
        padding: 7px 12px;
    }

    .dash_main {
        height: auto;
    }

    .dash_topbar {
        flex-wrap: wrap;
        align-items: flex-start;
        gap: 10px;
        padding: 12px 14px;
    }

    .dash_topbar_title {
        font-size: 17px;
    }

    .dash_topbar .dashboard_actions {
        width: 100%;
    }

    .dash_content {
        overflow: visible;
        /* 底部避开悬浮导航栏 */
        padding: 14px 12px 112px;
        gap: 12px;
    }

    .dash_panel {
        padding: 14px;
        gap: 12px;
    }

    .dash_recent_grid {
        grid-template-columns: 1fr;
    }

    .dash_system_strip {
        padding: 12px;
    }

    .dash_db_viewer_head {
        align-items: flex-start;
    }

    .dash_db_viewer_head .dashboard_actions {
        width: 100%;
    }

    .dash_db_search {
        flex: 1;
        width: auto;
        min-width: 0;
    }

    .dash_db_json {
        max-height: 320px;
    }

    .dash_code_input {
        flex: 1;
        width: auto;
        min-width: 0;
    }

    .dash_twofa_body {
        flex-direction: column;
        align-items: flex-start;
    }
}

/* 手机：紧凑间距与双列统计卡 */
@media screen and (max-width: 640px) {
    .dashboard_card {
        padding: 16px;
    }

    .dashboard_grid {
        grid-template-columns: 1fr;
    }

    .dashboard_post_item {
        align-items: flex-start;
        flex-direction: column;
        gap: 10px;
    }

    .dashboard_campaign_row {
        align-items: flex-start;
        flex-direction: column;
        gap: 10px;
    }

    .dashboard_lottery_time {
        margin-left: 0;
    }

    .dash_panel {
        padding: 12px;
    }

    .dashboard_panel_head {
        gap: 10px;
    }

    .dash_stat_grid {
        grid-template-columns: repeat(auto-fit, minmax(136px, 1fr));
        gap: 10px;
    }

    .dash_stat {
        padding: 12px 14px;
    }

    .dash_stat_value {
        font-size: 22px;
    }

    .dash_db_item {
        align-items: flex-start;
        flex-direction: column;
        gap: 10px;
    }

    .dash_db_actions {
        width: 100%;
    }

    .dash_db_lock {
        padding: 16px;
    }

    .dash_account_card {
        padding: 14px;
    }

    .dash_twofa_qr {
        align-self: center;
    }

    .dash_user_role {
        display: none;
    }
}
</style>
