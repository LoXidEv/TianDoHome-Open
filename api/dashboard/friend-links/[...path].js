import { handleApi } from '../../../server/handler.js'

/**
 * /api/dashboard/friend-links/* 的 Serverless Function 入口（review / applications）。
 * 说明：Vercel 对纯静态输出（Vite）项目，每一级 catch-all 只匹配该目录下的一段路径，
 * /api/dashboard/friend-links/review 这类两级路径需要再下一级目录的 catch-all 文件承接，
 * 再统一交给 server/handler.js 分发。
 */
export default async function handler(req, res) {
    return handleApi(req, res)
}
