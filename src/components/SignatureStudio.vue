<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { showNotice } from '@/utils/notice'
import { useSignatures } from '@/composables/useSignatures'

/**
 * 手写签名画板（吸附在导航栏上方）：
 * - 鼠标 / 触摸 / 触控笔绘制，支持撤销、清除；
 * - 画板下方依次为留言、签名令牌与提交按钮；
 * - 草稿只保存在浏览器本地存储（实时），不会上传到云端数据库，刷新后自动恢复；
 * - 提交前校验令牌，提交成功后展示所属活动的奖励（链接 / 兑换码 / 说明）并即时更新签名墙；
 * - 活动开启抽奖时，成功视图可填写邮箱参加抽奖一次，结果由后端邮件通知并在此展示。
 */
const emit = defineEmits(['close'])
const { t, locale } = useI18n()
const { submitSignature, verifySignatureToken, joinSignatureLottery } = useSignatures()

const LOGICAL_WIDTH = 600
const LOGICAL_HEIGHT = 240
const STROKE_WIDTH = 4
const STROKE_COLOR = '#474440'
const MAX_MESSAGE_LENGTH = 200
const DRAFT_KEY = 'tian:signature-draft'
// 提交成功后未填写抽奖邮箱的记录（15 分钟内可恢复，误关闭窗口不丢失）
const PENDING_KEY = 'tian:signature-pending'
const LOTTERY_WINDOW_FALLBACK_MS = 15 * 60 * 1000

const canvasEl = ref(null)
const strokes = ref([])
const message = ref('')
const token = ref('')
const submitting = ref(false)
const drawing = ref(false)
const draftNote = ref('')
const tokenHint = ref({ state: 'idle', reason: '', remainingUses: null, campaignName: '' })
// 提交成功后的奖励视图：submitted 为 true 时面板切换为成功 / 奖励展示
const submitted = ref(false)
const rewardResult = ref(null)
const rewardCopied = ref(false)
let rewardCopyTimer = null
// 活动抽奖：提交成功后凭签名 ID + 邮箱参加一次
const submittedSignatureId = ref('')
const lotteryEmail = ref('')
const lotteryBusy = ref(false)
const lotteryResult = ref(null)
// 服务端返回抽奖已结束（名额发完或到期）时前端同步收起表单
const lotteryClosedByServer = ref(false)
// 抽奖参与时限：提交成功后 15 分钟内需填写邮箱，倒计时结束视为放弃资格
const lotteryDeadline = ref(0)
const clockNow = ref(Date.now())
let lotteryTimer = null

const hasInk = computed(() =>
    strokes.value.some((stroke) => Array.isArray(stroke) && stroke.length > 0)
)

// 抽奖奖品摘要，例如「定制明信片 10% / 贴纸 5%」
const lotteryPrizeList = computed(() => {
    const prizes =
        rewardResult.value && rewardResult.value.lottery && Array.isArray(rewardResult.value.lottery.prizes)
            ? rewardResult.value.lottery.prizes
            : []
    return prizes.map((prize) => `${prize.name} ${prize.probability}%`).join(' / ')
})

// 未中奖概率 = 100 - 所有奖品概率之和（优先后端返回值）
const lotteryNoWinProbability = computed(() => {
    const lottery = rewardResult.value && rewardResult.value.lottery
    if (!lottery) return 0
    if (Number.isFinite(Number(lottery.noWinProbability))) {
        return Math.max(0, Math.round(Number(lottery.noWinProbability) * 100) / 100)
    }
    const prizes = Array.isArray(lottery.prizes) ? lottery.prizes : []
    const total = prizes.reduce((sum, prize) => sum + (Number(prize.probability) || 0), 0)
    return Math.max(0, Math.round((100 - total) * 100) / 100)
})

// 抽奖剩余中奖名额（后台配置中奖人数上限后由后端返回）
const lotteryRemainingWinners = computed(() => {
    const lottery = rewardResult.value && rewardResult.value.lottery
    if (!lottery || lottery.remainingWinners === null || lottery.remainingWinners === undefined) return null
    const value = Number(lottery.remainingWinners)
    return Number.isFinite(value) ? Math.max(0, value) : null
})

// 抽奖截止时间（后台配置持续时间后由后端计算）
const lotteryEndsAtText = computed(() => {
    const endsAt = rewardResult.value && rewardResult.value.lottery && rewardResult.value.lottery.endsAt
    if (!endsAt) return ''
    const date = new Date(endsAt)
    if (Number.isNaN(date.getTime())) return ''
    const tag = locale.value === 'tc' ? 'zh-TW' : locale.value === 'en' ? 'en-US' : 'zh-CN'
    try {
        return new Intl.DateTimeFormat(tag, {
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        }).format(date)
    } catch {
        return date.toLocaleString()
    }
})

// 当前奖励是否包含开启中的抽奖
const hasLottery = computed(() =>
    Boolean(rewardResult.value && rewardResult.value.lottery && rewardResult.value.lottery.enabled)
)

// 延迟开奖提示：达到人数自动开奖 / 到时间自动开奖
const lotteryDrawModeText = computed(() => {
    const lottery = rewardResult.value && rewardResult.value.lottery
    if (!lottery) return ''
    if (lottery.drawMode === 'count' && Number(lottery.drawCount) > 0) {
        return t('signature.studio.lotteryDrawCountHint', { count: lottery.drawCount })
    }
    if (lottery.drawMode === 'time') return t('signature.studio.lotteryDrawTimeHint')
    return ''
})

