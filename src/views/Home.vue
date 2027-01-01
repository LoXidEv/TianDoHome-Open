<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import config from '@/config'
import Title from '@/components/UI/Title.vue'
import ShowList from '@/components/ShowList.vue'
import Organization from '@/components/Organization.vue'
import ResourceCard from '@/components/ResourceCard.vue'
import CustomSection from '@/components/CustomSection.vue'
import GalleryFan from '@/components/GalleryFan.vue'
import { artistParagraphs } from '@/utils/artist'
import { blogPosts, loadBlogPosts } from '@/utils/blogPosts'
import { fetchJson } from '@/utils/api'

const { t, locale } = useI18n()
const { assets } = config
// 首页右下角人物形象的画师署名（含头像与多语言备注）
const heroArtist = computed(() => ({
    name: config.assets.homeBackgroundArtist || '',
    avatar: config.assets.homeBackgroundArtistAvatar || '',
    intro: config.assets.homeBackgroundArtistNoteKey
        ? t(config.assets.homeBackgroundArtistNoteKey)
        : (config.assets.homeBackgroundArtistNote || ''),
    detail: config.assets.homeBackgroundArtistDetail || [],
}))
const heroArtistDetail = computed(() => artistParagraphs(heroArtist.value.detail))
const heroArtistOpen = ref(false)
const currentYear = new Date().getFullYear()

/* ===== 首屏背景：与博客浏览页同色但保留一定透明度，随向下滚动继续渐隐 ===== */
// 顶部也保留透明度，让全站视差背景始终能透出来（数值越低背景越明显）
const HERO_BG_MAX_OPACITY = 0.7
const heroBgOpacity = ref(HERO_BG_MAX_OPACITY)
let heroFrame = null

function updateHeroBg() {
    heroFrame = null
    const height = window.innerHeight || 1
    const progress = Math.max(0, Math.min(1, window.scrollY / height))
    heroBgOpacity.value = (1 - progress) * HERO_BG_MAX_OPACITY
}

function scheduleHeroBg() {
    if (heroFrame !== null) return
    heroFrame = requestAnimationFrame(updateHeroBg)
}

onMounted(() => {
    updateHeroBg()
    window.addEventListener('scroll', scheduleHeroBg, { passive: true })
    window.addEventListener('resize', scheduleHeroBg)
    // 静默获取线上文章（不弹加载提示），用于「最近文章」区块
    loadBlogPosts({ silent: true })
    // 云端友链（后台配置与审核通过的申请），与本地 website.jsonc 的友链合并展示
    loadFriendCloudLinks()
})

/* ===== 各区块数据 ===== */
const resolveText = (value, key) => value || (key ? t(key) : '')

const aboutCards = config.about.cards.filter((card) => card.enabled !== false)
const aboutCardObj = (card) => ({
    title: resolveText(card.title, card.titleKey),
    content: resolveText(card.content, card.contentKey),
    logo: card.logo,
    link: card.link,
})

const projectSections = config.projects.sections.filter((section) => section.enabled !== false)
// 组织卡片可单独作为内容块渲染（默认放在「关于我」下方）
const organizationSections = projectSections.filter((section) => section.card === 'organization')
const itemSections = projectSections.filter((section) => section.card !== 'organization')
const projectSectionsFor = (block) => (block.type === 'organization' ? organizationSections : itemSections)
// 分组内条目支持 enabled: false 单独隐藏
const projectItemsOf = (section) => (section.items || []).filter((item) => item.enabled !== false)
const projectItemObj = (item) => ({
    title: resolveText(item.title, item.titleKey),
    content: resolveText(item.content, item.contentKey),
    logo: item.logo,
    link: item.link,
})

const resources = config.resources.items.filter((item) => item.enabled !== false)
// 联系条目：支持 enabled: false 单独隐藏
const contactLinks = (config.contact.links || []).filter((item) => item.enabled !== false)
const friendConfig = config.friend || {}
const friendCloudLinks = ref([])

/* ===== 友链云配置 + 本地配置合并 ===== */
async function loadFriendCloudLinks() {
    try {
        const data = await fetchJson('/api/friend-links', { auth: false }, 8000)
        if (data && Array.isArray(data.links)) friendCloudLinks.value = data.links
    } catch {
        // 云端不可用时仅展示本地配置的友链
    }
}

const friendLinks = computed(() => {
    const seen = new Set()
    const merged = []
    const push = (item, fromCloud = false) => {
        if (!item) return
        const link = fromCloud ? item.url : item.link
        if (!link) return
        const key = String(link).trim().replace(/\/+$/, '').toLowerCase()
        if (seen.has(key)) return
        seen.add(key)
        merged.push(fromCloud
            ? { title: item.title || '', content: item.desc || '', logo: item.avatar || '', link }
            : item)
    }
    friendCloudLinks.value.forEach((item) => push(item, true))
    ;(friendConfig.links || []).filter((item) => item && item.enabled !== false).forEach((item) => push(item))
    return friendConfig.shuffle ? merged.sort(() => Math.random() - 0.5) : merged
})

