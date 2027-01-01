import { deleteKey, readJson, writeJson } from './storage.js'

/**
 * 邮件发送：使用 Resend HTTP API（https://api.resend.com/emails），无需额外 SDK。
 * 环境变量：
 *   RESEND_API_KEY  必填，Resend 控制台创建的 API Key
 *   RESEND_FROM     可选，发件人，如 "My Site <noreply@your-domain.com>"，
 *                   未设置时使用 Resend 测试地址 onboarding@resend.dev
 *   RESEND_REPLY_TO 可选，回复地址
 *   SITE_NAME       可选，模板占位符 {siteName} 的取值，默认 TianDoHome
 *   SITE_LOGO       可选，邮件 Logo 图片地址（需为绝对地址，如 https://your-domain.com/img/logo.png）；
 *                   填写站内相对路径时，配合 PUBLIC_SITE_URL 拼成绝对地址
 *   PUBLIC_SITE_URL 可选，站点对外地址，用于把站内相对路径（Logo）拼成绝对地址
 *
 * 邮件模板采用「按语言分组 + 统一版式 + 各邮件专属文案」：
 * - locales.{zh|tc|en}.layoutHtml：该语言所有邮件共用的一套 HTML 外壳（Logo、站名、页脚等），
 *   用 {heading} 放邮件大标题、{content} 放该邮件的专属正文；
 * - locales.{zh|tc|en}.emails：按邮件类型分别配置 subject（主题）/ heading（大标题）/ body（正文 HTML），
 *   类型为 lotteryWin（抽奖中奖）/ lotteryLose（抽奖未中奖）/ friendApproved（友链通过）/
 *   friendRejected（友链拒绝）。
 * 发送时按用户在站点选择的语言（zh / tc / en）自动选取对应语言模板，缺失时回落简体中文。
 * 后台 /dashboard 的「邮件模板」标签可在线编辑，保存于存储键 email_template。
 * 可用占位符：{siteName} {campaign} {prize} {email} {logo} {friendName} {friendUrl} {reason}
 */
const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const DEFAULT_FROM = 'TianDoHome <onboarding@resend.dev>'
// 默认邮件 Logo：站点 PNG Logo，可用 SITE_LOGO 换成自己的绝对地址
const DEFAULT_LOGO_URL = '/img/logo/TDSLogo.png'
const TEMPLATE_KEY = 'email_template'

function fail(status, message, reason) {
    const error = new Error(message)
    error.status = status
    if (reason) error.reason = reason
    return error
}

export const EMAIL_TYPES = ['lotteryWin', 'lotteryLose', 'friendApproved', 'friendRejected']
export const MAIL_LOCALES = ['zh', 'tc', 'en']

const EMAIL_TYPE_LABELS = {
    lotteryWin: '抽奖中奖',
    lotteryLose: '抽奖未中奖',
    friendApproved: '友链申请通过',
    friendRejected: '友链申请拒绝',
}

const LOCALE_LABELS = {
    zh: '简体中文',
    tc: '繁體中文',
    en: 'English',
}

/** 归一化站点语言：zh / tc / en，无法识别时回落到 zh */
export function normalizeMailLocale(value) {
    const raw = String(value || '').trim().toLowerCase()
    if (!raw) return 'zh'
    if (raw === 'tc' || raw.startsWith('zh-tw') || raw.startsWith('zh-hk') || raw.includes('hant')) return 'tc'
    if (raw.startsWith('en')) return 'en'
    return 'zh'
}

