<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import config from '@/config'

/**
 * 文章评论区：沿用之前一言板的 Twikoo 服务（配置见 website.jsonc → blog.comments）。
 * - 进入可视区后才加载 Twikoo 脚本，避免拖慢首屏；
 * - 每篇文章用独立 path 区分评论串；
 * - 样式沿用站内卡片语言（浅色底、圆角、无阴影）。
 */
const props = defineProps({
    path: {
        type: String,
        required: true,
    },
})

const { t, locale } = useI18n()
const boardConfig = computed(() => (config.blog && config.blog.comments) || {})

const boardEl = ref(null)
// loading / ready / error
const status = ref('loading')

let observer = null
let started = false
let initializing = false

// Twikoo 自带文案的语言映射
const twikooLang = computed(() => {
    if (locale.value === 'en') return 'en'
    if (locale.value === 'tc') return 'zh-TW'
    return 'zh-CN'
})

function loadTwikoo() {
    return new Promise((resolve, reject) => {
        if (window.twikoo) {
            resolve(window.twikoo)
            return
        }
        const script = document.createElement('script')
        script.src = boardConfig.value.cdn
        script.async = true
        script.onload = () => (window.twikoo ? resolve(window.twikoo) : reject(new Error('twikoo missing')))
        script.onerror = () => reject(new Error('twikoo load failed'))
        document.head.appendChild(script)
    })
}

async function initBoard() {
    if (!boardConfig.value.enabled || !boardEl.value || initializing) return
    initializing = true
    try {
        const twikoo = await loadTwikoo()
        // 重新初始化（切换语言）前清空上一次渲染的内容
        boardEl.value.innerHTML = ''
        await twikoo.init({
            envId: boardConfig.value.envId,
            el: boardEl.value,
            path: props.path,
            lang: twikooLang.value,
        })
        status.value = 'ready'
    } catch {
        status.value = 'error'
    } finally {
        initializing = false
    }
}

onMounted(() => {
    if (!boardConfig.value.enabled) return
    // 滚动到附近再初始化，避免首屏加载第三方脚本
    if (typeof IntersectionObserver === 'undefined') {
        started = true
        initBoard()
        return
    }
    observer = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        observer = null
        if (started) return
        started = true
        initBoard()
    }, { rootMargin: '200px' })
    if (boardEl.value) observer.observe(boardEl.value)
})

// 切换语言后按新语言重新渲染评论区
watch(locale, () => {
    if (!started || status.value !== 'ready') return
    initBoard()
})

onBeforeUnmount(() => {
    if (observer) observer.disconnect()
})
</script>

<template>
    <section v-if="boardConfig.enabled" class="comments">
        <div class="comments_head">
            <h2 class="comments_title">{{ t('blog.commentsTitle') }}</h2>
            <span class="comments_hint">{{ t('blog.commentsHint') }}</span>
        </div>

        <div ref="boardEl" class="comments_widget"></div>

        <p v-if="status === 'loading'" class="comments_status">{{ t('blog.commentsLoading') }}</p>
        <p v-else-if="status === 'error'" class="comments_status">{{ t('blog.commentsError') }}</p>
    </section>
</template>

<style scoped>
.comments {
    max-width: 720px;
    margin: 46px auto 0;
    padding-top: 26px;
    border-top: 2px solid var(--theme-color-3);
}

.comments_head {
    display: flex;
    align-items: baseline;
    gap: 10px;
    margin-bottom: 14px;
}

.comments_title {
    font-family: 'GenSenRounded-B';
    font-size: 20px;
    font-weight: 400;
    line-height: 1.3;
}

.comments_hint {
    font-size: 12px;
    color: #9a9a9a;
}

.comments_widget {
    min-height: 40px;
}

.comments_status {
    margin-top: 10px;
    font-size: 13px;
    color: #9a9a9a;
    text-align: center;
}

/* ===== Twikoo 外观重写：沿用站内卡片语言 ===== */
.comments_widget :deep(.twikoo) {
    color: var(--text-color);
    font-size: 14px;
}

/* ---- 评论区标题 / 空态 ---- */
.comments_widget :deep(.tk-comments-title) {
    margin-bottom: 12px;
    font-size: 13px;
    font-weight: normal;
    letter-spacing: 0.02em;
    color: #9a9a9a;
}

.comments_widget :deep(.tk-comments-container) {
    min-height: 6rem;
}

.comments_widget :deep(.tk-comments-no) {
    font-size: 13px;
    color: #9a9a9a;
}

.comments_widget :deep(.tk-comments-error) {
    font-size: 12px;
    color: #c0564f;
}

/* ---- 单条评论 ---- */
.comments_widget :deep(.tk-comment) {
    display: flex;
    margin-top: 8px;
    padding: 14px 16px;
    background-color: var(--theme-color-2);
    border-left: 3px solid var(--theme-color);
    border-radius: var(--border-radius);
    word-break: break-word;
}

