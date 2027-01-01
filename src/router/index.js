import { createRouter, createWebHistory } from 'vue-router'
import Home from '@/views/Home.vue'
import NotFound from '@/views/NotFound.vue'
import { i18n } from '@/i18n/i18n'
import config from '@/config'
import { getToken } from '@/utils/api'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    // 全站内容集中在单页，其余导航通过 hash 定位到对应区块
    { path: '/', name: 'home', component: Home, meta: { titleKey: 'navbar.home' } },
    // 音乐页（Bravais 墙面风格，按需加载）
    {
      path: '/music',
      name: 'music',
      component: () => import('@/views/MusicWallPage.vue'),
      // 全窗口墙面页面，不显示全站页脚
      meta: { titleKey: 'title.music', hideFooter: true }
    },
    // 签名墙：全屏宇宙主题，展示访客手写签名与留言
    {
      path: '/signatures',
      name: 'signatures',
      component: () => import('@/views/SignaturesPage.vue'),
      // 全窗口页面，不显示全站页脚
      meta: { titleKey: 'title.signatures', hideFooter: true }
    },
    // 博客：文章墙 + 文章详情
    {
      path: '/blog',
      name: 'blog',
      component: () => import('@/views/BlogPage.vue'),
      // 全窗口墙面页面，不显示全站页脚
      meta: { titleKey: 'blog.title', hideFooter: true }
    },
    {
      path: '/blog/:id',
      name: 'blog-post',
      component: () => import('@/views/BlogPostPage.vue'),
      meta: { titleKey: 'blog.detailTitle' }
    },
    // 朋友圈：聚合后台订阅的 RSS 文章（沿用博客全窗口模块化拼贴布局）
    {
      path: '/friends',
      name: 'friends',
      component: () => import('@/views/FriendsPage.vue'),
      meta: { titleKey: 'friends.title', hideFooter: true }
    },
    // 后台管理系统（全屏桌面端布局：隐藏站点背景 / 导航栏 / 页脚）
    {
      path: '/dashboard',
      name: 'dashboard',
      component: () => import('@/views/DashboardPage.vue'),
      meta: { titleKey: 'dashboard.title', fullscreen: true, hideFooter: true }
    },
    // 兼容旧的站内路径：重定向到单页对应区块
    { path: '/about', redirect: { path: '/', hash: '#about' } },
    { path: '/projects', redirect: { path: '/', hash: '#projects' } },
    { path: '/resources', redirect: { path: '/', hash: '#resources' } },
    { path: '/contact', redirect: { path: '/', hash: '#contact' } },
    { path: '/friend', redirect: { path: '/', hash: '#friend' } },
    { path: '/donate', redirect: { path: '/', hash: '#donate' } },
    {
      path: '/:pathMatch(.*)*',
      name: 'notfound',
      component: NotFound,
      meta: { titleKey: 'notfound.title' }
    },
  ],
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash) return { el: to.hash, behavior: 'smooth', top: 24 }
    return { top: 0, behavior: 'smooth' }
  }
})

router.beforeEach(() => {
  document.title = i18n.global.t(config.site.titleKey)
})

/**
 * 空闲时预取各独立页面的代码块：切换页面时不必等待按需加载，
 * 配合各页面「先跳转、以顶部面包屑提示正在请求数据」的加载方式，切换即时生效。
 */
export function prefetchRouteViews() {
  if (typeof window === 'undefined') return
  const run = () => {
    const loaders = [
      () => import('@/views/MusicWallPage.vue'),
      () => import('@/views/SignaturesPage.vue'),
      () => import('@/views/BlogPage.vue'),
      () => import('@/views/BlogPostPage.vue'),
      () => import('@/views/FriendsPage.vue'),
    ]
    // 后台页体积较大，仅在已登录（存在后台令牌）时预取
    if (getToken()) loaders.push(() => import('@/views/DashboardPage.vue'))
    loaders.forEach((load) => {
      try {
        Promise.resolve(load()).catch(() => {})
      } catch {
        // 预取失败不影响正常按需加载
      }
    })
  }
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 3000 })
  } else {
    window.setTimeout(run, 1500)
  }
}

export default router