function buildLayoutHtml({ lang, footer }) {
    return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>{siteName}</title>
</head>
<body style="margin:0;padding:0;background-color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;color:#3a3a3a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#ffffff;">
    <tr>
      <td align="center" style="padding:48px 20px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;">
          <tr>
            <td style="padding-bottom:36px;">
              <img src="{logo}" alt="{siteName}" width="28" height="28" style="display:inline-block;vertical-align:middle;width:28px;height:28px;padding:6px;background-color:#f3f3f3;border:0;border-radius:10px;" />
              <span style="margin-left:10px;font-size:15px;font-weight:600;line-height:40px;letter-spacing:0.4px;color:#3a3a3a;vertical-align:middle;">{siteName}</span>
            </td>
          </tr>
          <tr>
            <td style="font-size:24px;font-weight:700;line-height:1.4;color:#1f1f1f;">{heading}</td>
          </tr>
          <tr>
            <td style="padding-top:16px;font-size:14px;line-height:1.9;color:#6b6b6b;">
              {content}
            </td>
          </tr>
          <tr>
            <td style="padding-top:44px;">
              <div style="border-top:1px solid #ececec;padding-top:14px;font-size:12px;line-height:1.7;color:#a6a6a6;">${footer}</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

function defaultLocaleTemplate() {
    return {
        zh: {
            layoutHtml: buildLayoutHtml({
                lang: 'zh-CN',
                footer: '此邮件由 {siteName} 自动发送，请勿直接回复。<br />收件邮箱：{email}',
            }),
            emails: {
                lotteryWin: {
                    subject: '【{siteName}】恭喜中奖：{campaign}',
                    heading: '恭喜中奖！',
                    body: `<p style="margin:0 0 20px;">你在活动「{campaign}」的签名抽奖中获得了：</p>
              <p style="margin:0 0 20px;font-size:20px;font-weight:700;line-height:1.5;color:#be9d77;">{prize}</p>
              <p style="margin:0;">请按活动说明领取奖品，或通过站点联系站长。</p>`,
                },
                lotteryLose: {
                    subject: '【{siteName}】抽奖结果通知：{campaign}',
                    heading: '抽奖结果通知',
                    body: `<p style="margin:0 0 20px;">感谢你参与活动「{campaign}」的签名抽奖。</p>
              <p style="margin:0;">很遗憾，本次未能中奖，期待下次活动与你相遇。</p>`,
                },
                friendApproved: {
                    subject: '【{siteName}】友链申请已通过',
                    heading: '友链申请已通过',
                    body: `<p style="margin:0 0 20px;">感谢你提交友链申请，站点「{friendName}」已通过审核并展示在友链中。</p>
              <p style="margin:0;">站点链接：<a href="{friendUrl}" style="color:#be9d77;text-decoration:none;">{friendUrl}</a></p>`,
                },
                friendRejected: {
                    subject: '【{siteName}】友链申请未通过',
                    heading: '友链申请未通过',
                    body: `<p style="margin:0 0 20px;">感谢你提交友链申请，很遗憾，站点「{friendName}」本次未能通过审核。</p>
              <p style="margin:0 0 20px;">原因：{reason}</p>
              <p style="margin:0;">欢迎调整后再次提交申请。</p>`,
                },
            },
        },
        tc: {
            layoutHtml: buildLayoutHtml({
                lang: 'zh-TW',
                footer: '此郵件由 {siteName} 自動發送，請勿直接回覆。<br />收件信箱：{email}',
            }),
            emails: {
                lotteryWin: {
                    subject: '【{siteName}】恭喜中獎：{campaign}',
                    heading: '恭喜中獎！',
                    body: `<p style="margin:0 0 20px;">你在活動「{campaign}」的簽名抽獎中獲得了：</p>
              <p style="margin:0 0 20px;font-size:20px;font-weight:700;line-height:1.5;color:#be9d77;">{prize}</p>
              <p style="margin:0;">請按活動說明領取獎品，或透過站點聯絡站長。</p>`,
                },
                lotteryLose: {
                    subject: '【{siteName}】抽獎結果通知：{campaign}',
                    heading: '抽獎結果通知',
                    body: `<p style="margin:0 0 20px;">感謝你參與活動「{campaign}」的簽名抽獎。</p>
              <p style="margin:0;">很遺憾，本次未能中獎，期待下次活動與你相遇。</p>`,
                },
                friendApproved: {
                    subject: '【{siteName}】友鏈申請已通過',
                    heading: '友鏈申請已通過',
                    body: `<p style="margin:0 0 20px;">感謝你提交友鏈申請，站點「{friendName}」已通過審核並顯示在友鏈中。</p>
              <p style="margin:0;">站點連結：<a href="{friendUrl}" style="color:#be9d77;text-decoration:none;">{friendUrl}</a></p>`,
                },
                friendRejected: {
                    subject: '【{siteName}】友鏈申請未通過',
                    heading: '友鏈申請未通過',
                    body: `<p style="margin:0 0 20px;">感謝你提交友鏈申請，很遺憾，站點「{friendName}」本次未能通過審核。</p>
              <p style="margin:0 0 20px;">原因：{reason}</p>
              <p style="margin:0;">歡迎調整後再次提交申請。</p>`,
                },
            },
        },
        en: {
            layoutHtml: buildLayoutHtml({
                lang: 'en',
                footer: 'This email was sent automatically by {siteName}. Please do not reply.<br />Recipient: {email}',
            }),
            emails: {
                lotteryWin: {
                    subject: '【{siteName}】Congratulations: {campaign}',
                    heading: 'Congratulations!',
                    body: `<p style="margin:0 0 20px;">You won in the signature lottery of "{campaign}":</p>
              <p style="margin:0 0 20px;font-size:20px;font-weight:700;line-height:1.5;color:#be9d77;">{prize}</p>
              <p style="margin:0;">Claim your prize as described in the campaign, or contact the site owner.</p>`,
                },
                lotteryLose: {
                    subject: '【{siteName}】Lottery result: {campaign}',
                    heading: 'Lottery Result',
                    body: `<p style="margin:0 0 20px;">Thank you for joining the signature lottery of "{campaign}".</p>
              <p style="margin:0;">Unfortunately you did not win this time. Hope to see you in the next event.</p>`,
                },
                friendApproved: {
                    subject: '【{siteName}】Friend link approved',
                    heading: 'Friend Link Approved',
                    body: `<p style="margin:0 0 20px;">Thank you for your friend link application. The site "{friendName}" has been approved and added to the friend links.</p>
              <p style="margin:0;">Site URL: <a href="{friendUrl}" style="color:#be9d77;text-decoration:none;">{friendUrl}</a></p>`,
                },
                friendRejected: {
                    subject: '【{siteName}】Friend link application declined',
                    heading: 'Application Declined',
                    body: `<p style="margin:0 0 20px;">Thank you for your friend link application. Unfortunately the site "{friendName}" was not approved this time.</p>
              <p style="margin:0 0 20px;">Reason: {reason}</p>
              <p style="margin:0;">Feel free to adjust and apply again.</p>`,
                },
            },
        },
    }
}

export const DEFAULT_EMAIL_TEMPLATE = { locales: defaultLocaleTemplate() }

const FIELD_LIMITS = {
    layoutHtml: 30000,
    subject: 200,
    heading: 200,
    body: 20000,
}

function cloneDefaultTemplate() {
    const locales = {}
    for (const locale of MAIL_LOCALES) {
        const source = DEFAULT_EMAIL_TEMPLATE.locales[locale]
        locales[locale] = {
            layoutHtml: source.layoutHtml,
            emails: Object.fromEntries(
                EMAIL_TYPES.map((type) => [type, { ...source.emails[type] }])
            ),
        }
    }
    return { locales }
}

export function getDefaultEmailTemplate() {
    return cloneDefaultTemplate()
}

function mergeLocaleTemplate(target, source) {
    if (!source || typeof source !== 'object') return
    if (typeof source.layoutHtml === 'string' && source.layoutHtml.trim()) {
        target.layoutHtml = source.layoutHtml
    }
    if (source.emails && typeof source.emails === 'object') {
        for (const type of EMAIL_TYPES) {
            const entry = source.emails[type]
            if (!entry || typeof entry !== 'object') continue
            for (const key of ['subject', 'heading', 'body']) {
                if (typeof entry[key] === 'string' && entry[key].trim()) {
                    target.emails[type][key] = entry[key]
                }
            }
        }
    }
}

function mergeEmailTemplate(raw) {
    const result = cloneDefaultTemplate()
    if (!raw || typeof raw !== 'object') return result
    if (raw.locales && typeof raw.locales === 'object') {
        for (const locale of MAIL_LOCALES) {
            mergeLocaleTemplate(result.locales[locale], raw.locales[locale])
        }
        return result
    }
    // 兼容旧版：单语言模板作为简体中文，缺失的繁体 / 英文使用默认值
    mergeLocaleTemplate(result.locales.zh, raw)
    if (!raw.emails) {
        if (typeof raw.winSubject === 'string' && raw.winSubject.trim()) {
            result.locales.zh.emails.lotteryWin.subject = raw.winSubject
        }
        if (typeof raw.loseSubject === 'string' && raw.loseSubject.trim()) {
            result.locales.zh.emails.lotteryLose.subject = raw.loseSubject
        }
    }
    return result
}

export async function getEmailTemplate() {
    const raw = await readJson(TEMPLATE_KEY)
    return mergeEmailTemplate(raw)
}

function validateLocaleTemplate(locale, source) {
    const label = LOCALE_LABELS[locale] || locale
    const entry = source && typeof source === 'object' ? source : {}
    const layoutHtml = typeof entry.layoutHtml === 'string' ? entry.layoutHtml : ''
    if (!layoutHtml.trim()) {
        throw fail(400, `${label} 的统一邮件版式不能为空`, 'invalid_email_template')
    }
    if (layoutHtml.length > FIELD_LIMITS.layoutHtml) {
        throw fail(
            400,
            `${label} 的统一邮件版式过长（最多 ${FIELD_LIMITS.layoutHtml} 个字符）`,
            'invalid_email_template'
        )
    }
    const sourceEmails = entry.emails && typeof entry.emails === 'object' ? entry.emails : {}
    const emails = {}
    for (const type of EMAIL_TYPES) {
        const email = sourceEmails[type] && typeof sourceEmails[type] === 'object' ? sourceEmails[type] : {}
        emails[type] = {}
        for (const key of ['subject', 'heading', 'body']) {
            const value = typeof email[key] === 'string' ? email[key] : ''
            if (!value.trim()) {
                throw fail(
                    400,
                    `${label} · ${EMAIL_TYPE_LABELS[type]}邮件的 ${key} 不能为空`,
                    'invalid_email_template'
                )
            }
            if (value.length > FIELD_LIMITS[key]) {
                throw fail(
                    400,
                    `${label} · ${EMAIL_TYPE_LABELS[type]}邮件的 ${key} 过长（最多 ${FIELD_LIMITS[key]} 个字符）`,
                    'invalid_email_template'
                )
            }
            emails[type][key] = value
        }
    }
    return { layoutHtml, emails }
}

export async function saveEmailTemplate(input = {}) {
    const source = input.locales && typeof input.locales === 'object' ? input.locales : null
    if (!source) {
        throw fail(400, '请提供各语言的邮件模板（locales）', 'invalid_email_template')
    }
    const locales = {}
    for (const locale of MAIL_LOCALES) {
        locales[locale] = validateLocaleTemplate(locale, source[locale])
    }
    const template = { locales }
    await writeJson(TEMPLATE_KEY, template)
    return mergeEmailTemplate(template)
}

export async function resetEmailTemplate() {
    await deleteKey(TEMPLATE_KEY)
    return getDefaultEmailTemplate()
}

export function mailConfigured() {
    return Boolean(process.env.RESEND_API_KEY)
}

export async function sendMail({ to, subject, text, html }) {
    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey) throw new Error('未配置邮件服务（RESEND_API_KEY）')
    const payload = {
        from: process.env.RESEND_FROM || DEFAULT_FROM,
        to: [to],
        subject,
        text,
    }
    if (html) payload.html = String(html)
    if (process.env.RESEND_REPLY_TO) payload.reply_to = process.env.RESEND_REPLY_TO
    const response = await fetch(RESEND_ENDPOINT, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
    })
    if (!response.ok) {
        let detail = ''
        try {
            const data = await response.json()
            detail = data && data.message ? String(data.message) : ''
        } catch {
            // 忽略响应解析失败
        }
        throw new Error(`邮件发送失败（${response.status}）${detail ? `：${detail}` : ''}`)
    }
    return true
}

