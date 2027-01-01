<script setup>
import { useI18n } from 'vue-i18n'
import config from '@/config'

/**
 * 全站页脚：作为页面正常文档流的一部分跟在所有内容之后，
 * 滚动到底部时自然出现，就像页面原本就有页脚一样。
 * 容器内人物形象像下雪一样从上往下飘落，居中展示站点 Logo / 名称 / 设计版权声明。
 */
const { t } = useI18n()
const assets = config.assets
const currentYear = new Date().getFullYear()

// 飘落的人物小图来自配置 assets.footerCharacters（留空时不飘落）
const CHARACTERS = (Array.isArray(assets.footerCharacters) ? assets.footerCharacters : []).filter(Boolean)

const narrow = typeof window !== 'undefined' && window.innerWidth < 640
const flakeCount = narrow ? 8 : 14

// 位置、大小、速度随机；负延迟让页脚刚进入视野时就已经有正在飘落的人物
const flakes = CHARACTERS.length === 0 ? [] : Array.from({ length: flakeCount }, (_, index) => {
    const duration = 8 + Math.random() * 7
    const delay = -Math.random() * duration
    const size = (narrow ? 24 : 30) + Math.random() * 28
    const left = Math.random() * 100
    const drift = (Math.random() * 2 - 1) * 120
    const spin = (Math.random() * 2 - 1) * 24
    const opacity = 0.55 + Math.random() * 0.35
    return {
        id: `${index}-${Math.round(Math.random() * 1e6)}`,
        src: CHARACTERS[index % CHARACTERS.length] || CHARACTERS[0],
        style: {
            left: `${left.toFixed(2)}%`,
            width: `${size.toFixed(0)}px`,
            opacity: opacity.toFixed(2),
            '--flake-drift': `${drift.toFixed(0)}px`,
            '--flake-spin': `${spin.toFixed(0)}deg`,
            '--flake-duration': `${duration.toFixed(2)}s`,
            '--flake-delay': `${delay.toFixed(2)}s`,
        },
    }
})
</script>

<template>
    <footer class="site_footer" role="contentinfo" :aria-label="t('footer.aria')">
        <!-- 人物形象飘落层（配置 assets.footerCharacters 为空时不渲染） -->
        <div v-if="flakes.length" class="site_footer_snow" aria-hidden="true">
            <img v-for="flake in flakes" :key="flake.id" :src="flake.src" alt="" class="site_footer_flake"
                :style="flake.style" loading="lazy">
        </div>

        <div class="site_footer_inner">
            <img v-if="assets.logo" :src="assets.logo" :alt="t('website.name')" class="site_footer_logo"
                loading="lazy">
            <h2 class="site_footer_name">{{ t('website.name') }}</h2>
            <p class="site_footer_credit">{{ t('footer.designCredit', { year: currentYear }) }}</p>
        </div>
    </footer>
</template>

<style scoped>
.site_footer {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 50vh;
    height: 50svh;
    min-height: 320px;
    padding: 40px 24px 100px;
    overflow: hidden;
    background-color: var(--background-color-navbar);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
}

.site_footer_snow {
    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    pointer-events: none;
}

.site_footer_flake {
    position: absolute;
    top: 0;
    height: auto;
    user-select: none;
    will-change: transform;
    animation: siteFooterSnowfall var(--flake-duration) linear var(--flake-delay) infinite;
}

/* 在页脚容器内从上往下飘落 */
@keyframes siteFooterSnowfall {
    0% {
        transform: translate3d(0, -15vh, 0) rotate(-6deg);
    }

    100% {
        transform: translate3d(var(--flake-drift), 65vh, 0) rotate(var(--flake-spin));
    }
}

.site_footer_inner {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    max-width: min(90vw, 560px);
    text-align: center;
}

/* Logo 头像块：由主题配置 logoBackground 控制底色，内边距留白 */
.site_footer_logo {
    box-sizing: border-box;
    width: 72px;
    height: 72px;
    padding: 10px;
    object-fit: contain;
    background-color: var(--logo-background);
    border-radius: var(--border-radius);
    user-select: none;
}

.site_footer_name {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: clamp(24px, 4vw, 34px);
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: -0.02em;
    color: var(--text-color);
}

.site_footer_credit {
    font-size: 13px;
    line-height: 1.7;
    color: #7a7a7a;
}

@media screen and (max-width: 640px) {
    .site_footer {
        padding: 32px 18px 88px;
    }

    .site_footer_logo {
        width: 64px;
        height: 64px;
        padding: 9px;
    }
}
</style>