/* ===== 友链申请表单 ===== */
const friendApplyOpen = ref(false)
const friendApplySending = ref(false)
const friendApplyDone = ref(false)
const friendApplyError = ref('')
const friendApplyForm = reactive({
    title: '',
    desc: '',
    url: '',
    avatar: '',
    email: '',
    message: '',
})

function toggleFriendApply() {
    friendApplyOpen.value = !friendApplyOpen.value
    if (friendApplyOpen.value) {
        friendApplyDone.value = false
        friendApplyError.value = ''
    }
}

async function submitFriendApply() {
    if (friendApplySending.value) return
    friendApplyDone.value = false
    friendApplyError.value = ''
    if (!friendApplyForm.title.trim() || !friendApplyForm.url.trim() || !friendApplyForm.desc.trim()) {
        friendApplyError.value = t('friend.formRequired')
        return
    }
    friendApplySending.value = true
    try {
        await fetchJson(
            '/api/friend-links/apply',
            {
                method: 'POST',
                auth: false,
                body: {
                    title: friendApplyForm.title.trim(),
                    desc: friendApplyForm.desc.trim(),
                    url: friendApplyForm.url.trim(),
                    avatar: friendApplyForm.avatar.trim(),
                    email: friendApplyForm.email.trim(),
                    message: friendApplyForm.message.trim(),
                    // 记录提交时站点语言，审核结果邮件按该语言发送
                    lang: locale.value,
                },
            },
            12000
        )
        Object.assign(friendApplyForm, { title: '', desc: '', url: '', avatar: '', email: '', message: '' })
        friendApplyDone.value = true
    } catch (error) {
        const reasonMap = {
            friend_exists: 'friend.msgExists',
            friend_pending: 'friend.msgPending',
        }
        const key = error && error.reason && reasonMap[error.reason]
        friendApplyError.value = key ? t(key) : ((error && error.message) || t('friend.formFailed'))
    } finally {
        friendApplySending.value = false
    }
}
const donate = config.donate
const donateStats = computed(() => (donate.stats || [])
    .filter((item) => item && item.enabled !== false)
    .map((item) => ({
        value: item.value,
        label: resolveText(item.label, item.labelKey),
    })))

/* ===== 友链申请说明 + 本站友链信息 ===== */
const siteOrigin = typeof window !== 'undefined' ? window.location.origin : ''
// 站内相对路径补全为可直接复制给别人的绝对地址
const toAbsoluteUrl = (value) => {
    if (!value) return ''
    if (/^(https?:)?\/\//.test(value) || value.startsWith('mailto:')) return value
    return `${siteOrigin}${value.startsWith('/') ? '' : '/'}${value}`
}

const friendSelf = computed(() => {
    const self = friendConfig.self || {}
    return {
        name: self.name || t('website.name'),
        desc: self.desc || t('website.slogan'),
        avatar: toAbsoluteUrl(self.avatar || assets.logo),
        link: toAbsoluteUrl(self.link || '/'),
    }
})

const friendSelfFields = computed(() => {
    const self = friendSelf.value
    return [
        { key: 'name', label: t('friend.name'), value: self.name },
        { key: 'desc', label: t('friend.desc'), value: self.desc },
        { key: 'avatar', label: t('friend.avatar'), value: self.avatar },
        { key: 'link', label: t('friend.link'), value: self.link },
    ]
})

// 点击复制：copiedKey 用于短暂显示「已复制」
const copiedKey = ref('')
let copyTimer = null

const copyText = async (field) => {
    if (!field.value) return
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(field.value)
        } else {
            const input = document.createElement('textarea')
            input.value = field.value
            input.setAttribute('readonly', '')
            input.style.position = 'fixed'
            input.style.opacity = '0'
            document.body.appendChild(input)
            input.select()
            document.execCommand('copy')
            document.body.removeChild(input)
        }
        copiedKey.value = field.key
        clearTimeout(copyTimer)
        copyTimer = setTimeout(() => {
            copiedKey.value = ''
        }, 1600)
    } catch {
        copiedKey.value = ''
    }
}

onBeforeUnmount(() => {
    clearTimeout(copyTimer)
    window.removeEventListener('scroll', scheduleHeroBg)
    window.removeEventListener('resize', scheduleHeroBg)
    if (heroFrame !== null) cancelAnimationFrame(heroFrame)
})

