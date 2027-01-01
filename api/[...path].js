import { handleApi } from '../server/handler.js'

/**
 * 根级接口（/api/health、/api/posts、/api/feed、/api/codetime、/api/signatures、/api/friends、/api/friend-links）的 Serverless Function 入口；
 * 多段路径（/api/auth/*、/api/dashboard/*、/api/signatures/*、/api/friend-links/*、/api/dashboard/friend-links/*）
 * 由各自目录下的 [...path].js 承接（Vercel 每一级 catch-all 只匹配一段路径），全部统一交给 server/handler.js 按 req.url 分发。
 * 这样 /api 下共 7 个函数，满足 Vercel Hobby 计划「单个部署最多 12 个 Serverless Functions」的限制。
 */
export default async function handler(req, res) {
    return handleApi(req, res)
}
