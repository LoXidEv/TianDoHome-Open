import http from 'node:http'
import { handleApi } from './handler.js'
import { storageDriver } from './storage.js'

/**
 * 独立 API 服务（前后端分离部署时使用）：
 *   node server/index.js
 * 默认监听 PORT（4000），前端通过 VITE_API_BASE 指向该服务。
 */
const port = Number(process.env.PORT || 4000)

const server = http.createServer((req, res) => {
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
})

server.listen(port, () => {
    console.log(`[api] TianDoHome API 已启动：http://localhost:${port}`)
    console.log(`[api] 存储驱动：${storageDriver()}`)
})