// 剩余参与时间（毫秒）
const lotteryRemainingMs = computed(() => {
    if (!hasLottery.value || !lotteryDeadline.value) return null
    return Math.max(0, lotteryDeadline.value - clockNow.value)
})

// 倒计时结束：视为放弃活动资格
const lotteryForfeit = computed(
    () => hasLottery.value && lotteryDeadline.value > 0 && lotteryRemainingMs.value === 0
)

// 倒计时文本 mm:ss
const lotteryCountdownText = computed(() => {
    const total = Math.ceil((lotteryRemainingMs.value || 0) / 1000)
    const minutes = String(Math.floor(total / 60)).padStart(2, '0')
    const seconds = String(total % 60).padStart(2, '0')
    return `${minutes}:${seconds}`
})

// 抽奖已结束：到达截止时间、名额发完或参与时限已过，不再展示邮箱表单
const lotteryClosed = computed(() => {
    if (lotteryClosedByServer.value || lotteryForfeit.value) return true
    const lottery = rewardResult.value && rewardResult.value.lottery
    if (!lottery) return false
    if (lottery.ended) return true
    return lotteryRemainingWinners.value !== null && lotteryRemainingWinners.value <= 0
})

const sectionTitle = computed(() => t('title.signatures'))

const tokenHintText = computed(() => {
    const hint = tokenHint.value
    if (hint.state === 'loading') return t('signature.studio.tokenChecking')
    if (hint.state === 'valid') {
        const uses =
            hint.remainingUses === null
                ? t('signature.studio.tokenUnlimited')
                : t('signature.studio.tokenRemaining', { count: hint.remainingUses })
        const parts = [`${t('signature.studio.tokenValid')} · ${uses}`]
        if (hint.campaignName) {
            parts.push(t('signature.studio.tokenBoundCampaign', { name: hint.campaignName }))
        }
        return parts.join(' · ')
    }
    if (hint.state === 'invalid') {
        return reasonText(hint.reason) || t('signature.studio.msgTokenInvalid')
    }
    return ''
})

function reasonText(reason) {
    const map = {
        token_required: 'signature.studio.msgNeedToken',
        token_invalid: 'signature.studio.msgTokenInvalid',
        token_mismatch: 'signature.studio.msgTokenInvalid',
        token_revoked: 'signature.studio.msgTokenRevoked',
        token_expired: 'signature.studio.msgTokenExpired',
        token_used_up: 'signature.studio.msgTokenUsedUp',
        message_required: 'signature.studio.msgNeedMessage',
        message_too_long: 'signature.studio.msgMessageTooLong',
        svg_required: 'signature.studio.msgNeedSignature',
        svg_invalid: 'signature.studio.msgSignatureInvalid',
        svg_too_large: 'signature.studio.msgSignatureTooLarge',
    }
    const key = map[reason]
    return key ? t(key, { max: MAX_MESSAGE_LENGTH }) : ''
}

function notify(text, tone = 'error') {
    showNotice(text, { tone, section: sectionTitle.value })
}

/* ===== 路径数据（画布与 SVG 共用同一套平滑曲线） ===== */
function strokePathData(points) {
    if (!points || !points.length) return ''
    const first = points[0]
    if (points.length === 1) {
        return `M ${first.x.toFixed(1)} ${first.y.toFixed(1)} L ${(first.x + 0.01).toFixed(2)} ${(first.y + 0.01).toFixed(2)}`
    }
    let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`
    for (let index = 1; index < points.length - 1; index += 1) {
        const current = points[index]
        const next = points[index + 1]
        const midX = (current.x + next.x) / 2
        const midY = (current.y + next.y) / 2
        d += ` Q ${current.x.toFixed(1)} ${current.y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`
    }
    const last = points[points.length - 1]
    d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`
    return d
}

function buildSvg() {
    const paths = strokes.value
        .filter((stroke) => stroke && stroke.length)
        .map(
            (stroke) =>
                `<path d="${strokePathData(stroke)}" fill="none" stroke="${STROKE_COLOR}" stroke-width="${STROKE_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>`
        )
        .join('')
    if (!paths) return ''
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LOGICAL_WIDTH} ${LOGICAL_HEIGHT}" width="${LOGICAL_WIDTH}" height="${LOGICAL_HEIGHT}">${paths}</svg>`
}

/* ===== 画布绘制 ===== */
let drawFrame = null
let activeStroke = null

function drawCanvas() {
    const canvas = canvasEl.value
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (!canvas.width || !canvas.height) return
    ctx.setTransform(
        canvas.width / LOGICAL_WIDTH,
        0,
        0,
        canvas.height / LOGICAL_HEIGHT,
        0,
        0
    )
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = STROKE_COLOR
    ctx.lineWidth = STROKE_WIDTH
    strokes.value.forEach((points) => {
        if (!points || !points.length) return
        ctx.beginPath()
        ctx.moveTo(points[0].x, points[0].y)
        if (points.length === 1) {
            ctx.lineTo(points[0].x + 0.01, points[0].y + 0.01)
        } else {
            for (let index = 1; index < points.length - 1; index += 1) {
                const current = points[index]
                const next = points[index + 1]
                ctx.quadraticCurveTo(
                    current.x,
                    current.y,
                    (current.x + next.x) / 2,
                    (current.y + next.y) / 2
                )
            }
            const last = points[points.length - 1]
            ctx.lineTo(last.x, last.y)
        }
        ctx.stroke()
    })
}

