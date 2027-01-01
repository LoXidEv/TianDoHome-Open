import { handleApi } from '../../server/handler.js'

/**
 * /api/auth/* 的 Serverless Function 入口（/api/auth/login、/api/auth/me、/api/auth/change-password）。
 * 说明：Vercel 对纯静态输出（Vite）项目，位于 api/ 根目录的 catch-all 只匹配单段路径，
 * 多段路径需要各自目录下的 catch-all 文件承接，再统一交给 server/handler.js 分发。
 * 这样 /api 下共 4 个函数，满足 Vercel Hobby 计划最多 12 个 Serverless Functions 的限制。
 */
export default async function handler(req, res) {
    return handleApi(req, res)
}