.comments_widget :deep(.tk-avatar) {
    width: 2.2rem;
    height: 2.2rem;
    margin-right: 0.75rem;
    overflow: hidden;
    border-radius: 50%;
    background-color: var(--theme-color-3);
}

.comments_widget :deep(.tk-avatar .tk-avatar-img) {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: 50%;
}

.comments_widget :deep(.tk-main) {
    flex: 1;
    width: 0;
}

.comments_widget :deep(.tk-nick),
.comments_widget :deep(.tk-nick-link) {
    font-family: 'Poppins SemiBold', 'GenSenRounded-B';
    font-size: 13px;
    color: var(--text-color);
    text-decoration: none;
}

.comments_widget :deep(.tk-nick-link:hover) {
    color: var(--theme-color);
}

.comments_widget :deep(.tk-time) {
    font-size: 12px;
    color: #9a9a9a;
}

.comments_widget :deep(.tk-tag),
.comments_widget :deep(.tk-tag-green),
.comments_widget :deep(.tk-tag-yellow),
.comments_widget :deep(.tk-tag-blue),
.comments_widget :deep(.tk-tag-red) {
    padding: 0 8px;
    font-size: 11px;
    line-height: 18px;
    color: var(--theme-color);
    background-color: color-mix(in srgb, var(--theme-color) 12%, transparent);
    border: none;
    border-radius: 9px;
}

.comments_widget :deep(.tk-content) {
    margin-top: 8px;
    max-height: none;
    overflow: visible;
    font-size: 14px;
    line-height: 1.8;
    color: var(--text-color);
}

.comments_widget :deep(.tk-content code) {
    padding: 1px 6px;
    font-size: 12px;
    background-color: var(--theme-color-3);
    border-radius: 4px;
}

.comments_widget :deep(.tk-content pre) {
    padding: 12px;
    overflow-x: auto;
    background-color: var(--theme-color-3);
    border-radius: var(--border-radius);
}

.comments_widget :deep(.tk-content img) {
    max-width: 100%;
    max-height: 320px;
    border-radius: var(--border-radius);
}

.comments_widget :deep(.tk-extras) {
    margin-top: 6px;
    font-size: 11px;
    color: #b0b0b0;
}

.comments_widget :deep(.tk-extra) {
    margin-top: 0;
    margin-right: 10px;
}

.comments_widget :deep(.tk-icon),
.comments_widget :deep(.tk-icon.__comment),
.comments_widget :deep(.tk-icon.__comments) {
    color: #b0b0b0;
}

.comments_widget :deep(.tk-actions) {
    margin-left: 12px;
}

.comments_widget :deep(.tk-action-link) {
    margin-left: 10px;
    font-size: 12px;
    color: #9a9a9a;
}

.comments_widget :deep(.tk-action-link:hover) {
    color: var(--theme-color);
}

.comments_widget :deep(.tk-action-icon) {
    color: currentColor;
}

.comments_widget :deep(.tk-action-count) {
    font-size: 12px;
    color: inherit;
}

/* ---- 楼中楼 ---- */
.comments_widget :deep(.tk-replies) {
    margin-top: 10px;
    padding: 4px 12px;
    max-height: none;
    background-color: var(--theme-color-3);
    border-radius: var(--border-radius);
}

.comments_widget :deep(.tk-replies .tk-comment) {
    margin-top: 0;
    padding: 10px 0;
    background-color: transparent;
    border-left: none;
}

.comments_widget :deep(.tk-replies .tk-comment + .tk-comment) {
    border-top: 1px solid var(--theme-color-2);
}

.comments_widget :deep(.tk-replies .tk-avatar) {
    width: 1.6rem;
    height: 1.6rem;
}

.comments_widget :deep(.tk-replies .tk-content) {
    font-size: 13px;
}

/* 展开更多 / 加载更多 */
.comments_widget :deep(.tk-expand) {
    width: 100%;
    padding: 8px 0;
    font-size: 12px;
    color: var(--theme-color);
    background-color: transparent;
    border-radius: var(--border-radius);
    transition: background-color 0.2s var(--ease-out);
}

.comments_widget :deep(.tk-expand:hover),
.comments_widget :deep(.tk-expand:active) {
    background-color: var(--theme-color-2);
}

/* ---- 评论表单 ---- */
.comments_widget :deep(.tk-submit) {
    margin-top: 12px;
    padding: 14px 16px;
    background-color: var(--theme-color-2);
    border-radius: var(--border-radius);
}

.comments_widget :deep(.tk-comment .tk-submit) {
    margin-top: 10px;
    padding: 0;
    background-color: transparent;
}

.comments_widget :deep(.tk-submit .tk-avatar) {
    display: none;
}

.comments_widget :deep(.tk-row.actions) {
    margin: 10px 0 0;
    justify-content: flex-end;
}

.comments_widget :deep(.tk-submit-action-icon) {
    margin-right: 12px;
    color: #9a9a9a;
}

.comments_widget :deep(.tk-submit-action-icon svg:hover) {
    color: var(--theme-color);
    opacity: 1;
}