function scheduleDraw() {
    if (drawFrame !== null) return
    drawFrame = requestAnimationFrame(() => {
        drawFrame = null
        drawCanvas()
    })
}

function resizeCanvas() {
    const canvas = canvasEl.value
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.max(1, Math.round(rect.width * dpr))
    const height = Math.max(1, Math.round(rect.height * dpr))
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
    }
    drawCanvas()
}

function pointerPoint(event) {
    const canvas = canvasEl.value
    const rect = canvas.getBoundingClientRect()
    const x = rect.width ? ((event.clientX - rect.left) / rect.width) * LOGICAL_WIDTH : 0
    const y = rect.height ? ((event.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT : 0
    return {
        x: Math.round(Math.min(LOGICAL_WIDTH, Math.max(0, x)) * 100) / 100,
        y: Math.round(Math.min(LOGICAL_HEIGHT, Math.max(0, y)) * 100) / 100,
    }
}

function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (!canvasEl.value || submitting.value) return
    event.preventDefault()
    draftNote.value = ''
    try {
        canvasEl.value.setPointerCapture(event.pointerId)
    } catch {
        // 忽略不支持指针捕获的环境
    }
    drawing.value = true
    strokes.value.push([pointerPoint(event)])
    activeStroke = strokes.value[strokes.value.length - 1]
    scheduleDraw()
}

function onPointerMove(event) {
    if (!drawing.value || !activeStroke) return
    event.preventDefault()
    const point = pointerPoint(event)
    const last = activeStroke[activeStroke.length - 1]
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < 0.8) return
    activeStroke.push(point)
    scheduleDraw()
}

function onPointerUp(event) {
    if (!drawing.value) return
    drawing.value = false
    activeStroke = null
    try {
        canvasEl.value?.releasePointerCapture?.(event.pointerId)
    } catch {
        // 忽略
    }
    scheduleDraw()
    writeLocalDraft()
}

function undo() {
    if (!strokes.value.length) return
    strokes.value = strokes.value.slice(0, -1)
    scheduleDraw()
    writeLocalDraft()
}

function clearInk() {
    if (!strokes.value.length) return
    strokes.value = []
    scheduleDraw()
    writeLocalDraft()
}

/* ===== 草稿：仅保存在浏览器本地，不上传云端 ===== */
function normalizeStrokes(value) {
    if (!Array.isArray(value)) return []
    const result = []
    for (const stroke of value) {
        if (!Array.isArray(stroke)) continue
        const points = []
        for (const point of stroke) {
            const x = Number(point && point.x)
            const y = Number(point && point.y)
            if (!Number.isFinite(x) || !Number.isFinite(y)) continue
            points.push({
                x: Math.min(LOGICAL_WIDTH, Math.max(0, x)),
                y: Math.min(LOGICAL_HEIGHT, Math.max(0, y)),
            })
        }
        if (points.length) result.push(points)
    }
    return result
}

function hasContent() {
    return hasInk.value || message.value.trim() !== '' || token.value.trim() !== ''
}

function readLocalDraft() {
    try {
        const raw = localStorage.getItem(DRAFT_KEY)
        if (!raw) return null
        const data = JSON.parse(raw)
        return data && typeof data === 'object' ? data : null
    } catch {
        return null
    }
}

function writeLocalDraft() {
    if (typeof localStorage === 'undefined') return
    try {
        if (!hasContent()) {
            localStorage.removeItem(DRAFT_KEY)
            return
        }
        localStorage.setItem(
            DRAFT_KEY,
            JSON.stringify({
                strokes: strokes.value,
                message: message.value,
                token: token.value,
                updatedAt: Date.now(),
            })
        )
    } catch {
        // 隐私模式等存储失败时忽略
    }
}

/* ===== 提交后待填写邮箱状态（15 分钟内保留，误关闭窗口可恢复） ===== */
function deadlineOfReward(reward, fallbackAt) {
    const raw = reward && reward.lottery && reward.lottery.joinDeadline
    const parsed = Date.parse(raw || '')
    if (Number.isFinite(parsed)) return parsed
    const base = Number(fallbackAt)
    return (Number.isFinite(base) ? base : Date.now()) + LOTTERY_WINDOW_FALLBACK_MS
}

function readPending() {
    try {
        const raw = localStorage.getItem(PENDING_KEY)
        if (!raw) return null
        const data = JSON.parse(raw)
        return data && typeof data === 'object' ? data : null
    } catch {
        return null
    }
}

function clearPending() {
    try {
        localStorage.removeItem(PENDING_KEY)
    } catch {
        // 忽略
    }
}

function savePending() {
    const lottery = rewardResult.value && rewardResult.value.lottery
    if (
        typeof localStorage === 'undefined' ||
        !submitted.value ||
        !hasLottery.value ||
        (lottery && lottery.ended) ||
        lotteryResult.value ||
        lotteryForfeit.value ||
        lotteryClosedByServer.value ||
        !submittedSignatureId.value
    ) {
        clearPending()
        return
    }
    try {
        localStorage.setItem(
            PENDING_KEY,
            JSON.stringify({
                signatureId: submittedSignatureId.value,
                reward: rewardResult.value,
                email: lotteryEmail.value,
                deadline: lotteryDeadline.value || deadlineOfReward(rewardResult.value, Date.now()),
                updatedAt: Date.now(),
            })
        )
    } catch {
        // 隐私模式等存储失败时忽略
    }
}

