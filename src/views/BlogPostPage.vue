<script setup>
import { computed, onBeforeUnmount, onMounted, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { blogPosts, blogPostsState, loadBlogPosts } from '@/utils/blogPosts'
import CommentBoard from '@/components/CommentBoard.vue'

const route = useRoute()
const { t } = useI18n()

// 文章许可协议：CC BY-NC-SA 4.0
const LICENSE_URL = 'https://creativecommons.org/licenses/by-nc-sa/4.0/'

// 文章来自后端 API（失败时回退本地 Markdown，见 utils/blogPosts.js），已按日期倒序
const posts = computed(() => blogPosts.value)

const post = computed(() => {
    const id = String(route.params.id || '')
    return posts.value.find(item => String(item.id) === id) || null
})

const postIndex = computed(() => {
    if (!post.value) return -1
    return posts.value.findIndex(item => item.id === post.value.id)
})

const prevPost = computed(() => (postIndex.value > 0 ? posts.value[postIndex.value - 1] : null))
const nextPost = computed(() => (
    postIndex.value >= 0 && postIndex.value < posts.value.length - 1
        ? posts.value[postIndex.value + 1]
        : null
))

// 内容来源：原创 / 转载 / 网络收集
const ORIGINS = ['original', 'repost', 'collected']
const originOf = (item) => (
    item && ORIGINS.includes(item.origin) ? item.origin : 'original'
)

const postOrigin = computed(() => originOf(post.value))
const sourceUrl = computed(() => {
    const raw = String(post.value?.sourceUrl || '').trim()
    return /^(https?:\/\/|\/)/.test(raw) ? raw : ''
})
const sourceLabel = computed(() => String(post.value?.source || '').trim() || sourceUrl.value)

const formatDate = (value) => String(value || '').replaceAll('-', '.')
const tagsOf = (item) => (item.tags || []).filter(Boolean)
const postLink = (item) => `/blog/${encodeURIComponent(item.id)}`
const readingTime = (item) => item.readingTime || 1

watchEffect(() => {
    if (typeof document === 'undefined') return
    document.title = post.value
        ? `${post.value.title} · ${t('website.name')}`
        : t('website.title')
})

onMounted(() => {
    // 阅读页降低背景图不透明度，让正文直接呈现在更干净的背景上
    document.documentElement.classList.add('is-reading')
    // 直接访问文章链接时也按需加载后端文章
    loadBlogPosts()
})

onBeforeUnmount(() => {
    document.documentElement.classList.remove('is-reading')
    if (typeof document !== 'undefined') document.title = t('website.title')
})
</script>

<template>
    <div class="blog_post">
        <RouterLink to="/blog" class="blog_back">
            <span aria-hidden="true">←</span>
            {{ $t('blog.backToList') }}
        </RouterLink>

        <div v-if="post" class="post_article">
            <!-- 封面在标题之上 -->
            <img v-if="post.cover" class="post_cover" :src="post.cover"
                :alt="post.coverAlt || post.title" data-preview>

            <header class="post_head">
                <div class="post_meta">
                    <span :class="['post_origin', `is-${postOrigin}`]">{{ $t(`blog.origin.${postOrigin}`) }}</span>
                    <span>{{ formatDate(post.date) }}</span>
                    <span v-if="post.category">{{ post.category }}</span>
                    <span>{{ $t('blog.readingTime', { count: readingTime(post) }) }}</span>
                </div>
                <h1 class="post_title">{{ post.title }}</h1>
                <p class="post_excerpt">{{ post.excerpt }}</p>
                <div v-if="tagsOf(post).length" class="post_tags">
                    <span v-for="tag in tagsOf(post)" :key="tag" class="post_tag">{{ tag }}</span>
                </div>
                <!-- 内容来源说明 -->
                <p class="post_origin_note">
                    <span>{{ $t(`blog.origin.${postOrigin}Note`) }}</span>
                    <span v-if="sourceLabel" class="post_origin_source">
                        {{ $t('blog.origin.source') }}：
                        <a v-if="sourceUrl" :href="sourceUrl" target="_blank" rel="noopener noreferrer">{{ sourceLabel }}</a>
                        <template v-else>{{ sourceLabel }}</template>
                    </span>
                </p>
            </header>

            <!-- 正文：Markdown 渲染后的 HTML（见 utils/blogPosts.js） -->
            <div class="post_body" v-html="post.html"></div>

            <!-- 文章底部版权许可卡片：CC 图标作为背景装饰 -->
            <aside class="post_license">
                <svg class="post_license_bg" viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="10.6" fill="none" stroke="currentColor" stroke-width="1" />
                    <text x="12" y="15.6" text-anchor="middle" font-size="8.6" font-weight="700"
                        font-family="Poppins Bold, sans-serif" fill="currentColor">CC</text>
                </svg>
                <div class="post_license_body">
                    <span class="post_license_label">{{ $t('blog.licenseTitle') }}</span>
                    <a class="post_license_name" :href="LICENSE_URL" target="_blank" rel="noopener noreferrer">
                        <svg class="post_license_icon" viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="12" cy="12" r="9.4" fill="none" stroke="currentColor" stroke-width="1.6" />
                            <text x="12" y="15.1" text-anchor="middle" font-size="8.6" font-weight="700"
                                font-family="Poppins Bold, sans-serif" fill="currentColor">CC</text>
                        </svg>
                        <span>CC BY-NC-SA 4.0</span>
                        <span class="post_license_arrow" aria-hidden="true">↗</span>
                    </a>
                    <p class="post_license_text">{{ $t('blog.licenseDesc') }}</p>
                </div>
            </aside>

            <nav v-if="prevPost || nextPost" class="post_nav">
                <RouterLink v-if="prevPost" :to="postLink(prevPost)" class="post_nav_item">
                    <span class="post_nav_label">{{ $t('blog.prev') }}</span>
                    <span class="post_nav_title">{{ prevPost.title }}</span>
                </RouterLink>
                <RouterLink v-if="nextPost" :to="postLink(nextPost)" class="post_nav_item is_next">
                    <span class="post_nav_label">{{ $t('blog.next') }}</span>
                    <span class="post_nav_title">{{ nextPost.title }}</span>
                </RouterLink>
            </nav>

            <!-- 评论区：每篇文章使用独立评论串 -->
            <CommentBoard :key="post.id" :path="`/blog/${post.id}`" />
        </div>

        <!-- 文章数据仍在请求中：展示加载占位（顶部面包屑也会提示正在加载），不误报「文章不存在」 -->
        <div v-else-if="!blogPostsState.done" class="post_empty">
            <span class="post_empty_title">{{ $t('blog.detailLoading') }}</span>
        </div>
        <div v-else class="post_empty">
            <span class="post_empty_title">{{ $t('blog.notFound') }}</span>
            <span class="post_empty_hint">{{ $t('blog.notFoundHint') }}</span>
            <RouterLink to="/blog" class="post_empty_back">{{ $t('blog.backToList') }}</RouterLink>
        </div>
    </div>
</template>

<style scoped>
.blog_post {
    max-width: 860px;
    margin: 0 auto;
    padding: 10px 0 30px;
}

.blog_back {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 14px;
    padding: 6px 12px;
    font-size: 13px;
    color: #7a7a7a;
    text-decoration: none;
    background-color: var(--background-color);
    border-radius: 999px;
    transition: color 0.3s var(--ease-out);
}

.blog_back:hover {
    color: var(--theme-color);
}

/* 阅读页不使用卡片：内容直接浮在（降低了背景图不透明度的）背景之上 */
.post_article {
    padding: 0;
}

/* 进入页面时内容依次模糊折叠展开 */
@keyframes postContentIn {
    from {
        opacity: 0;
        filter: blur(var(--motion-blur));
        transform: translateY(22px);
    }

    to {
        opacity: 1;
        filter: blur(0);
        transform: translateY(0);
    }
}

.post_head {
    padding: 2px 0 24px;
    animation: postContentIn 0.62s var(--ease-out) 0.08s both;
}

.post_meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #9a9a9a;
}