function escapeHtml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;')
}

function htmlToText(html) {
    return String(html || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]*>/g, '')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&quot;', '"')
        .replaceAll('&#39;', "'")
        .replaceAll('&amp;', '&')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
}

function replacePlaceholders(text, vars, { escape = false } = {}) {
    return String(text || '').replace(
        /\{(siteName|campaign|prize|email|logo|friendName|friendUrl|reason)\}/g,
        (_, key) => {
            const value = vars[key] ?? ''
            return escape ? escapeHtml(value) : String(value)
        }
    )
}

/** 组合统一版式与指定邮件类型的专属文案，返回 { subject, html, text } */
function renderEmailTemplate(type, localeTemplate, vars) {
    const defaultTemplate = DEFAULT_EMAIL_TEMPLATE.locales.zh
    const source = localeTemplate && localeTemplate.emails && localeTemplate.emails[type]
    const entry = source || defaultTemplate.emails[type]
    let body = String(entry.body || '')
    if (type === 'friendRejected' && !String(vars.reason || '').trim()) {
        // 未填写拒绝原因时，自动去掉包含 {reason} 的整段
        body = body.replace(
            /<p\b[^>]*>(?:(?!<\/p>)[\s\S])*\{reason\}(?:(?!<\/p>)[\s\S])*<\/p>/gi,
            ''
        )
    }
    const subject = replacePlaceholders(entry.subject, vars)
    const heading = replacePlaceholders(entry.heading, vars)
    const content = replacePlaceholders(body, vars, { escape: true })
    const layout = String((localeTemplate && localeTemplate.layoutHtml) || defaultTemplate.layoutHtml)
    const html = layout.replace(
        /\{(heading|content|logo|siteName|campaign|prize|email|friendName|friendUrl|reason)\}/g,
        (match, key) => {
            if (key === 'heading') return escapeHtml(heading)
            if (key === 'content') return content
            if (vars[key] === undefined) return match
            return escapeHtml(vars[key])
        }
    )
    const text = `${heading}\n\n${htmlToText(content)}\n\n—— ${vars.siteName}`
    return { subject, html, text }
}

