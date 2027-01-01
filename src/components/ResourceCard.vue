<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps({
    // 单个资源项配置，字段见 website.jsonc 的 resources.items
    resource: {
        type: Object,
        required: true,
    },
})

const { t } = useI18n()
const showDetail = ref(false)

// 兼容两种写法：直接提供文本，或提供 i18n key
const resolveText = (value, key) => value || (key ? t(key) : '')

const title = computed(() => resolveText(props.resource.title, props.resource.titleKey))
const summary = computed(() => resolveText(props.resource.summary, props.resource.summaryKey))
const initial = computed(() => title.value.trim().charAt(0).toUpperCase() || '?')

const tags = computed(() => props.resource.tags || [])

// 详情弹窗展示的图片：优先使用 images 数组，未配置时回退到封面
const images = computed(() => {
    const list = props.resource.images
    if (Array.isArray(list) && list.length) return list
    return props.resource.cover ? [props.resource.cover] : []
})

// 详细介绍支持字符串、字符串数组或多语言 key
const description = computed(() => {
    const text = resolveText(props.resource.description, props.resource.descriptionKey)
    if (Array.isArray(text)) return text
    return text ? [text] : []
})

// 详情中的元信息，未配置的字段自动隐藏
const metaItems = computed(() =>
    [
        { key: 'version', value: props.resource.version },
        { key: 'updated', value: props.resource.updated },
        { key: 'size', value: props.resource.size },
        { key: 'license', value: props.resource.license },
        { key: 'platform', value: props.resource.platform },
    ]
        .filter((item) => item.value)
        .map((item) => ({ ...item, label: t(`resources.meta.${item.key}`) }))
)

function openDetail() {
    showDetail.value = true
}

function closeDetail() {
    showDetail.value = false
}

function onKeydown(event) {
    if (event.key === 'Escape') closeDetail()
}

// 打开详情时锁定页面滚动，并支持 Esc 关闭
watch(showDetail, (open) => {
    document.body.style.overflow = open ? 'hidden' : ''
    if (open) window.addEventListener('keydown', onKeydown)
    else window.removeEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown)
    if (showDetail.value) document.body.style.overflow = ''
})
</script>