/* 内容来源徽标：原创突出主题色，转载 / 网络收集保持灰色 */
.post_origin {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    line-height: 1.5;
    letter-spacing: 0.06em;
    color: #7a7a7a;
    background-color: var(--theme-color-2);
    border-radius: 999px;
}

.post_origin.is-original {
    color: var(--theme-color);
    background-color: color-mix(in srgb, var(--theme-color) 14%, transparent);
}

.post_origin_note {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    margin-top: 16px;
    font-size: 12px;
    line-height: 1.7;
    color: #9a9a9a;
}

.post_origin_source a {
    color: var(--theme-color);
    text-decoration: none;
    transition: var(--transition-base);
}

.post_origin_source a:hover {
    text-decoration: underline;
}

.post_title {
    margin-top: 14px;
    font-family: 'GenSenRounded-B';
    font-size: clamp(32px, 5vw, 52px);
    font-weight: 400;
    line-height: 1.16;
}

.post_excerpt {
    max-width: 640px;
    margin-top: 16px;
    font-size: 16px;
    line-height: 1.8;
    color: #7a7a7a;
}

.post_tags {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 18px;
}

.post_tag {
    padding: 4px 10px;
    font-size: 11px;
    line-height: 1;
    color: #7a7a7a;
    background-color: var(--theme-color-2);
    border-radius: 999px;
}