/** 邮件 Logo 地址：优先 SITE_LOGO 环境变量，默认使用站点 Logo 的绝对地址；相对路径会拼成绝对地址 */
function resolveLogoUrl() {
    const logo = String(process.env.SITE_LOGO || DEFAULT_LOGO_URL).trim()
    if (!logo) return ''
    if (/^https?:\/\//i.test(logo)) return logo
    const rawBase = String(
        process.env.PUBLIC_SITE_URL ||
        process.env.VERCEL_PROJECT_PRODUCTION_URL ||
        process.env.VERCEL_URL ||
        ''
    ).trim()
    if (!rawBase) return logo
    const origin = /^https?:\/\//i.test(rawBase) ? rawBase : `https://${rawBase}`
    return `${origin.replace(/\/+$/, '')}${logo.startsWith('/') ? '' : '/'}${logo}`
}

function baseEmailVars(to) {
    return {
        siteName: process.env.SITE_NAME || 'TianDoHome',
        campaign: '',
        prize: '',
        email: to,
        logo: resolveLogoUrl(),
        friendName: '',
        friendUrl: '',
        reason: '',
    }
}

function resolveLocaleTemplate(template, lang) {
    const locale = normalizeMailLocale(lang)
    const locales = (template && template.locales) || DEFAULT_EMAIL_TEMPLATE.locales
    return locales[locale] || locales.zh
}

/** 抽奖结果通知邮件：按用户站点语言选取模板（统一版式 + lotteryWin / lotteryLose 专属文案） */
export async function sendLotteryResultEmail({ to, campaignName, prize, won, lang }) {
    const template = await getEmailTemplate()
    const localeTemplate = resolveLocaleTemplate(template, lang)
    const vars = {
        ...baseEmailVars(to),
        campaign: campaignName || '',
        prize: prize || '',
    }
    const { subject, html, text } = renderEmailTemplate(won ? 'lotteryWin' : 'lotteryLose', localeTemplate, vars)
    return sendMail({ to, subject, text, html })
}

/** 友链审核结果通知邮件：按申请时站点语言选取模板（统一版式 + friendApproved / friendRejected 专属文案） */
export async function sendFriendReviewEmail({ to, approved, name, url, reason, lang }) {
    const template = await getEmailTemplate()
    const localeTemplate = resolveLocaleTemplate(template, lang)
    const vars = {
        ...baseEmailVars(to),
        friendName: name || '',
        friendUrl: url || '',
        reason: reason || '',
    }
    const { subject, html, text } = renderEmailTemplate(
        approved ? 'friendApproved' : 'friendRejected',
        localeTemplate,
        vars
    )
    return sendMail({ to, subject, text, html })
}