function stopLotteryTimer() {
    if (lotteryTimer) {
        clearInterval(lotteryTimer)
        lotteryTimer = null
    }
}

function startLotteryTimer() {
    stopLotteryTimer()
    clockNow.value = Date.now()
    if (!hasLottery.value || !lotteryDeadline.value || lotteryClosed.value) return
    lotteryTimer = setInterval(() => {
        clockNow.value = Date.now()
        if (lotteryForfeit.value) {
            stopLotteryTimer()
            clearPending()
        }
    }, 500)
}

/* ===== 令牌校验 ===== */
let verifySeq = 0
let tokenTimer = null

async function verifyToken() {
    const value = token.value.trim()
    const seq = ++verifySeq
    if (!value) {
        tokenHint.value = { state: 'idle', reason: '', remainingUses: null, campaignName: '' }
        return
    }
    tokenHint.value = { state: 'loading', reason: '', remainingUses: null, campaignName: '' }
    try {
        const result = await verifySignatureToken(value)
        if (seq !== verifySeq) return
        if (result && result.valid) {
            tokenHint.value = {
                state: 'valid',
                reason: '',
                remainingUses: result.remainingUses ?? null,
                campaignName: (result.campaign && result.campaign.name) || '',
            }
        } else {
            tokenHint.value = {
                state: 'invalid',
                reason: (result && result.reason) || 'token_invalid',
                remainingUses: null,
                campaignName: '',
            }
        }
    } catch {
        if (seq !== verifySeq) return
        tokenHint.value = { state: 'idle', reason: '', remainingUses: null, campaignName: '' }
    }
}

watch(token, (value) => {
    tokenHint.value = { state: 'idle', reason: '', remainingUses: null, campaignName: '' }
    verifySeq += 1
    if (tokenTimer) clearTimeout(tokenTimer)
    if (!String(value || '').trim()) return
    tokenTimer = setTimeout(() => {
        verifyToken()
    }, 700)
    writeLocalDraft()
})

watch(message, () => {
    writeLocalDraft()
})

watch(lotteryEmail, () => {
    if (submitted.value && hasLottery.value && !lotteryResult.value && !lotteryForfeit.value) {
        savePending()
    }
})

/* ===== 提交 ===== */
function resetDraftState() {
    strokes.value = []
    message.value = ''
    token.value = ''
    tokenHint.value = { state: 'idle', reason: '', remainingUses: null, campaignName: '' }
    draftNote.value = ''
    scheduleDraw()
}

async function submit() {
    if (submitting.value) return
    const svg = buildSvg()
    if (!svg) {
        notify(t('signature.studio.msgNeedSignature'))
        return
    }
    const messageText = message.value.trim()
    if (!messageText) {
        notify(t('signature.studio.msgNeedMessage'))
        return
    }
    if (messageText.length > MAX_MESSAGE_LENGTH) {
        notify(t('signature.studio.msgMessageTooLong', { max: MAX_MESSAGE_LENGTH }))
        return
    }
    const tokenValue = token.value.trim()
    if (!tokenValue) {
        notify(t('signature.studio.msgNeedToken'))
        return
    }
    submitting.value = true
    try {
        const result = await submitSignature({
            token: tokenValue,
            message: messageText,
            svg,
        })
        try {
            localStorage.removeItem(DRAFT_KEY)
        } catch {
            // 忽略
        }
        resetDraftState()
        // 提交成功：切换到成功视图，若令牌分配了活动则展示奖励（含抽奖）
        submittedSignatureId.value = (result && result.signature && result.signature.id) || ''
        rewardResult.value = result && result.reward ? result.reward : null
        rewardCopied.value = false
        lotteryEmail.value = ''
        lotteryBusy.value = false
        lotteryResult.value = null
        lotteryClosedByServer.value = false
        lotteryDeadline.value = 0
        submitted.value = true
        if (hasLottery.value) {
            const submittedAt = result && result.signature && result.signature.createdAt
                ? Date.parse(result.signature.createdAt)
                : Date.now()
            lotteryDeadline.value = deadlineOfReward(rewardResult.value, submittedAt)
            savePending()
            startLotteryTimer()
        } else {
            clearPending()
            stopLotteryTimer()
        }
    } catch (error) {
        const reason = error && error.reason ? error.reason : ''
        if (reason.startsWith('token_')) {
            tokenHint.value = { state: 'invalid', reason, remainingUses: null, campaignName: '' }
        }
        notify(reasonText(reason) || (error && error.message) || t('signature.studio.msgSubmitFailed'))
    } finally {
        submitting.value = false
    }
}

/* ===== 奖励复制 ===== */
async function copyRewardCode() {
    const code = rewardResult.value && rewardResult.value.code
    if (!code) return
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(code)
        } else {
            const input = document.createElement('textarea')
            input.value = code
            input.setAttribute('readonly', '')
            input.style.position = 'fixed'
            input.style.opacity = '0'
            document.body.appendChild(input)
            input.select()
            document.execCommand('copy')
            document.body.removeChild(input)
        }
        rewardCopied.value = true
        if (rewardCopyTimer) clearTimeout(rewardCopyTimer)
        rewardCopyTimer = setTimeout(() => {
            rewardCopied.value = false
        }, 1600)
    } catch {
        rewardCopied.value = false
    }
}