/* ===== 画廊（艺术作品 / 小猫最好的朋友等复用同一套层叠卡片） ===== */
// 内容块用 source 指向 website.jsonc 的顶层键，未指定时为 gallery
const galleryDataOf = (block) => config[block.source || 'gallery'] || {}
const galleryEnabledOf = (block) => galleryDataOf(block).enabled !== false
const galleryImagesOf = (block) =>
    (galleryDataOf(block).images || []).filter((item) => item && item.src && item.enabled !== false)
// 没有 artist 数据时 GalleryFan 不渲染艺术家信息
const galleryArtistOf = (block) => galleryDataOf(block).artist || {}
// 卡片右下角装饰背景（可选）
const galleryBackgroundOf = (block) => galleryDataOf(block).background || ''
// 版权说明：notice 直接写文案 > noticeKey 指向的文案 > 艺术作品默认 i18n 文案
const galleryNoticeOf = (block) => {
    const data = galleryDataOf(block)
    if (data.notice) return data.notice
    if (data.noticeKey) return t(data.noticeKey)
    return block.source ? '' : t('gallery.notice')
}

/* ===== 最近文章 ===== */
// 取最新 limit 篇（按日期倒序，已由 utils/blogPosts.js 排好）
const recentPostsOf = (block) => blogPosts.value.slice(0, Math.max(1, Number(block.limit) || 5))
const formatPostDate = (value) => String(value || '').replaceAll('-', '.')
const postLink = (post) => `/blog/${encodeURIComponent(post.id)}`

/* ===== 页面顺序：完全由 website.jsonc 的 layout 决定 ===== */
const layoutSections = (config.layout || []).filter((section) => section.enabled !== false)
const sectionBlocks = (section) => (section.blocks || []).filter((block) => block.enabled !== false)
const blockTitle = (block) => resolveText(block.title, block.titleKey)
</script>

