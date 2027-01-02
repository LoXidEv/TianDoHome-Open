/**
 * 密码传输保护：
 * - 登录 / 修改密码时先在浏览器端对密码做 SHA-256 预哈希（附带域分离前缀），
 *   请求体只携带哈希值，密码明文不会出现在网络传输与访问日志中；
 * - 服务端 server/auth.js 使用同一算法校验（前缀与服务端保持一致）。
 */
const PASSWORD_HASH_PREFIX = 'tiandohome:v1:'

export async function hashPasswordForTransport(password) {
    const subtle = globalThis.crypto && globalThis.crypto.subtle
    if (!subtle) {
        throw new Error('当前环境不支持安全加密，请通过 HTTPS 访问后再试')
    }
    const data = new TextEncoder().encode(`${PASSWORD_HASH_PREFIX}${String(password ?? '')}`)
    const digest = await subtle.digest('SHA-256', data)
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