/* ===== 活动抽奖 ===== */
function lotteryReasonText(reason) {
    const map = {
        email_required: 'signature.studio.msgLotteryEmailRequired',
        email_invalid: 'signature.studio.msgLotteryEmailInvalid',
        lottery_joined: 'signature.studio.msgLotteryJoined',
        lottery_email_joined: 'signature.studio.msgLotteryEmailJoined',
        lottery_unavailable: 'signature.studio.msgLotteryUnavailable',
        lottery_ended: 'signature.studio.msgLotteryEnded',
        lottery_forfeit: 'signature.studio.msgLotteryForfeit',
        invalid_signature: 'signature.studio.msgLotteryFailed',
    }
    const key = map[reason]
    return key ? t(key) : ''
}

async function joinLottery() {
    if (lotteryBusy.value || lotteryResult.value) return
    if (!submittedSignatureId.value) {
        notify(t('signature.studio.msgLotteryFailed'))
        return
    }
    const email = lotteryEmail.value.trim()
    if (!email) {
        notify(t('signature.studio.msgLotteryEmailRequired'))
        return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        notify(t('signature.studio.msgLotteryEmailInvalid'))
        return
    }
    lotteryBusy.value = true
    try {
        const data = await joinSignatureLottery({
            signatureId: submittedSignatureId.value,
            email,
            // 携带站点当前语言，后端按该语言发送抽奖结果邮件
            lang: locale.value,
        })
        const result = data && data.result
        if (result) {
            lotteryResult.value = {
                won: Boolean(result.won),
                // 延迟开奖（到人数 / 到时间自动开奖）时结果尚未产生，等待邮件通知
                pending: Boolean(result.pending),
                email: result.email || email,
                prize: result.prize || '',
                emailSent: Boolean(result.emailSent),
                message: result.message || '',
            }
            clearPending()
            stopLotteryTimer()
        }
    } catch (error) {
        const reason = error && error.reason ? error.reason : ''
        if (reason === 'lottery_ended') lotteryClosedByServer.value = true
        if (reason === 'lottery_forfeit') {
            // 服务端判定已超时：前端同步结束倒计时并移除待办
            lotteryDeadline.value = Date.now() - 1
            clockNow.value = Date.now()
            clearPending()
            stopLotteryTimer()
        }
        notify(lotteryReasonText(reason) || (error && error.message) || t('signature.studio.msgLotteryFailed'))
    } finally {
        lotteryBusy.value = false
    }
}

/* ===== 关闭 ===== */
function handleClose() {
    if (submitted.value) {
        // 尚未填写邮箱且仍在时限内：保留本地待办，重新打开面板可继续；已参加 / 已失效则清理
        const lottery = rewardResult.value && rewardResult.value.lottery
        if (
            hasLottery.value &&
            !(lottery && lottery.ended) &&
            !lotteryResult.value &&
            !lotteryForfeit.value &&
            !lotteryClosedByServer.value
        ) {
            savePending()
        } else {
            clearPending()
        }
        stopLotteryTimer()
        submitted.value = false
        rewardResult.value = null
        rewardCopied.value = false
        submittedSignatureId.value = ''
        lotteryEmail.value = ''
        lotteryResult.value = null
        lotteryClosedByServer.value = false
        lotteryDeadline.value = 0
        emit('close')
        return
    }
    writeLocalDraft()
    emit('close')
}

let resizeObserver = null

onMounted(async () => {
    // 先尝试恢复待填写邮箱的提交结果（误关闭窗口后 15 分钟内仍可继续参加抽奖）
    const pending = readPending()
    if (pending && pending.signatureId && pending.reward) {
        const deadline = Number(pending.deadline) || deadlineOfReward(pending.reward, pending.updatedAt)
        const pendingLottery = pending.reward.lottery
        const lotteryEnabled = Boolean(pendingLottery && pendingLottery.enabled && !pendingLottery.ended)
        if (lotteryEnabled && deadline > Date.now()) {
            submittedSignatureId.value = String(pending.signatureId)
            rewardResult.value = pending.reward
            lotteryDeadline.value = deadline
            lotteryEmail.value = typeof pending.email === 'string' ? pending.email : ''
            submitted.value = true
            startLotteryTimer()
            return
        }
        clearPending()
    }

    const local = readLocalDraft()
    let restored = false
    if (local) {
        const localStrokes = normalizeStrokes(local.strokes)
        if (localStrokes.length || local.message || local.token) {
            strokes.value = localStrokes
            message.value = typeof local.message === 'string' ? local.message : ''
            token.value = typeof local.token === 'string' ? local.token : ''
            restored = true
        }
    }

    if (restored && hasContent()) {
        draftNote.value = t('signature.studio.draftRestored')
        writeLocalDraft()
    }

    await nextTick()
    resizeCanvas()
    if (typeof ResizeObserver !== 'undefined' && canvasEl.value) {
        resizeObserver = new ResizeObserver(() => resizeCanvas())
        resizeObserver.observe(canvasEl.value)
    }
    window.addEventListener('resize', resizeCanvas)
})

onBeforeUnmount(() => {
    if (tokenTimer) clearTimeout(tokenTimer)
    if (rewardCopyTimer) clearTimeout(rewardCopyTimer)
    stopLotteryTimer()
    if (resizeObserver) resizeObserver.disconnect()
    if (drawFrame !== null) cancelAnimationFrame(drawFrame)
    window.removeEventListener('resize', resizeCanvas)
    writeLocalDraft()
})
</script>