.post_cover {
    display: block;
    width: 100%;
    max-height: 420px;
    margin-bottom: 22px;
    object-fit: cover;
    border-radius: var(--border-radius);
    cursor: zoom-in;
    animation: postContentIn 0.62s var(--ease-out) both;
}

/* 正文与标题左对齐（多 10px 内边距），不再在大容器内居中显得靠里 */
.post_body {
    max-width: 720px;
    margin: 34px 0 0;
    padding: 0 10px;
    animation: postContentIn 0.62s var(--ease-out) 0.16s both;
}

/* 文章底部版权许可卡片：浅色卡片 + 大号 CC 图标背景 */
.post_license {
    position: relative;
    max-width: 720px;
    margin: 32px 0 0;
    padding: 20px 22px;
    overflow: hidden;
    background-color: var(--background-color);
    border-radius: var(--border-radius);
    animation: postContentIn 0.62s var(--ease-out) 0.2s both;
}

.post_license_bg {
    position: absolute;
    right: -26px;
    bottom: -42px;
    width: 190px;
    height: 190px;
    color: var(--theme-color);
    opacity: 0.14;
    transform: rotate(-10deg);
    pointer-events: none;
}

.post_license_body {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
}

.post_license_label {
    font-size: 11px;
    letter-spacing: 0.08em;
    color: #9a9a9a;
}

.post_license_name {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: 'Poppins SemiBold';
    font-size: 14px;
    line-height: 1.4;
    color: var(--theme-color);
    text-decoration: none;
}

.post_license_icon {
    display: inline-block;
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    overflow: visible;
}

.post_license_arrow {
    font-size: 12px;
    transition: transform 0.3s var(--ease-out);
}

.post_license_name:hover .post_license_arrow {
    transform: translate(2px, -2px);
}

.post_license_text {
    max-width: 500px;
    font-size: 12px;
    line-height: 1.75;
    color: #7a7a7a;
}

.post_article :deep(.comments) {
    animation: postContentIn 0.62s var(--ease-out) 0.3s both;
}

/* Markdown 渲染内容（v-html）需要 :deep 才能命中 */
.post_body :deep(h2) {
    margin: 38px 0 14px;
    font-family: 'GenSenRounded-B';
    font-size: 26px;
    font-weight: 400;
    line-height: 1.3;
}

