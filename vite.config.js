import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import { createApiMiddleware } from './server/dev-middleware.js'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    {
      // 本地开发 / 预览时直接挂载与 Vercel Functions 相同的 API 处理逻辑
      name: 'tiandohome-local-api',
      configureServer(server) {
        server.middlewares.use(createApiMiddleware())
      },
      configurePreviewServer(server) {
        server.middlewares.use(createApiMiddleware())
      },
    },
    vue({
      template: {
        compilerOptions: {
          // 所有以 mdui- 开头的标签名都是 mdui 组件
          isCustomElement: (tag) => tag.startsWith('mdui-'),
        },
      },
    }),
    vueDevTools(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  }
})
