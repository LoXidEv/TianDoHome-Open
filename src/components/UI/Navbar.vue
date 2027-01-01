<script>
import SelLang from './SelLang.vue';
import MusicPlayer from './MusicPlayer.vue';
import SignatureStudio from '@/components/SignatureStudio.vue';
import config from '@/config';
import {
    scrollMotionEnabled,
    scrollMotionAnswered,
    setScrollMotion,
} from '@/utils/motionPreference';
import { parallaxViewEnabled, setParallaxView } from '@/utils/parallaxView';
import { authToken } from '@/utils/api';

export default {
    components: {
        SelLang,
        MusicPlayer,
        SignatureStudio
    },
    data() {
        return {
            isMenu: false,
            // 签名墙页面：导航栏「去签名」按钮与吸附在导航栏上方的手写画板
            signatureOpen: false,
            activeId: 'home',
            assets: config.assets,
            // 展开菜单中当前展开分类的站内路由 key（同一时间只展开一个）
            openRouteKey: '',
            // 路由切换面板（点击导航栏「切换页面」按钮后在 navbar 上方展开整条可操作滑轨）
            routePanelOpen: false,
            routePick: 0,
            routeDragRatio: 0,
            routeDragging: false,
            // 动态导航的滑动高亮块：就位后才启用过渡，避免首帧从左侧滑入
            indicatorReady: false,
            indicatorStyle: {
                width: '0px',
                height: '0px',
                transform: 'translate(0px, 0px)',
            },
        }
    },
    watch: {
        activeId() {
            this.updateIndicator()
        },
        // 打开菜单时自动展开当前所在路由的分类，其余保持折叠
        isMenu(open) {
            if (!open) return
            this.routePanelOpen = false
            const current = this.menuRoutes.find(route => route.key === this.currentRouteKey)
            this.openRouteKey = current && current.sections.length ? current.key : ''
        },
        // 路由切换（首页 ↔ 独立页面）时以新路径为校准值重新计算主面板
        '$route.path'() {
            this.routePanelOpen = false
            this.signatureOpen = false
            this.updateActiveSection()
            this.updateIndicator()
            // 进入签名墙且存在未完成草稿时自动展开画板，刷新后可直接继续
            if (this.isSignaturePage && this.hasSignatureDraft()) this.signatureOpen = true
        },
        // 锚点跳转（如 /#support）时同步刷新高亮分类
        '$route.hash'() {
            this.routePanelOpen = false
            this.updateActiveSection()
            this.updateIndicator()
        }
    },
    computed: {
        navbarLinkConfig() {
            return config.navbar.map(item => {
                const isLink = item.type === 'external'
                // page：站内独立页面（如 /music），不映射到首页区块锚点
                const isPage = item.type === 'page'
                // 单页模式下，站内导航改为定位到页面区块
                const section = isLink || isPage ? '' : (item.path === '/' ? 'home' : item.path.replace(/^\//, ''))
                return {
                    name: item.nameKey ? this.$t(item.nameKey) : (item.name || item.id),
                    id: item.id,
                    path: item.path,
                    to: isLink || isPage ? item.path : `/#${section}`,
                    section,
                    isLink,
                    isPage,
                    isMenu: !!item.menuOnly,
                }
            })
        },
        navGroupConfig() {
            return (config.navGroups || []).map(group => ({
                ...group,
                name: this.$t(group.nameKey),
                to: `/#${group.section}`,
            }))
        },
        // 底部导航动态展示：首尾分类 + 当前分类及相邻分类
        visibleNavGroups() {
            const total = this.navGroupConfig.length
            if (!total) return []
            let current = this.navGroupConfig.findIndex(group => group.section === this.activeId)
            if (current < 0) current = 0
            const keep = new Set([0, total - 1, current - 1, current, current + 1])
            return this.navGroupConfig.filter((_, index) => keep.has(index))
        },
        // 当前路由：作为主面板的校准值（'/' 为单页首页，其余为独立页面）
        currentPath() {
            const path = this.$route.path || '/'
            return path.length > 1 ? path.replace(/\/+$/, '') : '/'
        },
        isHomePage() {
            return this.currentPath === '/'
        },
        // 签名墙页面才显示「去签名」与手写画板
        isSignaturePage() {
            return this.currentPath === '/signatures'
        },
        // 已登录后台且不在后台页时，导航栏展示后台入口
        showDashboardEntry() {
            return Boolean(authToken.value) && this.currentPath !== '/dashboard'
        },
        // 站内独立页面入口（如 /music、/blog）：统一进入「切换页面」滑轨（menuOnly 不再将其排除）
        pageNavLinks() {
            return this.navbarLinkConfig.filter(item => item.isPage)
        },
        // 可滚动的区块导航只在首页存在；其它页面没有滚动导航
        mainNavItems() {
            if (!this.isHomePage) return []
            return this.visibleNavGroups.map(group => ({ id: group.id, name: group.name, to: group.to }))
        },
        // 「切换页面」滑轨的路由列表：首页 + 全部独立页面（音乐 / 博客 / 签名墙）
        routeNavLinks() {
            return [
                { id: 'home', name: this.$t('navbar.home'), path: '/', to: '/' },
                ...this.pageNavLinks,
            ]
        },
        // 当前路由 key：首页统一为 '/'，独立页面为自身路径
        currentRouteKey() {
            return this.isHomePage ? '/' : this.currentPath
        },
        // 当前路由在滑轨上的停靠序号
        activeRouteIndex() {
            return this.routeNavLinks.findIndex(item => this.isRouteActive(item))
        },
        // 滑轨滑块位置（拖动时跟随指针，松手后吸附到最近路由档位）
        routeThumbRatio() {
            return this.routeDragging ? this.routeDragRatio : this.routeRatioOf(this.routePick)
        },
        // 文字滑块的位置与高亮裁剪范围（两者保持完全同步）
        routeThumbStyle() {
            const total = this.routeNavLinks.length || 1
            const width = 100 / total
            const left = this.routeThumbRatio * (100 - width)
            return {
                '--route-left': `${left}%`,
                '--route-width': `${width}%`,
                '--route-clip-right': `${Math.max(0, 100 - left - width)}%`,
            }
        },
        // 首页路由下的分类标题：由 layout 的 section 决定，直接链接到对应锚点
        homeSections() {
            return (config.layout || [])
                .filter(section => section && section.type === 'section' && section.enabled !== false)
                .map(section => ({
                    id: section.id,
                    name: section.titleKey
                        ? this.$t(section.titleKey)
                        : (section.title || section.id),
                    to: `/#${section.id}`,
                }))
        },
        // 展开菜单的「站内」：只保留会改变路由的入口（首页 / 独立页面），
        // 每个路由下的分类标题折叠展示，可随手展开并直接前往
        menuRoutes() {
            const routes = []
            const internal = this.navbarLinkConfig.filter(item => !item.isLink && !item.isPage)
            const homeEntry = internal.find(item => item.path === '/') || internal[0]
            if (homeEntry) {
                routes.push({
                    key: '/',
                    name: homeEntry.name,
                    to: '/',
                    sections: this.homeSections,
                })
            }
            this.navbarLinkConfig.filter(item => item.isPage).forEach(item => {
                routes.push({
                    key: item.path,
                    name: item.name,
                    to: item.path,
                    sections: [],
                })
            })
            return routes
        },
        // 是否显示滚动动效询问框（回答过或系统已减弱动效时不再询问）
        motionTipVisible() {
            const prefersReduced = typeof window !== 'undefined' &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches
            return !scrollMotionAnswered.value && !prefersReduced
        },
        scrollMotionOn() {
            return scrollMotionEnabled.value
        },
        parallaxViewOn() {
            return parallaxViewEnabled.value
        }
    },
    mounted() {
        this.updateActiveSection()
        this.updateIndicator()
        if (this.isSignaturePage && this.hasSignatureDraft()) this.signatureOpen = true
        window.addEventListener('scroll', this.onScroll, { passive: true })
        // 点击菜单卡片 / 路由切换面板以外的区域自动收起（按钮与内部不触发）
        this._onDocPointerDown = event => {
            const target = event.target
            if (!(target instanceof Element)) return
            if (this.routePanelOpen && !target.closest('.nav_route_anchor')) {
                this.routePanelOpen = false
            }
            if (this.signatureOpen && !target.closest('.sig_studio, .nav_signature_btn')) {
                this.signatureOpen = false
            }
            if (!this.isMenu) return
            if (target.closest('.navbar_menu, .navbar_item_button')) return
            this.isMenu = false
        }
        document.addEventListener('pointerdown', this._onDocPointerDown)
        // 文案宽度变化（语言切换、字体加载、换行）时重新贴合高亮块
        if (window.ResizeObserver && this.$refs.navItemsEl) {
            this._navObserver = new ResizeObserver(() => this.updateIndicator())
            this._navObserver.observe(this.$refs.navItemsEl)
        }
    },
    beforeUnmount() {
        window.removeEventListener('scroll', this.onScroll)
        if (this._onDocPointerDown) document.removeEventListener('pointerdown', this._onDocPointerDown)
        if (this._scrollRaf) cancelAnimationFrame(this._scrollRaf)
        if (this._navObserver) this._navObserver.disconnect()
    },
    methods: {
        answerMotion(enabled) {
            setScrollMotion(enabled)
        },
        toggleScrollMotion() {
            setScrollMotion(!scrollMotionEnabled.value)
        },
        toggleParallaxView() {
            setParallaxView(!parallaxViewEnabled.value)
        },
        // 导航跳转时自动退出欣赏视差模式，直接回到内容
        exitParallaxView() {
            if (parallaxViewEnabled.value) setParallaxView(false)
        },
        MenuClick(item) {
            // 只有真正跳转时才退出欣赏视差；单纯开合菜单不退出
            if (item) {
                this.exitParallaxView()
                if (item.isLink) {
                    window.open(item.path, '_blank')
                } else {
                    this.$router.push(item.to)
                }
            }
            this.isMenu = !this.isMenu
        },
        // 站内路由行：有分类标题时折叠 / 展开；不是当前路由时同时导航过去
        toggleMenuRoute(route) {
            this.exitParallaxView()
            const expanded = this.openRouteKey === route.key
            if (route.sections.length) {
                this.openRouteKey = expanded ? '' : route.key
                if (this.currentRouteKey === route.key) return
            }
            this.$router.push(route.to)
            if (!route.sections.length) this.isMenu = false
        },
        // 分类标题：直接前往对应区块并收起菜单
        goMenuSection(section) {
            this.exitParallaxView()
            this.isMenu = false
            this.$router.push(section.to)
        },
        // 滚动时按区块位置高亮当前导航项
        onScroll() {
            if (this._scrollRaf) return
            this._scrollRaf = requestAnimationFrame(() => {
                this._scrollRaf = null
                this.updateActiveSection()
            })
        },
        updateActiveSection() {
            // 独立页面：直接以当前路径为校准值，命中对应导航项（如 /music）
            if (!this.isHomePage) {
                const match = this.navbarLinkConfig.find(item => item.path === this.currentPath)
                this.activeId = match ? match.id : ''
                return
            }
            const lastGroup = this.navGroupConfig[this.navGroupConfig.length - 1]
            // 滚动到底部时直接高亮最后一个分类（末尾区块较短、顶端无法到达 40% 锚点）
            const atBottom =
                window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
            if (lastGroup && atBottom) {
                this.activeId = lastGroup.section
                return
            }
            const anchor = window.innerHeight * 0.4
            let current = this.navGroupConfig[0]?.section || 'home'
            for (const group of this.navGroupConfig) {
                const el = document.getElementById(group.section)
                if (!el) continue
                if (el.getBoundingClientRect().top <= anchor) current = group.section
            }
            this.activeId = current
        },
        isRouteActive(item) {
            if (item.path === '/') return this.isHomePage
            return this.currentPath === item.path || this.currentPath.startsWith(item.path + '/')
        },
        routeRatioOf(index) {
            const total = this.routeNavLinks.length
            if (total <= 1) return 0
            return Math.min(1, Math.max(0, index / (total - 1)))
        },
        syncRoutePick() {
            this.routePick = this.activeRouteIndex >= 0 ? this.activeRouteIndex : 0
            this.routeDragRatio = this.routeRatioOf(this.routePick)
        },
        toggleRoutePanel() {
            if (!this.routePanelOpen) this.syncRoutePick()
            this.routePanelOpen = !this.routePanelOpen
        },
        toggleSignatureStudio() {
            this.isMenu = false
            this.routePanelOpen = false
            this.signatureOpen = !this.signatureOpen
        },
        // 本地是否存在未完成的签名草稿或待填写抽奖邮箱的提交结果（刷新 / 重新打开后自动恢复）
        hasSignatureDraft() {
            try {
                const pendingRaw = localStorage.getItem('tian:signature-pending')
                if (pendingRaw) {
                    const pending = JSON.parse(pendingRaw)
                    if (
                        pending &&
                        pending.signatureId &&
                        pending.reward &&
                        Number(pending.deadline) > Date.now()
                    ) {
                        return true
                    }
                }
                const raw = localStorage.getItem('tian:signature-draft')
                if (!raw) return false
                const draft = JSON.parse(raw)
                if (!draft || typeof draft !== 'object') return false
                return Boolean(
                    (Array.isArray(draft.strokes) && draft.strokes.length) ||
                        draft.message ||
                        draft.token
                )
            } catch {
                return false
            }
        },
        updateRoutePickFromEvent(event) {
            const el = this.$refs.routeSliderEl
            const total = this.routeNavLinks.length
            if (!el || !total) return
            const rect = el.getBoundingClientRect()
            const contentLeft = rect.left + el.clientLeft
            const width = el.clientWidth
            const thumbWidth = width / total
            const travel = width - thumbWidth
            const ratio = travel > 0 ? (event.clientX - contentLeft - thumbWidth / 2) / travel : 0
            this.routeDragRatio = Math.min(1, Math.max(0, ratio))
            this.routePick = total <= 1 ? 0 : Math.round(this.routeDragRatio * (total - 1))
        },
        onRoutePointerDown(event) {
            if (!this.routeNavLinks.length) return
            this.routeDragging = true
            event.currentTarget.setPointerCapture?.(event.pointerId)
            this.updateRoutePickFromEvent(event)
        },
        onRoutePointerMove(event) {
            if (!this.routeDragging) return
            this.updateRoutePickFromEvent(event)
        },
        onRoutePointerUp(event) {
            if (!this.routeDragging) return
            this.routeDragging = false
            event.currentTarget.releasePointerCapture?.(event.pointerId)
            this.goRoute(this.routePick)
        },
        stepRoute(delta) {
            const total = this.routeNavLinks.length
            if (!total) return
            this.routePick = Math.min(total - 1, Math.max(0, this.routePick + delta))
            this.routeDragRatio = this.routeRatioOf(this.routePick)
        },
        goRoute(index) {
            const item = this.routeNavLinks[index]
            if (!item) return
            this.exitParallaxView()
            this.routePanelOpen = false
            if (!this.isRouteActive(item)) this.$router.push(item.to)
        },
        // 高亮滑块贴合当前导航项：滚动切换分类时平滑滑动过去
        updateIndicator() {
            this.$nextTick(() => {
                const container = this.$refs.navItemsEl
                if (!container) return
                const el = this.activeId
                    ? container.querySelector(`.navbar_item[data-nav-id="${this.activeId}"]`)
                    : null
                // 当前入口不在主面板（如独立页面隐藏了自身入口）时收起高亮块
                if (!el) {
                    this.indicatorReady = false
                    this.indicatorStyle = {
                        width: '0px',
                        height: '0px',
                        transform: 'translate(0px, 0px)',
                    }
                    return
                }
                this.indicatorStyle = {
                    width: `${el.offsetWidth}px`,
                    height: `${el.offsetHeight}px`,
                    transform: `translate(${el.offsetLeft}px, ${el.offsetTop}px)`,
                }
                if (!this.indicatorReady) {
                    requestAnimationFrame(() => {
                        this.indicatorReady = true
                    })
                }
            })
        }
    }
}
</script>

<template>
    <div class="navbar_container">
        <Transition name="menu">
            <div class="navbar_menu" v-if="isMenu">
                <div class="menu_banner">
                    <img :src="assets.logo" :alt="$t('website.name')" class="menu_banner_logo">
                    <div class="menu_banner_text">
                        <div>{{ $t('website.name') }}</div>
                        <div class="menu_banner_text_subtitle">
                            {{ $t('website.slogan') }}
                        </div>
                    </div>
                    <button type="button" class="menu_close" :aria-label="$t('music.close')"
                        @click="isMenu = false">×</button>
                </div>
                <div class="menu_content">
                    <div class="menu_item_container">
                        <div class="menu_item_title">{{ $t('navbar.menu.inside') }}</div>
                        <div v-for="route in menuRoutes" :key="route.key" class="menu_route">
                            <button type="button" class="menu_item menu_route_btn"
                                :aria-expanded="route.sections.length ? openRouteKey === route.key : undefined"
                                @click="toggleMenuRoute(route)">
                                <span>{{ route.name }}</span>
                                <span v-if="route.sections.length" class="menu_route_arrow"
                                    :class="{ is_open: openRouteKey === route.key }" aria-hidden="true">▾</span>
                            </button>
                            <!-- 该路由下的分类标题：折叠展示，点击直接前往 -->
                            <div v-if="route.sections.length" v-show="openRouteKey === route.key" class="menu_sub">
                                <button v-for="section in route.sections" :key="section.id" type="button"
                                    class="menu_item menu_sub_item" @click="goMenuSection(section)">
                                    {{ section.name }}
                                </button>
                            </div>
                        </div>
                    </div>
                    <div class="menu_item_container">
                        <div class="menu_item_title">{{ $t('navbar.menu.outside') }}</div>
                        <div v-for="item in navbarLinkConfig.filter(item => item.isLink)" :key="item.id">
                            <button @click="MenuClick(item)" class="menu_item">
                                {{ item.name }}
                            </button>
                        </div>
                    </div>
                </div>
                <hr>
                <!-- 单独占一行，避免语言列表展开时被挤出视野 -->
                <div class="menu_motion_row">
                    <div class="menu_switch">
                        <span class="menu_switch_label">{{ $t('motion.toggle') }}</span>
                        <button type="button" class="menu_switch_btn" role="switch" :aria-checked="scrollMotionOn"
                            :aria-label="$t('motion.toggle')" @click="toggleScrollMotion">
                            <span class="menu_switch_track" :class="{ is_on: scrollMotionOn }" aria-hidden="true">
                                <span class="menu_switch_thumb"></span>
                            </span>
                        </button>
                    </div>
                    <div class="menu_switch">
                        <span class="menu_switch_label">{{ $t('parallaxView.toggle') }}</span>
                        <button type="button" class="menu_switch_btn" role="switch" :aria-checked="parallaxViewOn"
                            :aria-label="$t('parallaxView.toggle')" @click="toggleParallaxView">
                            <span class="menu_switch_track" :class="{ is_on: parallaxViewOn }" aria-hidden="true">
                                <span class="menu_switch_thumb"></span>
                            </span>
                        </button>
                    </div>
                </div>
                <div class="menu_toolbar">
                    <SelLang />
                </div>
            </div>
        </Transition>

        <!-- 动效设置与 navbar 包在一起，入场动画与悬停位移完全同步 -->
        <div class="navbar_body">
            <div v-if="motionTipVisible" class="motion_tip animate__animated animate__fadeIn animate__delay-1s"
                aria-live="polite">
                <button type="button" class="motion_tip_short" aria-haspopup="dialog">
                    {{ $t('motion.short') }}
                </button>
                <div class="motion_tip_panel">
                    <div class="motion_tip_text">{{ $t('motion.tip') }}</div>
                    <div class="motion_tip_actions">
                        <button type="button" class="motion_tip_btn" @click="answerMotion(false)">
                            {{ $t('motion.disable') }}
                        </button>
                        <button type="button" class="motion_tip_btn motion_tip_btn_primary" @click="answerMotion(true)">
                            {{ $t('motion.keep') }}
                        </button>
                    </div>
                </div>
            </div>

            <!-- 手写签名画板：吸附在导航栏正上方，点击「去签名」从导航栏位置上划弹出 -->
            <Transition name="sig_studio">
                <SignatureStudio v-if="isSignaturePage && signatureOpen" @close="signatureOpen = false" />
            </Transition>

            <div class="loxi_navbar animate__animated animate__fadeIn animate__delay-1s">
                <button :class="'navbar_item_button ' + (isMenu ? 'button_hover' : '')" @click="MenuClick()">
                    <img :src="assets.menuIcon" alt="Menu" class="navbar_item_button_icon">
                </button>
                <MusicPlayer :menu-open="isMenu" @open="isMenu = false" />
                <div v-show="mainNavItems.length" ref="navItemsEl" class="navbar_items">
                    <span v-if="mainNavItems.length" class="navbar_indicator"
                        :class="{ is_ready: indicatorReady }" :style="indicatorStyle" aria-hidden="true"></span>
                    <div v-for="item in mainNavItems" :key="item.id">
                        <RouterLink :to="item.to" :data-nav-id="item.id" @click="exitParallaxView"
                            :class="'navbar_item ' + (activeId === item.id ? 'focus' : '')">
                            {{ item.name }}
                        </RouterLink>
                    </div>
                </div>
                <!-- 没有滚动导航时隐藏分割线，只保留右侧的路由跳转链接 -->
                <div v-show="mainNavItems.length" class="navbar_item_divided"></div>
                <!-- 会改变路由的站内链接：合并为一个「切换页面」按钮，上方展开整条可操作滑轨 -->
                <div v-if="routeNavLinks.length" class="nav_route_anchor">
                    <Transition name="nav_route_panel">
                        <div v-if="routePanelOpen" class="nav_route_panel">
                            <span class="nav_route_panel_title">{{ $t('navbar.switchPage') }}</span>
                            <div ref="routeSliderEl" class="nav_route_slider" :class="{ is_dragging: routeDragging }"
                                :style="routeThumbStyle" role="slider" aria-orientation="horizontal"
                                :aria-valuemin="0" :aria-valuemax="Math.max(0, routeNavLinks.length - 1)"
                                :aria-valuenow="routePick" :aria-valuetext="routeNavLinks[routePick]?.name || ''"
                                tabindex="0" @pointerdown="onRoutePointerDown" @pointermove="onRoutePointerMove"
                                @pointerup="onRoutePointerUp" @pointercancel="onRoutePointerUp"
                                @keydown.left.prevent="stepRoute(-1)" @keydown.right.prevent="stepRoute(1)"
                                @keydown.enter.prevent="goRoute(routePick)">
                                <!-- 路由文字始终显示在轨道内；滑块覆盖到的区域文字变主题色 -->
                                <span class="nav_route_slider_labels" aria-hidden="true">
                                    <span v-for="item in routeNavLinks" :key="'route-' + item.id"
                                        class="nav_route_label">
                                        {{ item.name }}
                                    </span>
                                </span>
                                <span class="nav_route_slider_labels nav_route_slider_labels_active"
                                    aria-hidden="true">
                                    <span v-for="item in routeNavLinks" :key="'route-active-' + item.id"
                                        class="nav_route_label">
                                        {{ item.name }}
                                    </span>
                                </span>
                                <span class="nav_route_slider_thumb" aria-hidden="true"></span>
                            </div>
                        </div>
                    </Transition>
                    <button type="button" class="nav_route_switch" :class="{ active: routePanelOpen }"
                        :aria-expanded="routePanelOpen" @click="toggleRoutePanel">
                        {{ $t('navbar.switchPage') }}
                    </button>
                </div>
                <!-- 已登录时展示后台入口，方便快速进入后台操作 -->
                <RouterLink v-if="showDashboardEntry" to="/dashboard" class="nav_route_switch nav_dashboard_btn"
                    @click="exitParallaxView">
                    {{ $t('navbar.dashboard') }}
                </RouterLink>
                <!-- 签名墙页面：固定吸附在导航栏上的「去签名」按钮 -->
                <button v-if="isSignaturePage" type="button" class="nav_signature_btn"
                    :class="{ active: signatureOpen }" :aria-expanded="signatureOpen"
                    @click="toggleSignatureStudio">
                    {{ $t('signature.studio.open') }}
                </button>
                <div v-for="item in navbarLinkConfig.filter(item => item.isLink && !item.isMenu)" :key="'link-' + item.id">
                    <a :href="item.path" target="_blank"
                        :class="'navbar_item_link ' + (($route.path == item.path) ? 'focus' : '')"
                        style="cursor: pointer;">
                        {{ item.name }}
                    </a>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
hr {
    margin: 10px 0;
    border: none;
    height: 2px;
    background-color: #e0e0e0;
}

.menu_toolbar {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
}

.menu_motion_row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-start;
    gap: 8px 12px;
    margin-bottom: 8px;
}

.menu_content {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr 1fr;
    gap: 10px;
}

.menu_item_container {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.menu_item_title {
    font-size: 14px;
    margin-bottom: 2px;
    color: #7a7a7a;
}

.menu_item {
    width: 100%;
    font-family: 'GenSenRounded-R';
    font-size: 14px;
    color: var(--text-color);
    text-align: left;
    border-radius: 6px;
    transition: var(--transition-base);
    cursor: pointer;
    background-color: transparent;
    border: none;
    padding: 2px 0;

    &:hover {
        color: var(--theme-color);
        /* 悬停时仅左侧缩进，右侧保持原样 */
        padding: 2px 0 2px 8px;
        background-color: var(--navbar-hover);
    }
}

/* ===== 站内路由 + 折叠分类 ===== */
.menu_route {
    display: flex;
    flex-direction: column;
}

.menu_route_btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    text-align: left;
}

.menu_route_arrow {
    flex-shrink: 0;
    font-size: 11px;
    color: #9a9a9a;
    transition: transform 0.2s var(--ease-out), color 0.2s var(--ease-out);
}

.menu_route_arrow.is_open {
    color: var(--theme-color);
    transform: rotate(180deg);
}

.menu_sub {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 2px 0 4px;
    padding-left: 10px;
    border-left: 2px solid var(--theme-color-3);
}

.menu_sub_item {
    font-size: 13px;
    color: #6f6f6f;
    text-align: left;
}

.menu_banner {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;
}

.menu_banner_logo {
    box-sizing: border-box;
    width: 40px;
    height: 40px;
    padding: 5px;
    object-fit: contain;
    background-color: var(--logo-background);
    border-radius: var(--border-radius);
    /* box-shadow: rgba(0, 0, 0, 0.16) 0px 1px 4px; */
}

.menu_banner_text {
    flex: 1;
    min-width: 0;
}

.menu_close {
    flex-shrink: 0;
    align-self: flex-start;
    width: 24px;
    height: 24px;
    padding: 0;
    border: none;
    border-radius: 8px;
    background-color: transparent;
    color: #7a7a7a;
    font-size: 16px;
    line-height: 1;
    cursor: pointer;
    transition: var(--transition-base);
}

.menu_close:hover {
    color: var(--theme-color);
    background-color: var(--navbar-hover);
}

.menu_banner_text_subtitle {
    font-size: 12px;
    color: #7a7a7a;
}

.navbar_menu {
    background-color: var(--background-color-navbar);
    border-radius: var(--border-radius);
    box-shadow: rgba(0, 0, 0, 0.16) 0px 1px 4px;
    -webkit-backdrop-filter: blur(2px);
    backdrop-filter: blur(2px);
    max-width: 100%;
    width: 400px;
    padding: 12px 16px;
    margin-bottom: var(--navbar-popup-gap);
}

.menu-enter-active {
    transition: opacity var(--duration-base) ease, transform var(--duration-base) var(--ease-out);
}

.menu-leave-active {
    transition: opacity var(--duration-fast) ease, transform var(--duration-fast) var(--ease-in-out);
}

.menu-enter-from,
.menu-leave-to {
    opacity: 0;
    transform: translateY(12px);
}

.navbar_item_button {
    font-family: 'GenSenRounded-R';
    background-color: transparent;
    border: none;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 4px;
    border-radius: var(--border-radius);
    transition: var(--transition-base);

    &:hover {
        background-color: var(--navbar-hover-2);
    }
}

.button_hover {
    background-color: var(--navbar-hover-2);
}

.navbar_item_button_icon {
    width: 24px;
    height: 24px;
}

.navbar_item_divided {
    width: 2px;
    border-radius: var(--border-radius);
    height: 20px;
    margin-left: 6px;
    background-color: #e0e0e0;
}

.navbar_item_link {
    font-family: 'GenSenRounded-R';
    text-decoration: none;
    font-size: 14px;
    color: var(--text-color);
    padding: 4px 8px;
    border-radius: var(--border-radius);
    width: fit-content;
    transition: var(--transition-base);

    &:hover {
        color: var(--theme-color);
        text-decoration: underline;
    }
}

/* ===== 切换页面按钮 + 上方整条可操作滑轨 ===== */
.nav_route_anchor {
    display: flex;
}

/* 签名墙「去签名」按钮：与「切换页面」按钮保持同一套样式 */
.nav_signature_btn {
    display: flex;
    align-items: center;
    padding: 4px 8px;
    border: none;
    border-radius: var(--border-radius);
    background-color: transparent;
    color: var(--text-color);
    font-family: 'GenSenRounded-R';
    font-size: 14px;
    line-height: 1.2;
    cursor: pointer;
    transition: var(--transition-base);
}

.nav_signature_btn:hover,
.nav_signature_btn.active {
    color: var(--theme-color);
    background-color: var(--navbar-hover);
}

.nav_route_switch {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 4px 8px;
    border: none;
    border-radius: var(--border-radius);
    background-color: transparent;
    color: var(--text-color);
    font-family: 'GenSenRounded-R';
    font-size: 14px;
    /* line-height: 1.2; */
    cursor: pointer;
    transition: var(--transition-base);

    &:hover {
        color: var(--theme-color);
        background-color: var(--navbar-hover);
    }

    &:focus-visible {
        outline: 2px solid var(--theme-color);
        outline-offset: 2px;
    }
}

.nav_route_switch.active {
    color: var(--theme-color);
    background-color: var(--navbar-hover);
}

/* 后台入口：沿用「切换页面」按钮样式，去掉链接下划线 */
.nav_dashboard_btn {
    text-decoration: none;
}

.nav_route_panel {
    position: absolute;
    bottom: calc(100% + var(--navbar-popup-gap, 16px));
    left: 50%;
    z-index: 11;
    display: flex;
    flex-direction: column;
    gap: 8px;
    /* 路由条目增多时按文字自动加宽，窄屏不超过视口 */
    width: max-content;
    min-width: 300px;
    max-width: calc(100vw - 24px);
    box-sizing: border-box;
    padding: 10px 12px;
    border-radius: var(--border-radius);
    background-color: var(--background-color-navbar);
    box-shadow: rgba(0, 0, 0, 0.16) 0px 1px 4px;
    -webkit-backdrop-filter: blur(2px);
    backdrop-filter: blur(2px);
    transform: translateX(-50%);
}

.nav_route_panel_title {
    font-size: 10px;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: #9a9a9a;
}

/* 文字滑块：路由文字始终排在轨道内，透明滑块盖住多少就高亮多少文字 */
.nav_route_slider {
    --route-left: 0%;
    --route-width: 33.3333%;
    --route-clip-right: 66.6667%;
    position: relative;
    height: 36px;
    border-radius: var(--border-radius);
    background-color: var(--theme-color-2);
    touch-action: none;
    cursor: pointer;
    outline: none;
    user-select: none;
}

.nav_route_slider.is_dragging {
    cursor: grabbing;
}

.nav_route_slider:focus-visible {
    outline: 2px solid var(--theme-color);
    outline-offset: 2px;
}

.nav_route_slider_labels {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    pointer-events: none;
}

.nav_route_label {
    flex: 1;
    min-width: 0;
    padding: 0 4px;
    overflow: hidden;
    font-size: 12px;
    line-height: 1.2;
    color: #9a9a9a;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
}

/* 高亮层：只在滑块实际覆盖的范围内露出主题色文字，裁剪范围与滑块位置完全同步 */
.nav_route_slider_labels_active {
    color: var(--theme-color);
    clip-path: inset(0 var(--route-clip-right) 0 var(--route-left));
    transition: clip-path 0.28s var(--ease-out);
}

.nav_route_slider_labels_active .nav_route_label {
    color: var(--theme-color);
}

.nav_route_slider_thumb {
    position: absolute;
    top: 0;
    bottom: 0;
    left: var(--route-left);
    width: var(--route-width);
    border: 2px solid var(--theme-color);
    border-radius: var(--border-radius);
    background-color: transparent;
    pointer-events: none;
    transition: left 0.28s var(--ease-out);
    will-change: left;
}

.nav_route_slider.is_dragging .nav_route_slider_thumb,
.nav_route_slider.is_dragging .nav_route_slider_labels_active {
    transition: none;
}

.nav_route_panel-enter-active {
    transition:
        opacity var(--duration-base) ease,
        transform var(--duration-base) var(--ease-out);
}

.nav_route_panel-leave-active {
    transition:
        opacity var(--duration-fast) ease,
        transform var(--duration-fast) var(--ease-in-out);
}

.nav_route_panel-enter-from,
.nav_route_panel-leave-to {
    opacity: 0;
    transform: translate(-50%, 8px) scale(0.98);
}

.navbar_container {
    position: fixed;
    bottom: 10px;
    left: 0;
    right: 0;
    display: flex;
    flex-direction: column;
    padding: 0 10px;
    justify-content: center;
    align-items: center;
    z-index: 1000;
    /* 透明区域不拦截点击（如后台侧边栏底部的退出登录按钮） */
    pointer-events: none;
    /* 所有 navbar 弹窗底部与导航栏的距离统一为 16px */
    --navbar-popup-gap: 16px;
}

/* 只有导航栏本体与弹窗响应交互 */
.navbar_container > * {
    pointer-events: auto;
}

.loxi_navbar {
    position: relative;
    background-color: var(--background-color-navbar);
    border-radius: var(--border-radius);
    box-shadow: rgba(0, 0, 0, 0.16) 0px 1px 4px;
    -webkit-backdrop-filter: blur(2px);
    backdrop-filter: blur(2px);
    padding: 12px 16px;
    display: flex;
    align-items: center;
    width: fit-content;
    justify-content: center;
    flex-wrap: wrap;
    gap: 10px;
    transition: var(--transition-base);
}

.navbar_body {
    display: flex;
    flex-direction: column;
    align-items: center;
    transition: transform var(--duration-base) var(--ease-out);
}

/* 悬停时动效设置标签随 navbar 一起上移，避免两者脱节 */
.navbar_body:hover {
    transform: translateY(-5px);
}

.navbar_body:hover .loxi_navbar {
    padding: 12px 30px;
}

@media screen and (max-width: 648px) {
    .navbar_body:hover .loxi_navbar {
        padding: 12px 16px;
    }
}

/* ===== 动态导航：滑动高亮块 ===== */
.navbar_items {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 10px;
    min-width: 0;
}

.navbar_indicator {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 0;
    border-radius: var(--border-radius);
    background-color: var(--theme-color);
    opacity: 0;
    pointer-events: none;
}

.navbar_indicator.is_ready {
    opacity: 1;
    will-change: transform;
    transition:
        transform 0.36s var(--ease-out),
        width 0.36s var(--ease-out),
        height 0.36s var(--ease-out),
        opacity 0.24s var(--ease-out);
}

.navbar_item {
    position: relative;
    z-index: 1;
    font-family: 'GenSenRounded-R';
    text-decoration: none;
    font-size: 14px;
    color: var(--text-color);
    transition: var(--transition-base);
    padding: 4px 8px;
    border-radius: var(--border-radius);
    width: fit-content;

    &:hover {
        color: var(--theme-color);
        background-color: var(--navbar-hover);
    }

    &:focus-visible {
        outline: 2px solid var(--theme-color);
        outline-offset: 2px;
    }
}

.focus {
    background-color: var(--theme-color);
    color: var(--background-color);

    &:hover {
        background-color: var(--theme-color);
        color: var(--background-color);
    }
}

/* 动态导航的高亮底色由滑动块承担，导航项只保留文字反色 */
.navbar_item.focus,
.navbar_item.focus:hover {
    background-color: transparent;
    color: var(--background-color);
}

/* ===== 滚动动效询问（贴着导航栏顶部，默认收起） ===== */
.motion_tip {
    position: relative;
    margin-bottom: -1px;
}

/* 收起状态：与导航栏连成一体的小标签 */
.motion_tip_short {
    padding: 6px 14px 5px;
    font-family: 'GenSenRounded-R';
    font-size: 12px;
    line-height: 1;
    color: #8a8a8a;
    border: none;
    border-radius: var(--border-radius) var(--border-radius) 0 0;
    background-color: var(--background-color-navbar);
    box-shadow: rgba(0, 0, 0, 0.16) 0px 1px 4px;
    -webkit-backdrop-filter: blur(2px);
    backdrop-filter: blur(2px);
    cursor: default;
    user-select: none;
    transition: color 0.2s var(--ease-out);
}

.motion_tip:hover .motion_tip_short,
.motion_tip:focus-within .motion_tip_short {
    color: var(--theme-color);
}

/* 展开面板：直接叠在标签上方，无间隙 */
.motion_tip_panel {
    position: absolute;
    bottom: calc(100% + var(--navbar-popup-gap));
    left: 50%;
    width: 320px;
    max-width: calc(100vw - 40px);
    padding: 12px 14px;
    border-radius: var(--border-radius);
    background-color: var(--background-color-navbar);
    box-shadow: rgba(0, 0, 0, 0.12) 0 -4px 16px;
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transform: translate(-50%, 4px);
    transition:
        opacity 0.2s var(--ease-out),
        transform 0.2s var(--ease-out),
        visibility 0.2s;
}

.motion_tip:hover .motion_tip_panel,
.motion_tip:focus-within .motion_tip_panel {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
    transform: translate(-50%, 0);
}

.motion_tip_text {
    font-size: 13px;
    line-height: 1.6;
    color: var(--text-color);
}

.motion_tip_actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 10px;
}