<template>
    <div class="sig_studio" role="dialog" :aria-label="t('signature.studio.title')">
        <div class="sig_studio_head">
            <div class="sig_studio_heading">
                <div class="sig_studio_title">{{ t('signature.studio.title') }}</div>
                <div class="sig_studio_subtitle">{{ t('signature.studio.subtitle') }}</div>
            </div>
            <div class="sig_studio_head_actions">
                <span v-if="draftNote" class="sig_studio_draft">{{ draftNote }}</span>
                <button type="button" class="sig_studio_close" :aria-label="t('signature.studio.close')"
                    @click="handleClose">×</button>
            </div>
        </div>

        <!-- 提交成功：展示所属活动奖励 -->
        <div v-if="submitted" class="sig_studio_done">
            <div class="sig_studio_done_title">{{ t('signature.studio.successTitle') }}</div>
            <p class="sig_studio_done_desc">{{ t('signature.studio.successDesc') }}</p>

            <div v-if="rewardResult" class="sig_studio_reward">
                <div class="sig_studio_reward_head">
                    <span class="sig_studio_reward_tag">{{ t('signature.studio.rewardTag') }}</span>
                    <span class="sig_studio_reward_activity">{{ rewardResult.campaign }}</span>
                </div>
                <div v-if="rewardResult.title" class="sig_studio_reward_name">{{ rewardResult.title }}</div>
                <p v-if="rewardResult.note" class="sig_studio_reward_note">{{ rewardResult.note }}</p>
                <div v-if="rewardResult.code" class="sig_studio_reward_code">
                    <code class="sig_studio_reward_code_value">{{ rewardResult.code }}</code>
                    <button type="button" class="loxi_button sig_studio_reward_copy" @click="copyRewardCode">
                        {{ rewardCopied ? t('signature.studio.rewardCopied') : t('signature.studio.rewardCopy') }}
                    </button>
                </div>
                <a v-if="rewardResult.link" class="loxi_button loxi_button--primary sig_studio_reward_link"
                    :href="rewardResult.link" target="_blank" rel="noopener noreferrer">
                    {{ t('signature.studio.rewardLink') }}
                </a>
            </div>

            <!-- 活动抽奖：提交签名后填写邮箱参加一次，结果通过邮件通知 -->
            <div v-if="rewardResult && rewardResult.lottery && rewardResult.lottery.enabled" class="sig_studio_lottery">
                <div class="sig_studio_lottery_head">
                    <span class="sig_studio_reward_tag">{{ t('signature.studio.lotteryTitle') }}</span>
                    <span v-if="lotteryPrizeList" class="sig_studio_lottery_prize">
                        {{ t('signature.studio.lotteryPrizes', { list: lotteryPrizeList }) }}
                    </span>
                    <span class="sig_studio_lottery_nowin">
                        {{ t('signature.studio.lotteryNoWin', { percent: lotteryNoWinProbability }) }}
                    </span>
                    <span v-if="lotteryRemainingWinners !== null" class="sig_studio_lottery_nowin">
                        {{ t('signature.studio.lotteryWinnersLeft', { count: lotteryRemainingWinners }) }}
                    </span>
                    <span v-if="lotteryEndsAtText" class="sig_studio_lottery_nowin">
                        {{ t('signature.studio.lotteryEndsAt', { time: lotteryEndsAtText }) }}
                    </span>
                    <span v-if="lotteryDrawModeText" class="sig_studio_lottery_nowin">
                        {{ lotteryDrawModeText }}
                    </span>
                </div>

                <template v-if="!lotteryResult">
                    <p v-if="!lotteryClosed && lotteryDeadline" class="sig_studio_lottery_countdown"
                        :class="{ is_urgent: lotteryRemainingMs !== null && lotteryRemainingMs <= 180000 }">
                        {{ t('signature.studio.lotteryCountdown', { time: lotteryCountdownText }) }}
                    </p>
                    <p v-if="lotteryClosed" class="sig_studio_lottery_ended">
                        {{ lotteryForfeit ? t('signature.studio.lotteryForfeit') : t('signature.studio.lotteryEnded') }}
                    </p>
                    <template v-else>
                        <label class="sig_studio_field">
                            <span class="sig_studio_label">{{ t('signature.studio.lotteryEmailLabel') }}</span>
                            <input v-model="lotteryEmail" type="email" class="sig_studio_input" autocomplete="email"
                                spellcheck="false" :disabled="lotteryBusy"
                                :placeholder="t('signature.studio.lotteryEmailPlaceholder')"
                                @keydown.enter.prevent="joinLottery">
                        </label>
                        <button type="button" class="loxi_button loxi_button--primary sig_studio_lottery_btn"
                            :disabled="lotteryBusy" @click="joinLottery">
                            {{ lotteryBusy ? t('signature.studio.lotteryJoining') : t('signature.studio.lotteryJoin') }}
                        </button>
                    </template>
                </template>

                <div v-else class="sig_studio_lottery_result" :class="{ is_won: lotteryResult.won }">
                    <template v-if="lotteryResult.pending">
                        <div class="sig_studio_lottery_result_title">
                            {{ t('signature.studio.lotteryPendingTitle') }}
                        </div>
                        <p class="sig_studio_lottery_result_desc">
                            {{ t('signature.studio.lotteryPendingDesc', { email: lotteryResult.email }) }}
                        </p>
                    </template>
                    <template v-else>
                        <div class="sig_studio_lottery_result_title">
                            {{ lotteryResult.won ? t('signature.studio.lotteryWon') : t('signature.studio.lotteryLose') }}
                        </div>
                        <p v-if="lotteryResult.won && lotteryResult.prize" class="sig_studio_lottery_result_desc">
                            {{ t('signature.studio.lotteryPrize', { prize: lotteryResult.prize }) }}
                        </p>
                        <p class="sig_studio_lottery_result_desc">
                            {{ lotteryResult.emailSent
                                ? t('signature.studio.lotteryMailSent', { email: lotteryResult.email })
                                : t('signature.studio.lotteryMailFailed', { error: lotteryResult.message || '-' }) }}
                        </p>
                    </template>
                </div>
            </div>

            <div class="sig_studio_actions">
                <button type="button" class="loxi_button sig_studio_done_btn" @click="handleClose">
                    {{ t('signature.studio.rewardDone') }}
                </button>
            </div>
        </div>

        <template v-else>
            <div class="sig_studio_canvas_wrap">
                <canvas ref="canvasEl" class="sig_studio_canvas" :aria-label="t('signature.studio.canvasAria')"
                    @pointerdown="onPointerDown" @pointermove="onPointerMove" @pointerup="onPointerUp"
                    @pointercancel="onPointerUp"></canvas>
                <span v-if="!hasInk" class="sig_studio_canvas_hint">{{ t('signature.studio.canvasHint') }}</span>
                <div class="sig_studio_tools">
                    <button type="button" class="sig_studio_tool" :disabled="!hasInk" @click="undo">
                        {{ t('signature.studio.undo') }}
                    </button>
                    <button type="button" class="sig_studio_tool" :disabled="!hasInk" @click="clearInk">
                        {{ t('signature.studio.clear') }}
                    </button>
                </div>
            </div>

            <label class="sig_studio_field">
                <span class="sig_studio_label">{{ t('signature.studio.messageLabel') }}</span>
                <textarea v-model="message" rows="2" :maxlength="MAX_MESSAGE_LENGTH" class="sig_studio_textarea"
                    :placeholder="t('signature.studio.messagePlaceholder')"></textarea>
                <span class="sig_studio_count">{{ message.length }} / {{ MAX_MESSAGE_LENGTH }}</span>
            </label>

            <label class="sig_studio_field">
                <span class="sig_studio_label">{{ t('signature.studio.tokenLabel') }}</span>
                <input v-model="token" type="text" class="sig_studio_input" autocomplete="off" spellcheck="false"
                    :placeholder="t('signature.studio.tokenPlaceholder')">
                <span v-if="tokenHintText" class="sig_studio_hint" :class="`is_${tokenHint.state}`">
                    {{ tokenHintText }}
                </span>
            </label>

            <div class="sig_studio_actions">
                <button type="button" class="loxi_button loxi_button--primary sig_studio_submit"
                    :disabled="submitting" @click="submit">
                    {{ submitting ? t('signature.studio.submitting') : t('signature.studio.submit') }}
                </button>
            </div>
        </template>
    </div>