<template>
    <div class="single_page">
        <!-- 页面顺序由 website.jsonc 的 layout 配置决定 -->
        <template v-for="section in layoutSections" :key="section.id || section.type">
            <!-- 首页首屏：全屏信息展示，排版沿用原个人资料卡的左对齐布局 -->
            <section v-if="section.type === 'home'" :id="section.id || 'home'" class="section section_home">
                <!-- 首屏背景：与博客浏览页一致的纯色底，向下滚动时渐隐露出主页原有背景 -->
                <Teleport to="body">
                    <div class="home_hero_bg" :style="{ opacity: heroBgOpacity }" aria-hidden="true"></div>
                </Teleport>

                <!-- 首页装饰图（右下角人物形象，按视口自适应放大，纯装饰） -->
                <img :src="assets.homeBackground" alt="" class="hero_deco" aria-hidden="true">
                <div v-if="heroArtist.name" class="hero_artist_box">
                    <button type="button" class="hero_artist" :aria-expanded="heroArtistOpen"
                        @click="heroArtistOpen = !heroArtistOpen">
                        <img v-if="heroArtist.avatar" :src="heroArtist.avatar" :alt="heroArtist.name"
                            class="hero_artist_avatar" loading="lazy" decoding="async">
                        <span class="hero_artist_meta">
                            <span class="hero_artist_name">{{ heroArtist.name }}</span>
                            <span v-if="heroArtist.intro" class="hero_artist_note">{{ heroArtist.intro }}</span>
                        </span>
                    </button>
                    <div class="artist_fold" :class="{ is_open: heroArtistOpen }" :aria-hidden="!heroArtistOpen">
                        <div class="artist_fold_inner">
                            <div class="hero_artist_detail">
                                <p v-for="(paragraph, index) in heroArtistDetail" :key="index">{{ paragraph }}</p>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="hero">
                    <img :src="assets.avatar" alt="Logo" class="hero_avatar" data-preview v-reveal>
                    <div class="hero_info">
                        <h1 class="hero_name" v-reveal>{{ $t('website.name') }}</h1>
                        <p class="hero_slogan" v-reveal>{{ $t('website.slogan') }}</p>
                    </div>
                    <div class="hero_footer" v-reveal>{{ $t('website.copyright',
                        { year: currentYear }) }}</div>
                </div>
            </section>

            <!-- 普通区块：标题 + 按配置顺序渲染内容块 -->
            <section v-else :id="section.id" class="section">
                <Title v-if="section.title || section.titleKey" :title="resolveText(section.title, section.titleKey)"
                    :subtitle="resolveText(section.subtitle, section.subtitleKey)" v-reveal />

                <template v-for="(block, blockIndex) in sectionBlocks(section)" :key="block.id || blockIndex">
                    <!-- 关于 -->
                    <div v-if="block.type === 'about'" :id="block.id" class="group">
                        <div v-if="blockTitle(block)" class="group_title" v-reveal>{{ blockTitle(block) }}</div>
                        <div class="card_group">
                            <template v-for="card in aboutCards" :key="card.id || card.titleKey || card.component">
                                <CustomSection v-if="card.component" :name="card.component" :props-data="card.props"
                                    v-reveal />
                                <ShowList v-else :obj="aboutCardObj(card)" v-reveal />
                            </template>
                        </div>
                    </div>

                    <!-- 项目 / 组织 -->
                    <div v-else-if="block.type === 'projects' || block.type === 'organization'" :id="block.id"
                        class="group">
                        <div v-if="blockTitle(block)" class="group_title" v-reveal>{{ blockTitle(block) }}</div>
                        <div class="project_sections">
                            <div v-for="projectSection in projectSectionsFor(block)"
                                :key="projectSection.id || projectSection.component" class="project_section">
                                <!-- 自定义组件：在配置中用 component + props 引用 src/components/custom/ 下的组件 -->
                                <CustomSection v-if="projectSection.component" :name="projectSection.component"
                                    :props-data="projectSection.props" v-reveal />

                                <template v-else>
                                    <Title :title="resolveText(projectSection.title, projectSection.titleKey)"
                                        :subtitle="resolveText(projectSection.subtitle, projectSection.subtitleKey)"
                                        v-reveal />

                                    <div class="card_group">
                                        <template v-for="item in projectItemsOf(projectSection)"
                                            :key="item.title || item.titleKey">
                                            <Organization v-if="projectSection.card === 'organization'"
                                                :obj="projectItemObj(item)" v-reveal />
                                            <ShowList v-else :obj="projectItemObj(item)" v-reveal />
                                        </template>
                                    </div>
                                </template>
                            </div>
                        </div>
                    </div>

                    <!-- 资源 -->
                    <div v-else-if="block.type === 'resources'" :id="block.id" class="group">
                        <div v-if="blockTitle(block)" class="group_title" v-reveal>{{ blockTitle(block) }}</div>
                        <div v-if="resources.length" class="card_group">
                            <ResourceCard v-for="(item, index) in resources" :key="item.id || item.title || index"
                                :resource="item" />
                        </div>
                        <p v-else class="empty" v-reveal>{{ $t('resources.empty') }}</p>
                    </div>

                    <!-- 最近文章：列表卡片风格与站内列表一致 -->
                    <div v-else-if="block.type === 'posts'" :id="block.id" class="group">
                        <div v-if="blockTitle(block)" class="group_title" v-reveal>{{ blockTitle(block) }}</div>
                        <div v-if="recentPostsOf(block).length" class="card_group">
                            <RouterLink v-for="post in recentPostsOf(block)" :key="post.id" :to="postLink(post)"
                                class="recent_post" v-reveal>
                                <div class="recent_post_header">
                                    <span class="recent_post_title">{{ post.title }}</span>
                                    <span class="recent_post_arrow" aria-hidden="true">↗</span>
                                </div>
                                <div class="recent_post_meta">
                                    <span v-if="post.date">{{ formatPostDate(post.date) }}</span>
                                    <span v-if="post.category">{{ post.category }}</span>
                                    <span>{{ $t('blog.readingTime', { count: post.readingTime || 1 }) }}</span>
                                </div>
                            </RouterLink>
                        </div>
                        <p v-else class="empty" v-reveal>{{ $t('blog.empty') }}</p>
                    </div>

                    <!-- 联系 -->
                    <div v-else-if="block.type === 'contact'" :id="block.id" class="group">
                        <div v-if="blockTitle(block)" class="group_title" v-reveal>{{ blockTitle(block) }}</div>
                        <div class="card_group">
                            <ShowList v-for="item in contactLinks" :key="item.id || item.title" :obj="{
                                title: item.title,
                                logo: item.logo,
                                link: item.link,
                            }" v-reveal />
                        </div>
                    </div>

                    <!-- 友链 -->
                    <div v-else-if="block.type === 'friend'" :id="block.id" class="group">
                        <div v-if="blockTitle(block)" class="group_title" v-reveal>{{ blockTitle(block) }}</div>
                        <div class="card_group">
                            <ShowList v-for="item in friendLinks" :key="item.title" :obj="item" v-reveal />
                        </div>

                        <!-- 友链申请方式 + 本站友链信息（点击复制） -->
                        <div class="friend_extra">
                            <div class="group_card" v-reveal>
                                <div class="friend_extra_title">{{ $t('friend.applyTitle') }}</div>
                                <p class="friend_extra_text">{{ $t('friend.applyDesc') }}</p>
                                <div class="friend_apply_actions">
                                    <button type="button" class="loxi_button loxi_button--primary"
                                        :aria-expanded="friendApplyOpen" @click="toggleFriendApply">
                                        {{ friendApplyOpen ? $t('friend.applyClose') : $t('friend.applySubmit') }}
                                    </button>
                                    <RouterLink to="/#contact" class="friend_apply_link loxi_button">
                                        {{ $t('friend.applyAction') }}
                                    </RouterLink>
                                </div>

                                <!-- 友链申请表单：提交后进入后台审核，填写邮箱会收到审核结果 -->
                                <form v-if="friendApplyOpen" class="friend_apply_form" @submit.prevent="submitFriendApply">
                                    <label class="friend_apply_field">
                                        <span>{{ $t('friend.formTitle') }} *</span>
                                        <input v-model="friendApplyForm.title" type="text" maxlength="60"
                                            :placeholder="$t('friend.formTitlePlaceholder')"
                                            :disabled="friendApplySending">
                                    </label>
                                    <label class="friend_apply_field">
                                        <span>{{ $t('friend.formUrl') }} *</span>
                                        <input v-model="friendApplyForm.url" type="text" maxlength="500"
                                            placeholder="https://example.com/" :disabled="friendApplySending">
                                    </label>
                                    <label class="friend_apply_field is_full">
                                        <span>{{ $t('friend.formDesc') }} *</span>
                                        <input v-model="friendApplyForm.desc" type="text" maxlength="200"
                                            :placeholder="$t('friend.formDescPlaceholder')"
                                            :disabled="friendApplySending">
                                    </label>
                                    <label class="friend_apply_field">
                                        <span>{{ $t('friend.formAvatar') }}</span>
                                        <input v-model="friendApplyForm.avatar" type="text" maxlength="500"
                                            placeholder="https://example.com/avatar.png" :disabled="friendApplySending">
                                    </label>
                                    <label class="friend_apply_field">
                                        <span>{{ $t('friend.formEmail') }}</span>
                                        <input v-model="friendApplyForm.email" type="email" maxlength="120"
                                            :placeholder="$t('friend.formEmailPlaceholder')"
                                            :disabled="friendApplySending">
                                    </label>
                                    <label class="friend_apply_field is_full">
                                        <span>{{ $t('friend.formMessage') }}</span>
                                        <textarea v-model="friendApplyForm.message" rows="2" maxlength="500"
                                            :placeholder="$t('friend.formMessagePlaceholder')"
                                            :disabled="friendApplySending"></textarea>
                                    </label>
                                    <div class="friend_apply_footer">
                                        <button type="submit" class="loxi_button loxi_button--primary"
                                            :disabled="friendApplySending">
                                            {{ friendApplySending ? $t('friend.formSending') : $t('friend.formSubmit') }}
                                        </button>
                                        <span class="friend_apply_note">{{ $t('friend.formNote') }}</span>
                                    </div>
                                    <p v-if="friendApplyError" class="friend_apply_error">{{ friendApplyError }}</p>
                                    <p v-else-if="friendApplyDone" class="friend_apply_success">{{ $t('friend.formSuccess') }}</p>
                                </form>
                            </div>

                            <div class="group_card" v-reveal>
                                <div class="friend_extra_title">{{ $t('friend.selfTitle') }}</div>
                                <div class="friend_copy_list">
                                    <div v-for="field in friendSelfFields" :key="field.key" class="friend_copy_row">
                                        <span class="friend_copy_label">{{ field.label }}</span>
                                        <span class="friend_copy_value" :title="field.value">{{ field.value }}</span>
                                        <button type="button" class="friend_copy_btn"
                                            :class="{ is_copied: copiedKey === field.key }" @click="copyText(field)">
                                            {{ copiedKey === field.key ? $t('friend.copied') : $t('friend.copy') }}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- 打赏 -->
                    <div v-else-if="block.type === 'donate'" :id="block.id" class="group">
                        <div v-if="blockTitle(block)" class="group_title" v-reveal>{{ blockTitle(block) }}</div>
                        <div class="donate_card">
                            <div class="donate_main">
                                <p class="donate_thanks" v-reveal>{{ $t('donate.thanks') }}</p>
                                <div v-if="donateStats.length" class="donate_stats" v-reveal>
                                    <div v-for="stat in donateStats" :key="stat.label" class="donate_stat">
                                        <span class="donate_stat_value">{{ stat.value }}</span>
                                        <span class="donate_stat_label">{{ stat.label }}</span>
                                    </div>
                                </div>
                            </div>
                            <img :src="donate.image" :alt="$t('donate.wechatQr')" class="donate_qr" data-preview
                                v-reveal>
                        </div>
                    </div>

                    <!-- 艺术作品 / 小猫最好的朋友：由 source 指定数据，卡片包裹 -->
                    <div v-else-if="block.type === 'gallery' && galleryEnabledOf(block)" :id="block.id" class="group">
                        <div v-if="blockTitle(block)" class="group_title" v-reveal>{{ blockTitle(block) }}</div>
                        <div class="group_card gallery_wrap" v-reveal>
                            <!-- 右下角装饰背景，位于卡片内容之后 -->
                            <img v-if="galleryBackgroundOf(block)" :src="galleryBackgroundOf(block)" alt=""
                                class="gallery_bg" aria-hidden="true" loading="lazy" decoding="async">
                            <div class="gallery_content">
                                <GalleryFan v-if="galleryImagesOf(block).length" :images="galleryImagesOf(block)"
                                    :artist="galleryArtistOf(block)" :notice="galleryNoticeOf(block)" />
                                <p v-else class="gallery_empty">{{ $t('gallery.empty') }}</p>
                            </div>
                        </div>
                    </div>

                    <!-- 自定义组件 -->
                    <CustomSection v-else-if="block.type === 'custom'" :id="block.id" :name="block.component"
                        :props-data="block.props" v-reveal />
                </template>
            </section>
        </template>
    </div>
