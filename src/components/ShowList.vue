<script>
export default {
    props: {
        obj: {
            type: Object,
            default: () => ({
                title: '',
                content: '',
                items: [],
            }),
        },
        // 保留旧接口：由外层容器控制卡片间距
        useMarginTop: {
            type: Boolean,
            default: true,
        },
    },
}
</script>

<template>
    <component :is="obj.link ? 'a' : 'div'" :href="obj.link || undefined"
        :target="obj.link ? '_blank' : undefined" rel="noopener noreferrer"
        :class="['loxi_showlist', { loxi_showlist_static: !obj.link }]">
        <div class="card_header">
            <img v-if="obj.logo" :src="obj.logo" class="card_logo" alt="" loading="lazy">
            <div class="card_title">{{ obj.title }}</div>
            <span v-if="obj.link" class="card_arrow" aria-hidden="true">↗</span>
        </div>
        <div v-if="obj.content" class="card_content">{{ obj.content }}</div>
    </component>
</template>

<style scoped>
/* 卡片式列表项：浅色底 + 圆角，无边框、无阴影 */
.loxi_showlist {
    display: block;
    max-width: 100%;
    padding: 12px 14px;
    border-radius: var(--border-radius);
    background-color: var(--theme-color-2);
    transition: var(--transition-base);
    text-decoration: none;
    color: var(--text-color);
    cursor: pointer;
}

.loxi_showlist:hover {
    background-color: var(--theme-color-3);
}

.loxi_showlist_static {
    cursor: default;
}

.card_header {
    display: flex;
    align-items: center;
    gap: 8px;
}

.card_logo {
    width: 24px;
    height: 24px;
    object-fit: contain;
    flex-shrink: 0;
    border-radius: 6px;
}

.card_title {
    font-weight: bold;
    transition: color var(--duration-base) var(--ease-out);
}

.loxi_showlist:hover .card_title {
    color: var(--theme-color);
}

.card_arrow {
    margin-left: auto;
    font-size: 13px;
    color: #b0b0b0;
    transition: var(--transition-base);
}

.loxi_showlist:hover .card_arrow {
    color: var(--theme-color);
    transform: translate(3px, -3px);
}

.card_content {
    margin-top: 6px;
    font-size: 14px;
    line-height: 1.6;
    color: #7a7a7a;
}
</style>
