/**
 * 活动海报生成（纯前端 Canvas 绘制，导出 PNG Blob，无需后端）：
 * 极简风格：暖白背景 + 白色圆角卡片，包含站点 Logo / 站名、活动名称、
 * 奖品或奖励信息、底部「前往签名墙参与」引导与站点地址。
 */

const WIDTH = 1080
const HEIGHT = 1620
const FONT_FAMILY =
    "'Poppins Bold', 'GenSenRounded-B', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif"

const COLORS = {
    background: '#f4f1eb',
    card: '#ffffff',
    ink: '#2f2d2a',
    body: '#6b655d',
    muted: '#9c968d',
    accent: '#be9d77',
    logoBackground: '#f3f3f3',
    chipBackground: '#f5f2ec',
}

function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2)
    ctx.beginPath()
    ctx.moveTo(x + radius, y)
    ctx.arcTo(x + w, y, x + w, y + h, radius)
    ctx.arcTo(x + w, y + h, x, y + h, radius)
    ctx.arcTo(x, y + h, x, y, radius)
    ctx.arcTo(x, y, x + w, y, radius)
    ctx.closePath()
}

function loadImage(src) {
    return new Promise((resolve) => {
        if (!src) {
            resolve(null)
            return
        }
        const image = new Image()
        image.crossOrigin = 'anonymous'
        image.onload = () => resolve(image)
        image.onerror = () => resolve(null)
        image.src = src
    })
}

/** 单行文本超出宽度时截断并加省略号 */
function fitText(ctx, text, maxWidth) {
    let value = String(text ?? '')
    if (ctx.measureText(value).width <= maxWidth) return value
    while (value.length && ctx.measureText(`${value}…`).width > maxWidth) {
        value = value.slice(0, -1)
    }
    return `${value}…`
}

/** 按字符换行，最多 maxLines 行，超出部分以省略号收尾 */
function wrapLines(ctx, text, maxWidth, maxLines) {
    const source = String(text ?? '').trim()
    if (!source) return []
    const lines = []
    let current = ''
    let truncated = false

    for (const ch of Array.from(source)) {
        if (ch === '\n') {
            lines.push(current)
            current = ''
            if (lines.length >= maxLines) {
                truncated = true
                break
            }
            continue
        }
        const test = current + ch
        if (current && ctx.measureText(test).width > maxWidth) {
            lines.push(current)
            current = ch
            if (lines.length >= maxLines) {
                truncated = true
                break
            }
        } else {
            current = test
        }
    }

    if (!truncated) {
        if (current) {
            if (lines.length < maxLines) lines.push(current)
            else truncated = true
        }
    } else if (current && lines.length >= maxLines) {
        truncated = true
    }

    if (truncated && lines.length) {
        let last = lines[lines.length - 1]
        while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1)
        lines[lines.length - 1] = `${last}…`
    }
    return lines
}

/** 令牌换行：优先在连字符分组处断行并保留连字符，单个分组过长时按字符折行，保证内容完整 */
function wrapTokenLines(ctx, text, maxWidth) {
    const source = String(text ?? '').trim()
    if (!source) return []
    const parts = source.split('-')
    const chunks = parts.map((part, index) => (index < parts.length - 1 ? `${part}-` : part))
    const lines = []
    let current = ''
    for (const chunk of chunks) {
        if (!current) current = chunk
        else if (ctx.measureText(current + chunk).width <= maxWidth) current += chunk
        else {
            lines.push(current)
            current = chunk
        }
        while (ctx.measureText(current).width > maxWidth && Array.from(current).length > 1) {
            const chars = Array.from(current)
            let cut = chars.length - 1
            while (cut > 1 && ctx.measureText(chars.slice(0, cut).join('')).width > maxWidth) cut -= 1
            lines.push(chars.slice(0, cut).join(''))
            current = chars.slice(cut).join('')
        }
    }
    if (current) lines.push(current)
    return lines
}