</template>

<style scoped>
.single_page {
    width: 100%;
}

/* ===== 区块 ===== */
.section {
    padding: 44px 0;
    scroll-margin-top: 24px;
}

/* 首屏：占满一屏；抵消 .loxi_width 顶部内边距，并向两侧铺满整个视口 */
.section_home {
    position: relative;
    min-height: 100vh;
    min-height: 100svh;
    margin-top: -36px;
    margin-left: calc(50% - 50vw);
    margin-right: calc(50% - 50vw);
    padding: 0;
    overflow: hidden;
    text-align: left;
}

.section:last-child {
    padding-bottom: 0;
}

.section :deep(.dc_title_h2) {
    margin-bottom: 8px;
}

.card_group {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

/* ===== 分类内的子分组 ===== */
.group {
    margin-top: 26px;
    scroll-margin-top: 24px;
}

.group_title {
    width: fit-content;
    margin-bottom: 8px;
    padding: 6px 12px;
    font-family: 'Poppins SemiBold', 'GenSenRounded-B';
    font-size: 14px;
    letter-spacing: 0.06em;
    color: #9a9a9a;
    background-color: var(--theme-color-2);
    border-radius: var(--border-radius);
}

/* 内容块卡片（如艺术作品） */
.group_card {
    padding: 18px 20px;
    background-color: var(--theme-color-2);
    border-radius: var(--border-radius);
}

/* 层叠卡片暂无图片时的轻提示 */
.gallery_empty {
    padding: 6px 2px;
    font-size: 13px;
    line-height: 1.7;
    color: #9a9a9a;
}

/* 右下角装饰背景：卡片作为定位容器，圆角裁切图片 */
.gallery_wrap {
    position: relative;
    overflow: hidden;
}

.gallery_bg {
    position: absolute;
    right: 20px;
    bottom: 20px;
    transform: rotate(-10deg);
    z-index: 0;
    width: clamp(150px, 22vw, 280px);
    height: auto;
    pointer-events: none;
    user-select: none;
}

/* 卡片内容压在装饰背景之上 */
.gallery_content {
    position: relative;
    z-index: 1;
}

/* ===== 友链申请 / 本站友链信息 ===== */
.friend_extra {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 8px;
}

.friend_extra_title {
    font-family: 'Poppins SemiBold', 'GenSenRounded-B';
    font-size: 14px;
    letter-spacing: 0.02em;
}

.friend_extra_text {
    margin-top: 8px;
    font-size: 13px;
    line-height: 1.7;
    color: #7a7a7a;
}

.friend_apply_actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
}