.motion_tip_btn {
    padding: 6px 12px;
    font-family: 'GenSenRounded-R';
    font-size: 12px;
    line-height: 1;
    border: 1px solid var(--theme-color);
    border-radius: var(--border-radius);
    background-color: transparent;
    color: var(--theme-color);
    cursor: pointer;
    transition:
        background-color 0.2s var(--ease-out),
        color 0.2s var(--ease-out);
}

.motion_tip_btn:hover {
    background-color: var(--navbar-hover);
}

.motion_tip_btn_primary {
    background-color: var(--theme-color);
    color: #ffffff;
}

.motion_tip_btn_primary:hover {
    background-color: var(--theme-color);
    color: #ffffff;
    opacity: 0.9;
}

.motion_tip-enter-active,
.motion_tip-leave-active {
    transition:
        opacity 0.25s var(--ease-out),
        transform 0.25s var(--ease-out);
}

.motion_tip-enter-from,
.motion_tip-leave-to {
    opacity: 0;
    transform: translateY(8px);
}

/* 面板内的滑块开关（滚动动效 / 欣赏视差）：文字包在小卡片里，仅右侧矩形滑块可点击 */
.menu_switch {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    font-family: 'GenSenRounded-R';
    font-size: 12px;
    color: var(--text-color);
    background-color: var(--theme-color-2);
    border-radius: var(--border-radius);
}

.menu_switch_label {
    user-select: none;
}

.menu_switch_btn {
    display: flex;
    align-items: center;
    padding: 0;
    background: none;
    border: none;
    cursor: pointer;
}

.menu_switch_btn:focus-visible {
    outline: 2px solid var(--theme-color);
    outline-offset: 2px;
    border-radius: 4px;
}

.menu_switch_track {
    position: relative;
    flex-shrink: 0;
    width: 28px;
    height: 14px;
    border-radius: 3px;
    background-color: var(--theme-color-3);
    transition: background-color var(--duration-base) var(--ease-out);
}

.menu_switch_btn:hover .menu_switch_track {
    background-color: #e4e4e4;
}

.menu_switch_track.is_on {
    background-color: var(--theme-color);
}

.menu_switch_btn:hover .menu_switch_track.is_on {
    background-color: var(--theme-color);
}

.menu_switch_thumb {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 10px;
    height: 10px;
    border-radius: 2px;
    background-color: var(--background-color);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
    transition: transform var(--duration-base) var(--ease-out);
}

.menu_switch_track.is_on .menu_switch_thumb {
    transform: translateX(14px);
}
</style>