/**
 * 绘制并导出活动海报。
 * @param {object} options
 * @param {object} options.campaign 活动数据（name / lotteryEnabled / prizes / rewardTitle / rewardNote / ...）
 * @param {object} options.texts 已翻译好的海报文案（badge / prizesLabel / prizeMore / winnersChip / deadlineChip / rewardLabel / rewardFallback / tokensLabel / tokenMore / howTo / cta / url）
 * @param {Array<{ label?: string, token: string }>} [options.tokens] 该活动可用的签名许可令牌
 * @param {string} [options.logoUrl] 站点 Logo 地址（由调用方传入，默认使用站内占位 Logo）
 * @param {string} [options.fallbackLogoUrl] Logo 加载失败时的备用地址（如站内本地 Logo）
 * @param {string} [options.siteName] 站点名称
 * @returns {Promise<Blob>} PNG 图片 Blob
 */
export async function generateCampaignPoster({
    campaign = {},
    texts = {},
    tokens = [],
    logoUrl = '',
    fallbackLogoUrl = '',
    siteName = '',
}) {
    const canvas = document.createElement('canvas')
    canvas.width = WIDTH
    canvas.height = HEIGHT
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('当前浏览器不支持 Canvas')

    if (document.fonts && document.fonts.ready) {
        try {
            await document.fonts.ready
        } catch {
            // 字体加载失败时使用系统字体兜底
        }
    }

    const { background, card, ink, body, muted, accent, logoBackground, chipBackground } = COLORS

    // 背景与柔和装饰圆
    ctx.fillStyle = background
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
    ctx.fillStyle = 'rgba(190, 157, 119, 0.16)'
    ctx.beginPath()
    ctx.arc(WIDTH - 80, 130, 210, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(190, 157, 119, 0.1)'
    ctx.beginPath()
    ctx.arc(70, HEIGHT - 110, 230, 0, Math.PI * 2)
    ctx.fill()

    // 白色圆角卡片
    const cardX = 84
    const cardY = 84
    const cardW = WIDTH - 168
    const cardH = HEIGHT - 168
    ctx.save()
    ctx.shadowColor = 'rgba(47, 45, 42, 0.1)'
    ctx.shadowBlur = 48
    ctx.shadowOffsetY = 16
    ctx.fillStyle = card
    roundRect(ctx, cardX, cardY, cardW, cardH, 44)
    ctx.fill()
    ctx.restore()

    const padX = 72
    const left = cardX + padX
    const right = cardX + cardW - padX
    const contentW = right - left

    // 底部引导与站点地址（固定在卡片底部，供令牌区域预留空间）
    const ctaH = 104
    const urlY = cardY + cardH - 66
    const ctaY = urlY - 46 - ctaH

    // 顶部：站点 Logo + 站名
    const logoSize = 96
    const headY = cardY + 68
    const logoImg = (await loadImage(logoUrl)) || (await loadImage(fallbackLogoUrl))
    roundRect(ctx, left, headY, logoSize, logoSize, 26)
    ctx.fillStyle = logoBackground
    ctx.fill()
    if (logoImg) {
        ctx.save()
        roundRect(ctx, left, headY, logoSize, logoSize, 26)
        ctx.clip()
        const inner = logoSize - 24
        ctx.drawImage(logoImg, left + 12, headY + 12, inner, inner)
        ctx.restore()
    }
    const brandX = left + logoSize + 24
    ctx.fillStyle = ink
    ctx.font = `700 34px ${FONT_FAMILY}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(fitText(ctx, siteName, right - brandX), brandX, headY + logoSize / 2 + 2)
    ctx.textBaseline = 'alphabetic'

    // 标签 pill
    let cursorY = headY + logoSize + 64
    const badge = String(texts.badge || '').trim()
    if (badge) {
        ctx.font = `700 26px ${FONT_FAMILY}`
        const pillH = 54
        const pillW = Math.min(contentW, ctx.measureText(badge).width + 48)
        roundRect(ctx, left, cursorY, pillW, pillH, pillH / 2)
        ctx.fillStyle = 'rgba(190, 157, 119, 0.16)'
        ctx.fill()
        ctx.fillStyle = accent
        ctx.textBaseline = 'middle'
        ctx.fillText(fitText(ctx, badge, contentW - 48), left + 24, cursorY + pillH / 2 + 1)
        ctx.textBaseline = 'alphabetic'
        cursorY += pillH + 38
    }

    // 活动名称（最多两行）
    ctx.fillStyle = ink
    ctx.font = `700 84px ${FONT_FAMILY}`
    const titleLineH = 112
    const titleLines = wrapLines(ctx, campaign.name || '', contentW, 2)
    for (const line of titleLines) {
        ctx.fillText(line, left, cursorY + 72)
        cursorY += titleLineH
    }
    cursorY += 30

    // 信息区：抽奖活动列奖品 + 名额 / 截止；普通活动列奖励标题与说明
    if (campaign.lotteryEnabled) {
        const prizes = (Array.isArray(campaign.prizes) ? campaign.prizes : []).filter(
            (prize) => prize && prize.name
        )
        if (prizes.length) {
            ctx.fillStyle = muted
            ctx.font = `700 25px ${FONT_FAMILY}`
            ctx.fillText(texts.prizesLabel || '', left, cursorY + 24)
            cursorY += 62
            const shown = prizes.slice(0, 2)
            ctx.font = `700 40px ${FONT_FAMILY}`
            for (const prize of shown) {
                ctx.fillStyle = accent
                ctx.beginPath()
                ctx.arc(left + 10, cursorY + 22, 8, 0, Math.PI * 2)
                ctx.fill()
                ctx.fillStyle = ink
                ctx.fillText(fitText(ctx, prize.name, contentW - 44), left + 40, cursorY + 36)
                cursorY += 72
            }
            if (prizes.length > shown.length) {
                ctx.fillStyle = muted
                ctx.font = `700 28px ${FONT_FAMILY}`
                ctx.fillText(texts.prizeMore || '', left + 40, cursorY + 26)
                cursorY += 52
            }
            cursorY += 26
        }

        const chips = [texts.winnersChip, texts.deadlineChip].filter(Boolean)
        if (chips.length) {
            ctx.font = `700 27px ${FONT_FAMILY}`
            const chipH = 60
            let chipX = left
            for (const chip of chips) {
                const label = fitText(ctx, chip, contentW - 48)
                const chipW = Math.min(contentW, ctx.measureText(label).width + 48)
                if (chipX + chipW > right) {
                    chipX = left
                    cursorY += chipH + 16
                }
                roundRect(ctx, chipX, cursorY, chipW, chipH, chipH / 2)
                ctx.fillStyle = chipBackground
                ctx.fill()
                ctx.fillStyle = body
                ctx.textBaseline = 'middle'
                ctx.fillText(label, chipX + 24, cursorY + chipH / 2 + 1)
                ctx.textBaseline = 'alphabetic'
                chipX += chipW + 16
            }
            cursorY += chipH + 20
        }
    } else {
        ctx.fillStyle = muted
        ctx.font = `700 25px ${FONT_FAMILY}`
        ctx.fillText(texts.rewardLabel || '', left, cursorY + 24)
        cursorY += 62
        const rewardTitle = String(campaign.rewardTitle || '').trim()
        if (rewardTitle) {
            ctx.fillStyle = ink
            ctx.font = `700 52px ${FONT_FAMILY}`
            const lines = wrapLines(ctx, rewardTitle, contentW, 2)
            for (const line of lines) {
                ctx.fillText(line, left, cursorY + 42)
                cursorY += 76
            }
            cursorY += 16
        }
        const note = String(campaign.rewardNote || texts.rewardFallback || '').trim()
        if (note) {
            ctx.fillStyle = body
            ctx.font = `700 34px ${FONT_FAMILY}`
            const lines = wrapLines(ctx, note, contentW, 3)
            for (const line of lines) {
                ctx.fillText(line, left, cursorY + 30)
                cursorY += 56
            }
        }
    }

    // 签名许可令牌（把分配给该活动的可用令牌一并印在海报上，方便访客直接输入）
    const tokenList = (Array.isArray(tokens) ? tokens : []).filter(
        (item) => item && String(item.token || '').trim()
    )
    if (tokenList.length) {
        const shownTokens = tokenList.slice(0, 2)
        const hasMore = tokenList.length > shownTokens.length
        const innerW = contentW - 48
        const rowPadY = 14
        const rowGap = 10
        const labelLineH = 30
        const headingH = 56
        const blockStart = cursorY + 8
        const maxBlockBottom = ctaY - 16
        // 参与方式说明：放在令牌下方，引导访客用海报上的令牌去签名墙签名
        const howToText = String(texts.howTo || '').trim()
        const howToFont = 27
        const howToLineH = 42
        const howToGap = 14
        let howToLines = []
        if (howToText) {
            ctx.font = `700 ${howToFont}px ${FONT_FAMILY}`
            howToLines = wrapLines(ctx, howToText, contentW, 3)
        }
        const howToH = howToLines.length ? howToGap + howToLines.length * howToLineH : 0
        // 令牌必须完整展示：按可读字号从大到小尝试，放不下时缩小字号并换行（不截断）
        const sizes = [30, 28, 26, 24, 22, 20]
        let tokenFont = sizes[sizes.length - 1]
        let labelFont = Math.max(18, tokenFont - 8)
        let rows = []
        for (const size of sizes) {
            const lf = Math.max(18, size - 8)
            ctx.font = `700 ${size}px ${FONT_FAMILY}`
            const measured = shownTokens.map((item) => {
                const label = String(item.label || '').trim()
                const token = String(item.token || '').trim()
                const lines = wrapTokenLines(ctx, token, innerW)
                const labelH = label ? labelLineH : 0
                const lineH = Math.round(size * 1.38)
                const rowH = rowPadY * 2 + labelH + lines.length * lineH + 2
                return { label, lines, labelH, lineH, rowH }
            })
            const rowsH = measured.reduce((sum, row) => sum + row.rowH, 0) + rowGap * Math.max(0, measured.length - 1)
            const blockH = headingH + rowsH + (hasMore ? 38 : 0) + howToH
            tokenFont = size
            labelFont = lf
            rows = measured
            if (blockStart + blockH <= maxBlockBottom) break
        }

        cursorY = blockStart
        ctx.fillStyle = muted
        ctx.font = `700 25px ${FONT_FAMILY}`
        ctx.fillText(texts.tokensLabel || '', left, cursorY + 24)
        cursorY += headingH
        ctx.textBaseline = 'middle'
        rows.forEach((row) => {
            roundRect(ctx, left, cursorY, contentW, row.rowH, 20)
            ctx.fillStyle = chipBackground
            ctx.fill()
            let textTop = cursorY + rowPadY
            if (row.label) {
                ctx.fillStyle = muted
                ctx.font = `700 ${labelFont}px ${FONT_FAMILY}`
                ctx.fillText(fitText(ctx, row.label, innerW), left + 24, textTop + labelLineH / 2)
                textTop += row.labelH
            }
            ctx.fillStyle = ink
            ctx.font = `700 ${tokenFont}px ${FONT_FAMILY}`
            row.lines.forEach((line, index) => {
                ctx.fillText(line, left + 24, textTop + index * row.lineH + row.lineH / 2)
            })
            ctx.textBaseline = 'alphabetic'
            cursorY += row.rowH + rowGap
        })
        if (hasMore) {
            cursorY -= rowGap
            ctx.fillStyle = muted
            ctx.font = `700 26px ${FONT_FAMILY}`
            ctx.fillText(texts.tokenMore || '', left + 4, cursorY + 22)
            cursorY += 38
        }
        if (howToLines.length) {
            cursorY += howToGap
            ctx.fillStyle = body
            ctx.font = `700 ${howToFont}px ${FONT_FAMILY}`
            ctx.textBaseline = 'middle'
            howToLines.forEach((line, index) => {
                ctx.fillText(line, left, cursorY + index * howToLineH + howToLineH / 2)
            })
            ctx.textBaseline = 'alphabetic'
            cursorY += howToLines.length * howToLineH
        }
    }

    // 底部引导：按钮 + 站点地址（固定在卡片底部）
    roundRect(ctx, left, ctaY, contentW, ctaH, ctaH / 2)
    ctx.fillStyle = accent
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = `700 36px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(fitText(ctx, texts.cta || '', contentW - 60), left + contentW / 2, ctaY + ctaH / 2 + 2)

    ctx.fillStyle = muted
    ctx.font = `700 28px ${FONT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(fitText(ctx, texts.url || '', contentW), left + contentW / 2, urlY)
    ctx.textAlign = 'left'

    return await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
            if (blob) resolve(blob)
            else reject(new Error('导出海报失败'))
        }, 'image/png')
    })
}
