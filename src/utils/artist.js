/**
 * 将艺术家详细介绍整理为段落数组：
 * 支持字符串数组，或按空行分段的字符串。
 */
export function artistParagraphs(detail) {
    if (Array.isArray(detail)) {
        return detail.map((item) => String(item || '').trim()).filter(Boolean)
    }
    if (typeof detail === 'string' && detail.trim()) {
        return detail
            .split(/\n{2,}/)
            .map((item) => item.trim())
            .filter(Boolean)
    }
    return []
}
