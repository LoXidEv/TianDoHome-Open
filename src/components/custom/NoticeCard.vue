<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps({
    title: { type: String, default: '' },
    titleKey: { type: String, default: '' },
    content: { type: String, default: '' },
    contentKey: { type: String, default: '' },
    link: { type: String, default: '' },
    logo: { type: String, default: '' },
})

const { t } = useI18n()
const titleText = computed(() => props.title || (props.titleKey ? t(props.titleKey) : ''))
const contentText = computed(() => props.content || (props.contentKey ? t(props.contentKey) : ''))
</script>

<template>
    <component :is="link ? 'a' : 'div'" :href="link || undefined" :target="link ? '_blank' : undefined"
        rel="noopener noreferrer" :class="['notice_card', { notice_card_clickable: !!link }]">
        <div class="notice_header">
            <img v-if="logo" :src="logo" alt="" class="notice_logo">
            <span class="notice_badge">CUSTOM</span>
            <span class="notice_title">{{ titleText }}</span>
        </div>
        <div class="notice_content">{{ contentText }}</div>
    </component>
</template>

<style scoped>
/* 提示卡片：浅色底 + 圆角，无边框、无阴影 */
.notice_card {
    display: block;
    padding: 12px 14px;
    border-radius: var(--border-radius);
    background-color: var(--theme-color-2);
    color: var(--text-color);
    text-decoration: none;
    transition: var(--transition-base);
}

.notice_card_clickable {
    cursor: pointer;
}

.notice_card_clickable:hover {
    background-color: var(--theme-color-3);
}

.notice_card_clickable:hover .notice_title {
    color: var(--theme-color);
}

.notice_header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
}

.notice_logo {
    width: 24px;
    height: 24px;
    object-fit: contain;
}

.notice_badge {
    padding: 2px 6px;
    border-radius: var(--border-radius);
    background-color: var(--theme-color);
    color: #ffffff;
    font-size: 10px;
    letter-spacing: 1px;
}

.notice_title {
    font-weight: bold;
    transition: var(--transition-base);
}

.notice_content {
    font-size: 14px;
    line-height: 1.6;
    color: #7a7a7a;
}
</style>
