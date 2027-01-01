<script>
import config from '@/config'

export default {
    props: {
        title: {
            type: String,
            default: ''
        },
        subtitle: {
            type: String,
            default: ''
        },
    },
    data() {
        return {
            assets: config.assets,
        }
    },
    computed: {
        displayTitle() {
            return this.title || this.$t('title.organization')
        },
        displaySubtitle() {
            return this.subtitle || this.$t('title.organizationSub')
        }
    }
}
</script>

<template>
    <header class="dc_title_h2">
        <div class="dc_title_h2_title">{{ displayTitle }}</div>
        <div class="dc_title_h2_subtitle">{{ displaySubtitle }}</div>
        <img v-if="assets.titleLogo" :src="assets.titleLogo" alt="" class="dc_title_h2_logo">
    </header>
</template>

<style scoped>
/* 卡片式标题：保留圆角与浅色底，无边框、无阴影 */
.dc_title_h2 {
    height: 74px;
    padding: 12px 14px;
    border-radius: var(--border-radius);
    background-color: var(--theme-color-2);
    position: relative;
    overflow: hidden;
}

.dc_title_h2_logo {
    position: absolute;
    bottom: -20px;
    right: -10px;
    height: 140px;
    opacity: 0.9;
    user-select: none;
}

.dc_title_h2_title {
    color: var(--theme-color);
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-weight: bold;
    font-size: 24px;
    position: absolute;
    left: 14px;
    bottom: 8px;
    z-index: 3;
}

.dc_title_h2_subtitle {
    font-weight: bold;
    position: absolute;
    right: 12px;
    bottom: -4px;
    font-size: 24px;
    color: var(--border-color);
    z-index: 2;
    user-select: none;
}

@media screen and (max-width: 640px) {
    .dc_title_h2 {
        height: 68px;
    }

    .dc_title_h2_title {
        font-size: 21px;
    }

    .dc_title_h2_subtitle {
        font-size: 18px;
        bottom: 2px;
        opacity: 0.8;
    }

    .dc_title_h2_logo {
        height: 110px;
        opacity: 0.35;
    }
}
</style>