<template>
    <article class="resource_card" v-reveal>
        <div class="resource_cover" @click="openDetail">
            <img v-if="resource.cover" :src="resource.cover" :alt="title" class="resource_cover_image"
                loading="lazy">
            <div v-else class="resource_cover_placeholder">{{ initial }}</div>
        </div>

        <div class="resource_body">
            <div class="resource_heading">
                <img v-if="resource.logo" :src="resource.logo" :alt="title" class="resource_logo" loading="lazy">
                <h3 class="resource_title" @click="openDetail">{{ title }}</h3>
                <span v-if="resource.version" class="resource_version">{{ resource.version }}</span>
            </div>

            <p v-if="summary" class="resource_summary">{{ summary }}</p>

            <div v-if="tags.length" class="resource_tags">
                <span v-for="tag in tags" :key="tag" class="resource_tag">{{ tag }}</span>
            </div>

            <div class="resource_actions">
                <a v-if="resource.link" :href="resource.link" target="_blank" rel="noopener noreferrer"
                    class="resource_btn loxi_button loxi_button--primary">{{ t('resources.visit') }}</a>
                <a v-if="resource.download" :href="resource.download" :download="resource.downloadName || ''"
                    class="resource_btn loxi_button">{{ t('resources.download') }}</a>
                <button type="button" class="resource_btn loxi_button" @click="openDetail">{{ t('resources.detail')
                    }}</button>
            </div>
        </div>

        <Teleport to="body">
            <Transition name="resource_modal">
                <div v-if="showDetail" class="resource_modal_mask" @click.self="closeDetail">
                    <div class="resource_modal" role="dialog" aria-modal="true" :aria-label="title">
                        <button type="button" class="resource_modal_close" :aria-label="t('resources.close')"
                            @click="closeDetail">×</button>

                        <div class="resource_modal_header">
                            <img v-if="resource.logo" :src="resource.logo" :alt="title" class="resource_modal_logo">
                            <div>
                                <div class="resource_modal_title">{{ title }}</div>
                                <div v-if="resource.version" class="resource_modal_version">{{ resource.version }}</div>
                            </div>
                        </div>

                        <div v-if="images.length" :class="['resource_modal_gallery', { is_multiple: images.length > 1 }]">
                            <img v-for="(image, index) in images" :key="image" :src="image"
                                :alt="`${title} ${index + 1}`" class="resource_modal_image" loading="lazy" data-preview>
                        </div>

                        <div v-if="metaItems.length" class="resource_modal_meta">
                            <div v-for="item in metaItems" :key="item.key" class="resource_meta_item">
                                <span class="resource_meta_label">{{ item.label }}</span>
                                <span class="resource_meta_value">{{ item.value }}</span>
                            </div>
                        </div>

                        <div class="resource_modal_desc">
                            <p v-for="(paragraph, index) in description" :key="index">{{ paragraph }}</p>
                            <p v-if="!description.length" class="resource_modal_muted">{{ t('resources.noDescription') }}
                            </p>
                        </div>

                        <div v-if="tags.length" class="resource_tags">
                            <span v-for="tag in tags" :key="tag" class="resource_tag">{{ tag }}</span>
                        </div>

                        <div class="resource_modal_actions">
                            <a v-if="resource.link" :href="resource.link" target="_blank" rel="noopener noreferrer"
                                class="resource_btn loxi_button loxi_button--primary">{{ t('resources.visit') }}</a>
                            <a v-if="resource.download" :href="resource.download" :download="resource.downloadName || ''"
                                class="resource_btn loxi_button">{{ t('resources.download') }}</a>
                            <button type="button" class="resource_btn loxi_button" @click="closeDetail">{{
                                t('resources.close') }}</button>
                        </div>
                    </div>
                </div>
            </Transition>
        </Teleport>
    </article>
</template>

<style scoped>
/* 横版资源卡片：浅色底 + 圆角，无边框、无阴影 */
.resource_card {
    display: grid;
    grid-template-columns: 240px 1fr;
    overflow: hidden;
    border-radius: var(--border-radius);
    background-color: var(--theme-color-2);
}

.resource_cover {
    position: relative;
    min-height: 200px;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    cursor: pointer;
    background: linear-gradient(135deg, var(--navbar-hover), var(--theme-color-3));
}

.resource_cover_image {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.resource_cover_placeholder {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 64px;
    line-height: 1;
    color: var(--theme-color);
    opacity: 0.55;
    user-select: none;
}

.resource_body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 16px;
}

.resource_heading {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
}

.resource_logo {
    width: 28px;
    height: 28px;
    object-fit: contain;
    flex-shrink: 0;
}

.resource_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 20px;
    font-weight: 700;
    line-height: 1.3;
    cursor: pointer;
    transition: color var(--duration-base) var(--ease-out);
}

.resource_title:hover {
    color: var(--theme-color);
}

.resource_version {
    padding: 2px 8px;
    font-size: 12px;
    border-radius: var(--border-radius);
    color: var(--theme-color);
    background-color: var(--navbar-hover);
}

.resource_summary {
    font-size: 14px;
    line-height: 1.7;
    color: #7a7a7a;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
}

.resource_tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

.resource_tag {
    padding: 2px 8px;
    font-size: 12px;
    border-radius: 999px;
    color: var(--theme-color);
    background-color: var(--navbar-hover);
}

.resource_actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: auto;
    padding-top: 4px;
}

/* 按钮沿用 main.css 的统一按钮系统，仅调整卡片内尺寸 */
.resource_btn {
    padding: 7px 14px;
    font-size: 13px;
}

/* ===== 详情弹窗：圆角面板，无边框、无阴影 ===== */
.resource_modal_mask {
    position: fixed;
    inset: 0;
    z-index: 2000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background-color: rgba(0, 0, 0, 0.35);
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
}