</template>

<style scoped>
/* 画板面板：吸附在导航栏正上方，沿用站内浅色卡片语言 */
.sig_studio {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: min(680px, calc(100vw - 20px));
    max-height: calc(100vh - 110px);
    margin-bottom: var(--navbar-popup-gap, 16px);
    padding: 14px 16px;
    overflow-y: auto;
    border-radius: var(--border-radius);
    background-color: var(--background-color-navbar);
    box-shadow: rgba(0, 0, 0, 0.16) 0px 1px 6px;
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
    color: var(--text-color);
    transform-origin: bottom center;
}

.sig_studio-enter-active {
    transition:
        opacity var(--duration-base) var(--ease-out),
        transform var(--duration-base) var(--ease-out);
}

.sig_studio-leave-active {
    transition:
        opacity var(--duration-fast) var(--ease-in-out),
        transform var(--duration-fast) var(--ease-in-out);
}

.sig_studio-enter-from,
.sig_studio-leave-to {
    opacity: 0;
    transform: translateY(26px) scale(0.97);
}

.sig_studio_head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
}

.sig_studio_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 15px;
    line-height: 1.3;
}

.sig_studio_subtitle {
    margin-top: 2px;
    font-family: 'Poppins Regular';
    font-size: 10px;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: #9a9a9a;
}

.sig_studio_head_actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
}

.sig_studio_draft {
    font-size: 11px;
    color: var(--theme-color);
    white-space: nowrap;
}

.sig_studio_close {
    width: 26px;
    height: 26px;
    border: none;
    border-radius: var(--border-radius);
    background-color: transparent;
    color: #9a9a9a;
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
    transition: var(--transition-base);
}

.sig_studio_close:hover {
    color: var(--theme-color);
    background-color: var(--navbar-hover);
}

.sig_studio_canvas_wrap {
    position: relative;
    border-radius: var(--border-radius);
    background-color: var(--background-color);
    overflow: hidden;
}

.sig_studio_canvas {
    display: block;
    width: 100%;
    aspect-ratio: 5 / 2;
    max-height: 220px;
    touch-action: none;
    cursor: crosshair;
    user-select: none;
}