.comments_widget :deep(.tk-error-message) {
    font-size: 12px;
    color: #c0564f;
}

/* ---- 输入控件 ---- */
.comments_widget :deep(.el-input__inner),
.comments_widget :deep(.el-textarea__inner) {
    font-family: inherit;
    font-size: 13px;
    color: var(--text-color);
    background-color: var(--background-color);
    border: 2px solid var(--theme-color-3);
    border-radius: var(--border-radius);
    box-shadow: none;
    transition:
        background-color 0.2s var(--ease-out),
        border-color 0.2s var(--ease-out);
}

.comments_widget :deep(.el-input__inner::placeholder),
.comments_widget :deep(.el-textarea__inner::placeholder) {
    color: #a8a8a8;
}

.comments_widget :deep(.el-input__inner:hover),
.comments_widget :deep(.el-textarea__inner:hover) {
    border-color: var(--theme-color-3);
}

.comments_widget :deep(.el-input__inner:focus),
.comments_widget :deep(.el-textarea__inner:focus) {
    border-color: var(--theme-color);
}

.comments_widget :deep(.el-input-group__prepend),
.comments_widget :deep(.el-input-group__append) {
    font-size: 12px;
    color: #9a9a9a;
    background-color: var(--theme-color-3);
    border: none;
    border-radius: var(--border-radius);
}

.comments_widget :deep(.el-textarea .el-input__count) {
    font-size: 11px;
    color: #b0b0b0;
    background: transparent;
}

/* ---- 按钮 ---- */
.comments_widget :deep(.el-button) {
    font-family: inherit;
    font-size: 13px;
    border-radius: var(--border-radius);
    box-shadow: none;
    transition: var(--transition-base);
}

.comments_widget :deep(.el-button--primary) {
    padding: 8px 18px;
    color: var(--background-color);
    background-color: var(--theme-color);
    border-color: var(--theme-color);
}

.comments_widget :deep(.el-button--primary:hover),
.comments_widget :deep(.el-button--primary:focus) {
    color: var(--background-color);
    background-color: var(--theme-color);
    border-color: var(--theme-color);
    opacity: 0.9;
}

.comments_widget :deep(.el-button--primary.is-disabled),
.comments_widget :deep(.el-button--primary.is-disabled:hover) {
    color: var(--background-color);
    background-color: var(--theme-color);
    border-color: transparent;
    opacity: 0.45;
}

.comments_widget :deep(.el-button--text) {
    color: var(--theme-color);
}

/* 预览 */
.comments_widget :deep(.tk-preview-container) {
    margin: 10px 0 0;
    padding: 10px 12px;
    background-color: var(--theme-color-3);
    border: none;
    border-radius: var(--border-radius);
}

/* ---- 分页 ---- */
.comments_widget :deep(.tk-pagination) {
    margin-top: 12px;
    font-size: 12px;
    color: #9a9a9a;
}

.comments_widget :deep(.tk-pagination-pager) {
    width: 1.9rem;
    height: 1.9rem;
    border-radius: var(--border-radius);
    transition: var(--transition-base);
}

.comments_widget :deep(.tk-pagination-pager:hover) {
    background-color: var(--theme-color-2);
}

.comments_widget :deep(.tk-pagination-pager.__current) {
    color: var(--background-color);
    background-color: var(--theme-color);
}

.comments_widget :deep(.tk-footer) {
    margin-top: 12px;
    font-size: 11px;
    color: #b0b0b0;
}

/* ---- 表情面板 ---- */
.comments_widget :deep(.OwO .OwO-body) {
    color: var(--text-color);
    background-color: var(--background-color);
    border: 1px solid var(--theme-color-3);
    border-radius: var(--border-radius);
}

.comments_widget :deep(.OwO .OwO-body .OwO-items .OwO-item) {
    border-radius: 6px;
}

.comments_widget :deep(.OwO .OwO-body .OwO-items .OwO-item:hover) {
    background-color: var(--theme-color-2);
    box-shadow: none;
}

.comments_widget :deep(.OwO .OwO-body .OwO-bar) {
    border-top: 1px solid var(--theme-color-3);
    border-radius: 0 0 var(--border-radius) var(--border-radius);
}

.comments_widget :deep(.OwO .OwO-body .OwO-bar .OwO-packages li:hover),
.comments_widget :deep(.OwO .OwO-body .OwO-bar .OwO-packages .OwO-package-active) {
    background-color: var(--theme-color-2);
}

/* ---- 图片灯箱 ---- */
.comments_widget :deep(.tk-lightbox) {
    background-color: rgba(0, 0, 0, 0.55);
    -webkit-backdrop-filter: blur(4px);
    backdrop-filter: blur(4px);
}

.comments_widget :deep(.tk-lightbox-image) {
    border-radius: var(--border-radius);
}

@media screen and (max-width: 640px) {
    .comments {
        margin-top: 38px;
        padding-top: 22px;
    }

    .comments_widget :deep(.tk-comment) {
        padding: 12px 12px;
    }
}
</style>
