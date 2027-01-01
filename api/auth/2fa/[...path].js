import { handleApi } from '../../../server/handler.js'

/**
 * /api/auth/2fa/* 的 Serverless Function 入口（setup / enable / disable）。
 * 说明：Vercel 对纯静态输出（Vite）项目，每一级 catch-all 只承接该目录下的一段路径，
 * 因此 /api/auth/2fa/setup 这类更深一层的路径需要单独的目录级 catch-all 承接，
 * 再统一交给 server/handler.js 分发（前端同时提供单段别名 /api/auth/2fa-setup 等）。
 */
export default async function handler(req, res) {
    return handleApi(req, res)
}
