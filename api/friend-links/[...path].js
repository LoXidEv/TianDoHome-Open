import { handleApi } from '../../server/handler.js'

/**
 * /api/friend-links/* 的 Serverless Function 入口（apply）。
 * 说明：Vercel 对纯静态输出（Vite）项目，位于 api/ 根目录的 catch-all 只匹配单段路径，
 * 多段路径（/api/friend-links/apply）需要各自目录下的 catch-all 文件承接，再统一交给 server/handler.js 分发。
 */
export default async function handler(req, res) {
    return handleApi(req, res)
}