.friend_apply_link {
    text-decoration: none;
}

.friend_apply_form {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px 12px;
    margin-top: 16px;
    padding-top: 16px;
    border-top: 2px solid var(--theme-color-3);
}

.friend_apply_field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    color: #7a7a7a;
}

.friend_apply_field.is_full {
    grid-column: 1 / -1;
}

.friend_apply_field input,
.friend_apply_field textarea {
    width: 100%;
    padding: 8px 10px;
    font-family: inherit;
    font-size: 13px;
    line-height: 1.5;
    color: var(--text-color);
    background-color: var(--background-color);
    resize: vertical;
}

.friend_apply_footer {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-top: 2px;
}

.friend_apply_note {
    font-size: 12px;
    line-height: 1.6;
    color: #9a9a9a;
}

.friend_apply_error,
.friend_apply_success {
    grid-column: 1 / -1;
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
}

.friend_apply_error {
    color: #b04a4a;
}

.friend_apply_success {
    color: var(--theme-color);
}

@media screen and (max-width: 640px) {
    .friend_apply_form {
        grid-template-columns: 1fr;
    }
}

.friend_copy_list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 10px;
}

.friend_copy_row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    background-color: var(--background-color);
    border-radius: var(--border-radius);
}

.friend_copy_label {
    flex: 0 0 76px;
    font-size: 12px;
    color: #9a9a9a;
}

