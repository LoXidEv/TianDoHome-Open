import { handleApi } from './handler.js'

/** Vite 开发 / 预览服务器中间件：把 /api/* 与 /feed.xml 转给同一套 API 处理函数 */
export function createApiMiddleware() {
    return (req, res, next) => {
        const pathname = String(req.url || '').split('?')[0]
        if (!pathname.startsWith('/api/') && pathname !== '/feed.xml') {
            next()
            return
        }
        handleApi(req, res).catch((error) => {
            console.error('[api]', error)
            if (!res.headersSent) {
                res.statusCode = 500
                res.setHeader('Content-Type', 'application/json; charset=utf-8')
                res.end(JSON.stringify({ error: '服务器内部错误' }))
            } else {
                res.end()
            }
        })
    }
}
