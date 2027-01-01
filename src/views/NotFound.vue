<script setup>
import config from '@/config'

const assets = config.assets
</script>

<template>
    <div class="notfound_page">
        <div class="notfound_card">
            <img :src="assets.notFoundLeft" alt="" class="notfound_bg_left" />
            <div class="notfound_content">
                <div class="notfound_title" v-reveal>{{ $t('notfound.title') }}</div>
                <div class="notfound_subtitle" v-reveal>{{ $t('notfound.subtitle') }}</div>
                <RouterLink to="/" class="loxi_button" v-reveal>
                    {{ $t('notfound.back') }}
                </RouterLink>
            </div>
            <img :src="assets.notFoundRight" alt="" class="notfound_bg_right" />
        </div>
    </div>
</template>

<style scoped>
/* 404 页：卡片在页面中居中，文本保持左对齐 */
.notfound_page {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: calc(100vh - 200px);
}

/* 404 卡片：白色底 + 圆角，无边框、无阴影 */
.notfound_card {
    position: relative;
    width: 100%;
    height: 340px;
    border-radius: var(--border-radius);
    background-color: var(--background-color);
    overflow: hidden;
}

.notfound_content {
    z-index: 3;
    position: absolute;
    top: 50%;
    left: 24px;
    transform: translateY(-50%);
    text-align: left;
}

.notfound_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: clamp(28px, 4vw, 34px);
    font-weight: 700;
    line-height: 1.25;
}

.notfound_subtitle {
    margin: 8px 0 20px;
    font-size: 22px;
    color: #7a7a7a;
}

.notfound_bg_left,
.notfound_bg_right {
    position: absolute;
    top: 0;
    height: 100%;
    object-fit: contain;
    user-select: none;
    pointer-events: none;
    transition: var(--transition-base);
}

.notfound_bg_left {
    left: 0;
    z-index: 2;
}

.notfound_bg_right {
    right: 0;
    z-index: 1;
}

@media screen and (max-width: 680px) {
    .notfound_card {
        height: 300px;
    }

    .notfound_bg_left,
    .notfound_bg_right {
        opacity: 0.35;
    }

    .notfound_content {
        left: 18px;
        right: 18px;
    }
}
</style>