.friend_copy_value {
    flex: 1;
    min-width: 0;
    font-size: 13px;
    line-height: 1.5;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.friend_copy_btn {
    flex: 0 0 auto;
    padding: 4px 10px;
    font-family: 'GenSenRounded-R';
    font-size: 12px;
    line-height: 1.4;
    color: var(--theme-color);
    background-color: transparent;
    border: 1px solid var(--theme-color);
    border-radius: var(--border-radius);
    cursor: pointer;
    transition: var(--transition-base);
}

.friend_copy_btn:hover {
    background-color: var(--navbar-hover);
}

.friend_copy_btn.is_copied {
    color: var(--background-color);
    background-color: var(--theme-color);
    border-color: var(--theme-color);
}

@media screen and (max-width: 640px) {
    .friend_copy_label {
        flex-basis: 64px;
    }
}

/* ===== 首页首屏（全屏信息展示） ===== */
/* 首屏纯色背景（与博客浏览页一致），向下滚动时 opacity 由 Home.vue 渐隐到 0 */
.home_hero_bg {
    position: fixed;
    inset: 0;
    z-index: -1;
    background-color: var(--theme-color-3);
    pointer-events: none;
}

/* 欣赏视差模式隐藏首屏背景 */
html.parallax-view .home_hero_bg {
    opacity: 0 !important;
}

/* 排版沿用原首页个人资料卡：左对齐、头像在上、站名 / 标语 / 版权依次排列 */
.hero {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    width: 100%;
    max-width: 1040px;
    min-height: 100vh;
    min-height: 100svh;
    margin: 0 auto;
    /* 顶部避开计数器，底部避开导航栏 */
    padding: 96px 24px 156px;
}

/* 右下角人物形象：按浏览器窗口自适应，始终贴住视口右下角并尽量占满；带轻微浮空动效 */
.hero_deco {
    position: absolute;
    right: -100px;
    bottom: 0;
    z-index: 0;
    width: auto;
    height: 100vh;
    height: min(100vw, 100svh);
    max-width: 100vw;
    object-fit: contain;
    object-position: right bottom;
    pointer-events: none;
    user-select: none;
    animation: heroDecoFloat 4.6s var(--ease-in-out) infinite;
    will-change: transform;
}

@keyframes heroDecoFloat {
    0%,
    100% {
        transform: translateY(0);
    }

    50% {
        transform: translateY(-16px);
    }
}

/* 人物形象画师署名卡片（点击后从卡片向下展开详细介绍） */
.hero_artist_box {
    position: absolute;
    right: 100px;
    bottom: 200px;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    max-width: calc(100vw - 48px);
}

.hero_artist {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    font-family: 'GenSenRounded-R';
    font-size: 12px;
    line-height: 1.4;
    color: #7a7a7a;
    background-color: var(--background-color-navbar);
    border-radius: var(--border-radius);
    box-shadow: rgba(0, 0, 0, 0.12) 0 1px 4px;
    -webkit-backdrop-filter: blur(4px);
    backdrop-filter: blur(4px);
    text-align: left;
    border: none;
    cursor: pointer;
    user-select: none;
    transition: var(--transition-base);
}

.hero_artist:focus-visible {
    outline: 2px solid var(--theme-color);
    outline-offset: 2px;
}

/* 仅桌面端（支持悬停）显示悬浮 hover 效果；移动端只有点击 */
@media (hover: hover) and (pointer: fine) {
    .hero_artist:hover {
        box-shadow: rgba(0, 0, 0, 0.16) 0 4px 12px;
        transform: translateY(-2px);
    }
}

/* 折叠展开容器 */
.artist_fold {
    display: grid;
    grid-template-rows: 0fr;
    width: 100%;
    opacity: 0;
    transition:
        grid-template-rows 0.38s var(--ease-out),
        opacity 0.28s var(--ease-out);
}

.artist_fold.is_open {
    grid-template-rows: 1fr;
    opacity: 1;
}

.artist_fold_inner {
    overflow: hidden;
}

/* 自适配视口：右侧固定留白 100px（移动端 84px），宽度不超过剩余空间；高度超出时可滚动 */
.hero_artist_detail {
    width: min(320px, calc(100vw - 110px));
    max-width: 100%;
    max-height: max(120px, min(320px, calc(100vh - 260px)));
    margin-top: 8px;
    padding: 12px 14px;
    overflow-y: auto;
    overflow-wrap: anywhere;
    font-family: 'GenSenRounded-R';
    font-size: 12px;
    line-height: 1.8;
    color: #5f5f5f;
    text-align: left;
    background-color: var(--background-color-navbar);
    border-radius: var(--border-radius);
    box-shadow: rgba(0, 0, 0, 0.12) 0 1px 6px;
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
}

.hero_artist_detail p {
    margin: 0 0 8px;
}

.hero_artist_detail p:last-child {
    margin-bottom: 0;
}

.hero_artist_avatar {
    width: 24px;
    height: 24px;
    flex-shrink: 0;
    border-radius: var(--border-radius);
    object-fit: cover;
}

.hero_artist_meta {
    display: flex;
    flex-direction: column;
    line-height: 1.25;
}

.hero_artist_name {
    font-size: 12px;
    color: #7a7a7a;
}

.hero_artist_note {
    font-size: 10px;
    color: #9a9a9a;
}

@media screen and (max-width: 640px) {
    .hero_artist_box {
        right: 84px;
    }
}

.hero_avatar {
    position: relative;
    z-index: 1;
    width: 100px;
    height: 100px;
    object-fit: cover;
    user-select: none;
    transform: translate3d(calc(var(--pointer-x, 0) * 10px), calc(var(--pointer-y, 0) * 8px), 0);
    will-change: transform;
}

.hero_info {
    position: relative;
    z-index: 1;
    margin-top: 14px;
}

.hero_name {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: clamp(40px, 5vw + 8px, 56px);
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: -0.02em;
}

.hero_slogan {
    max-width: 560px;
    margin-top: 6px;
    font-size: 15px;
    line-height: 1.6;
    color: #7a7a7a;
}

.hero_footer {
    position: relative;
    z-index: 1;
    margin-top: 40px;
    font-size: 12px;
    color: #9a9a9a;
}

/* ===== 最近文章 ===== */
.recent_post {
    display: block;
    padding: 12px 14px;
    color: var(--text-color);
    text-decoration: none;
    background-color: var(--theme-color-2);
    border-radius: var(--border-radius);
    transition: var(--transition-base);
}

.recent_post:hover {
    background-color: var(--theme-color-3);
}

.recent_post_header {
    display: flex;
    align-items: center;
    gap: 8px;
}

.recent_post_title {
    font-weight: bold;
    transition: color var(--duration-base) var(--ease-out);
}

.recent_post:hover .recent_post_title {
    color: var(--theme-color);
}

.recent_post_arrow {
    margin-left: auto;
    font-size: 13px;
    color: #b0b0b0;
    transition: var(--transition-base);
}

.recent_post:hover .recent_post_arrow {
    color: var(--theme-color);
    transform: translate(3px, -3px);
}

.recent_post_meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    margin-top: 6px;
    font-size: 12px;
    line-height: 1.6;
    color: #9a9a9a;
}