.post_body :deep(h3) {
    margin: 28px 0 10px;
    font-family: 'GenSenRounded-B';
    font-size: 20px;
    font-weight: 400;
    line-height: 1.4;
}

.post_body :deep(p) {
    margin: 16px 0;
    font-size: 15px;
    line-height: 1.95;
    color: var(--text-color);
}

.post_body :deep(blockquote) {
    margin: 26px 0;
    padding: 16px 20px;
    font-size: 15px;
    line-height: 1.8;
    color: var(--text-color);
    background-color: var(--theme-color-2);
    border-left: 3px solid var(--theme-color);
    border-radius: 0 var(--border-radius) var(--border-radius) 0;
}

.post_body :deep(blockquote p) {
    margin: 0;
}

.post_body :deep(ul),
.post_body :deep(ol) {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 18px 0;
    padding-left: 20px;
    font-size: 15px;
    line-height: 1.8;
    color: var(--text-color);
}

.post_body :deep(li)::marker {
    color: var(--theme-color);
}

.post_body :deep(pre) {
    margin: 24px 0;
    padding: 18px 20px;
    overflow-x: auto;
    font-family: 'MonaspaceKryptonVarVF', monospace;
    font-size: 13px;
    line-height: 1.7;
    color: var(--text-color);
    background-color: var(--theme-color-3);
    border-radius: var(--border-radius);
}

.post_body :deep(pre code) {
    font-family: inherit;
    font-size: inherit;
}

.post_body :deep(:not(pre) > code) {
    padding: 1px 6px;
    font-family: 'MonaspaceKryptonVarVF', monospace;
    font-size: 13px;
    background-color: var(--theme-color-2);
    border-radius: 4px;
}

.post_body :deep(img) {
    display: block;
    width: 100%;
    margin: 26px 0;
    border-radius: var(--border-radius);
    cursor: zoom-in;
}

.post_body :deep(a) {
    color: var(--theme-color);
}

.post_body :deep(hr) {
    margin: 30px 0;
    border: none;
    height: 2px;
    background-color: var(--theme-color-3);
}

.post_nav {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 54px;
    padding-top: 26px;
    border-top: 2px solid var(--theme-color-3);
    animation: postContentIn 0.62s var(--ease-out) 0.24s both;
}

.post_nav_item {
    display: flex;
    flex: 1 1 240px;
    flex-direction: column;
    gap: 5px;
    padding: 16px 18px;
    color: var(--text-color);
    text-decoration: none;
    background-color: var(--background-color);
    border-radius: var(--border-radius);
    transition: background-color 0.3s var(--ease-out);
}

.post_nav_item:hover {
    background-color: var(--theme-color-2);
}

.post_nav_item.is_next {
    align-items: flex-end;
    text-align: right;
}

.post_nav_label {
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: #9a9a9a;
}

.post_nav_title {
    font-size: 14px;
    line-height: 1.5;
}

.post_empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 70px 20px;
    text-align: center;
    background-color: var(--background-color);
    border-radius: var(--border-radius);
}

.post_empty_title {
    font-size: 18px;
    color: var(--text-color);
}

.post_empty_hint {
    font-size: 13px;
    color: #9a9a9a;
}

.post_empty_back {
    margin-top: 6px;
    font-size: 13px;
    color: var(--theme-color);
    text-decoration: none;
}

@media screen and (max-width: 640px) {
    .blog_post {
        padding-top: 0;
    }

    /* 移动端保持原来的正文宽度，不加额外内边距 */
    .post_body {
        margin: 34px auto 0;
        padding: 0;
    }

    .post_title {
        font-size: 32px;
    }

    .post_nav_item {
        flex-basis: 100%;
    }

    .post_license {
        padding: 18px;
    }

    .post_license_bg {
        right: -30px;
        bottom: -34px;
        width: 150px;
        height: 150px;
    }
}
</style>