.resource_modal {
    position: relative;
    width: 100%;
    max-width: 620px;
    max-height: 85vh;
    overflow-y: auto;
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    border-radius: var(--border-radius);
    background-color: var(--background-color);
}

.resource_modal_close {
    position: absolute;
    top: 12px;
    right: 12px;
    width: 30px;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    line-height: 1;
    border: 1px solid transparent;
    border-radius: 50%;
    background-color: transparent;
    color: var(--text-color);
    cursor: pointer;
    transition:
        background-color 0.16s var(--ease-out),
        border-color 0.16s var(--ease-out),
        color 0.16s var(--ease-out),
        transform 0.16s var(--ease-out);
}

.resource_modal_close:hover {
    border-color: color-mix(in srgb, var(--theme-color) 40%, transparent);
    background-color: color-mix(in srgb, var(--theme-color) 10%, transparent);
    color: var(--theme-color);
    transform: rotate(90deg);
}

.resource_modal_close:active {
    transform: rotate(90deg) scale(0.9);
}

.resource_modal_header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding-right: 28px;
}

.resource_modal_logo {
    width: 40px;
    height: 40px;
    object-fit: contain;
    flex-shrink: 0;
}

.resource_modal_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 22px;
    font-weight: 700;
    line-height: 1.3;
}

.resource_modal_version {
    font-size: 12px;
    color: #7a7a7a;
}

.resource_modal_gallery {
    display: grid;
    grid-template-columns: 1fr;
    gap: 8px;
}

.resource_modal_gallery.is_multiple {
    grid-template-columns: repeat(2, minmax(0, 1fr));
}

.resource_modal_image {
    display: block;
    width: 100%;
    height: auto;
    max-height: 320px;
    object-fit: contain;
    border-radius: var(--border-radius);
    background-color: var(--theme-color-2);
}

.resource_modal_meta {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
    gap: 8px;
}

.resource_meta_item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border-radius: var(--border-radius);
    background-color: var(--theme-color-2);
}

.resource_meta_label {
    font-size: 12px;
    color: #7a7a7a;
}

.resource_meta_value {
    font-size: 14px;
    color: var(--text-color);
    word-break: break-word;
}

.resource_modal_desc {
    font-size: 14px;
    line-height: 1.8;
    color: var(--text-color);
}

.resource_modal_desc p {
    margin: 0 0 8px;
}

.resource_modal_desc p:last-child {
    margin-bottom: 0;
}

.resource_modal_muted {
    color: #9a9a9a;
}

.resource_modal_actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 4px;
}

/* ===== 弹窗动效：折叠展开 + 模糊 ===== */
.resource_modal-enter-active,
.resource_modal-leave-active {
    transition: opacity var(--duration-base) var(--ease-out);
}

.resource_modal-enter-active .resource_modal,
.resource_modal-leave-active .resource_modal {
    transition:
        opacity var(--motion-duration) var(--ease-out),
        filter var(--motion-duration) var(--ease-out),
        transform var(--motion-duration) var(--ease-out);
}

.resource_modal-enter-from,
.resource_modal-leave-to {
    opacity: 0;
}

.resource_modal-enter-from .resource_modal {
    opacity: 0;
    filter: blur(var(--motion-blur));
    transform: perspective(1600px) rotateX(calc(var(--fold-angle) * -0.5)) translateY(18px);
    transform-origin: top center;
}

.resource_modal-leave-to .resource_modal {
    opacity: 0;
    filter: blur(var(--motion-blur));
    transform: translateY(12px);
}

@media screen and (max-width: 700px) {
    .resource_card {
        grid-template-columns: 1fr;
    }

    .resource_cover {
        min-height: 0;
        height: 150px;
        order: -1;
    }

    .resource_modal {
        max-height: 90vh;
        padding: 16px;
    }

    .resource_modal_gallery.is_multiple {
        grid-template-columns: 1fr;
    }
}
</style>