/* ===== 项目分区 ===== */
.project_sections {
    display: flex;
    flex-direction: column;
    gap: 24px;
}

/* ===== 空状态 / 打赏 ===== */
.empty {
    padding: 40px 0;
    font-size: 14px;
    color: #9a9a9a;
}

.donate_card {
    display: flex;
    align-items: center;
    gap: 32px;
    padding: 24px;
    border-radius: var(--border-radius);
    background-color: var(--theme-color-2);
}

.donate_main {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 20px;
}

.donate_thanks {
    font-size: 16px;
    line-height: 1.9;
    color: var(--text-color);
}

.donate_stats {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
}

.donate_stat {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 12px 18px;
    border-radius: var(--border-radius);
    background-color: var(--background-color);
}

.donate_stat_value {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 24px;
    line-height: 1.2;
    color: var(--theme-color);
}

.donate_stat_label {
    font-size: 13px;
    color: #7a7a7a;
}

.donate_qr {
    display: block;
    width: 200px;
    max-width: 100%;
    flex-shrink: 0;
    border-radius: var(--border-radius);
    transition: var(--transition-base);
}

.donate_qr:hover {
    transform: scale(1.03);
}

@media screen and (max-width: 700px) {
    .section {
        padding: 32px 0;
    }

    .gallery_bg {
        width: clamp(110px, 30vw, 180px);
    }

    .section_home {
        margin-top: -24px;
    }

    /* 移动端首屏内容整体上移，避免居中后显得偏下 */
    .hero {
        padding: 64px 18px 210px;
    }

    /* 与原卡片移动端一致：头像 80px、版权上边距收紧 */
    .hero_avatar {
        width: 80px;
        height: 80px;
    }

    .hero_footer {
        margin-top: 28px;
    }

    .donate_card {
        flex-direction: column;
        gap: 20px;
        padding: 20px;
        text-align: center;
    }

    .donate_stats {
        justify-content: center;
    }

    .donate_qr {
        width: 240px;
    }

    .project_sections {
        gap: 20px;
    }
}
</style>