.sig_studio_canvas_hint {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    color: #b0b0b0;
    pointer-events: none;
    user-select: none;
}

.sig_studio_tools {
    position: absolute;
    right: 8px;
    bottom: 8px;
    display: flex;
    gap: 6px;
}

.sig_studio_tool {
    padding: 3px 8px;
    border: none;
    border-radius: var(--border-radius);
    background-color: var(--theme-color-2);
    color: var(--text-color);
    font-family: 'GenSenRounded-R';
    font-size: 12px;
    cursor: pointer;
    transition: var(--transition-base);
}

.sig_studio_tool:hover:not(:disabled) {
    color: var(--theme-color);
    background-color: var(--navbar-hover);
}

.sig_studio_tool:disabled {
    opacity: 0.45;
    cursor: not-allowed;
}

.sig_studio_field {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.sig_studio_label {
    font-size: 12px;
    color: #7a7a7a;
}

.sig_studio_textarea,
.sig_studio_input {
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
    background-color: var(--background-color);
    color: var(--text-color);
    font-family: 'GenSenRounded-R';
    font-size: 13px;
    line-height: 1.6;
    outline: none;
    resize: none;
    transition: var(--transition-base);
}

.sig_studio_textarea:focus,
.sig_studio_input:focus {
    border-color: var(--theme-color);
}

.sig_studio_count {
    position: absolute;
    right: 8px;
    bottom: 6px;
    font-size: 10px;
    color: #b0b0b0;
    pointer-events: none;
}

.sig_studio_hint {
    font-size: 11px;
    line-height: 1.4;
    color: #9a9a9a;
}

.sig_studio_hint.is_valid {
    color: #4f9d6e;
}

.sig_studio_hint.is_invalid {
    color: #c46a5a;
}

/* ===== 提交成功与活动奖励 ===== */
.sig_studio_done {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.sig_studio_done_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 15px;
    color: var(--text-color);
}

.sig_studio_done_desc {
    margin: 0;
    font-size: 12px;
    line-height: 1.7;
    color: #7a7a7a;
}

.sig_studio_reward {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    padding: 12px 14px;
    background-color: var(--background-color);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
}

.sig_studio_reward_head {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}

.sig_studio_reward_tag {
    padding: 2px 8px;
    font-size: 11px;
    color: var(--theme-color);
    background-color: var(--theme-color-2);
    border-radius: 999px;
}

.sig_studio_reward_activity {
    font-family: 'GenSenRounded-B';
    font-size: 13px;
    color: var(--text-color);
}

.sig_studio_reward_name {
    font-family: 'GenSenRounded-B';
    font-size: 14px;
    color: var(--text-color);
}

.sig_studio_reward_note {
    margin: 0;
    font-size: 12px;
    line-height: 1.7;
    color: #7a7a7a;
    white-space: pre-wrap;
    word-break: break-word;
}

.sig_studio_reward_code {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    width: 100%;
}

.sig_studio_reward_code_value {
    flex: 1;
    min-width: 0;
    padding: 6px 10px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
    color: var(--text-color);
    background-color: var(--theme-color-2);
    border-radius: var(--border-radius);
    word-break: break-all;
    user-select: text;
}

.sig_studio_reward_copy {
    padding: 5px 12px;
    font-size: 12px;
}

.sig_studio_reward_link {
    padding: 7px 14px;
    font-size: 12px;
    text-decoration: none;
}

.sig_studio_done_btn {
    padding: 7px 16px;
    font-size: 12px;
}

/* ===== 活动抽奖 ===== */
.sig_studio_lottery {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    padding: 12px 14px;
    background-color: var(--background-color);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
}

.sig_studio_lottery_head {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}

.sig_studio_lottery_prize {
    font-family: 'GenSenRounded-B';
    font-size: 13px;
    color: var(--text-color);
}

.sig_studio_lottery_nowin {
    font-size: 12px;
    color: #9a9a9a;
}

.sig_studio_lottery_countdown {
    margin: 0;
    padding: 4px 10px;
    font-size: 12px;
    line-height: 1.6;
    color: var(--theme-color);
    background-color: color-mix(in srgb, var(--theme-color) 12%, transparent);
    border-radius: 999px;
}

.sig_studio_lottery_countdown.is_urgent {
    color: #b04a4a;
    background-color: color-mix(in srgb, #b04a4a 12%, transparent);
}

.sig_studio_lottery_ended {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: #9a9a9a;
}

.sig_studio_lottery .sig_studio_field {
    width: 100%;
}

.sig_studio_lottery_btn {
    padding: 7px 14px;
    font-size: 12px;
}

.sig_studio_lottery_result {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
}

.sig_studio_lottery_result_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 14px;
    color: var(--text-color);
}

.sig_studio_lottery_result.is_won .sig_studio_lottery_result_title {
    color: var(--theme-color);
}

.sig_studio_lottery_result_desc {
    margin: 0;
    font-size: 12px;
    line-height: 1.7;
    color: #7a7a7a;
    word-break: break-word;
}

.sig_studio_actions {
    display: flex;
    justify-content: flex-end;
}

.sig_studio_submit {
    min-width: 120px;
}

@media screen and (max-width: 640px) {
    .sig_studio {
        padding: 12px;
        gap: 8px;
        max-height: calc(100vh - 86px);
    }

    .sig_studio_canvas {
        max-height: 150px;
    }
}
</style>
