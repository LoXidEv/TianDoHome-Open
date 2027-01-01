<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { noticeState } from '@/utils/notice'

/**
 * 全站统一的顶部面包屑提示。
 * 视觉沿用导航栏的浅色毛玻璃 + 主题色，与站点卡片同一套圆角语言。
 */
const { t } = useI18n()

const segments = computed(() => {
    const brand = t('website.name')
    return [brand, ...noticeState.crumbs]
})

const isLoading = computed(() => noticeState.tone === 'loading')
</script>

<template>
    <Teleport to="body">
        <Transition name="top_notice">
            <div v-if="noticeState.visible" :class="['top_notice', `is_${noticeState.tone}`]" role="status"
                aria-live="polite">
                <div class="top_notice_inner">
                    <span v-if="isLoading" class="top_notice_spinner" aria-hidden="true"></span>
                    <span v-else class="top_notice_dot" aria-hidden="true"></span>
                    <nav class="top_notice_crumbs" :aria-label="t('notice.aria')">
                        <template v-for="(crumb, index) in segments" :key="index">
                            <span v-if="index" class="top_notice_sep" aria-hidden="true">/</span>
                            <span :class="['top_notice_crumb', {
                                is_brand: index === 0,
                                is_last: index === segments.length - 1,
                            }]">{{ crumb }}</span>
                        </template>
                    </nav>
                </div>
                <span v-if="isLoading" class="top_notice_progress" aria-hidden="true"><i></i></span>
            </div>
        </Transition>
    </Teleport>
</template>

<style scoped>
.top_notice {
    position: fixed;
    top: 16px;
    left: 50%;
    z-index: 1200;
    width: fit-content;
    max-width: min(92vw, 600px);
    padding: 9px 14px;
    overflow: hidden;
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-color);
    background-color: var(--background-color-navbar);
    border-radius: var(--border-radius);
    box-shadow: rgba(0, 0, 0, 0.12) 0 2px 10px;
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
    transform: translateX(-50%);
    pointer-events: none;
}

.top_notice_inner {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

.top_notice_dot {
    flex-shrink: 0;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background-color: var(--theme-color);
}

.top_notice.is_error .top_notice_dot {
    background-color: #b0674b;
}

.top_notice_spinner {
    flex-shrink: 0;
    width: 12px;
    height: 12px;
    border: 2px solid var(--theme-color-3);
    border-top-color: var(--theme-color);
    border-radius: 50%;
    animation: topNoticeSpin 0.8s linear infinite;
}

.top_notice_crumbs {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
}

.top_notice_sep {
    flex-shrink: 0;
    color: #b8b3ac;
}

.top_notice_crumb {
    overflow: hidden;
    text-overflow: ellipsis;
    color: #9a9a9a;
}

.top_notice_crumb.is_brand {
    flex-shrink: 0;
    font-family: 'Poppins SemiBold', 'GenSenRounded-B';
    color: var(--text-color);
}

.top_notice_crumb.is_last {
    color: var(--text-color);
}

.top_notice.is_success .top_notice_crumb.is_last {
    color: var(--theme-color);
}

.top_notice.is_error .top_notice_crumb.is_last {
    color: #b0674b;
}

.top_notice_progress {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    overflow: hidden;
    background-color: var(--theme-color-3);
}

.top_notice_progress i {
    display: block;
    width: 40%;
    height: 100%;
    background-color: var(--theme-color);
    animation: topNoticeProgress 1.2s var(--ease-in-out) infinite;
}

.top_notice-enter-active,
.top_notice-leave-active {
    transition:
        opacity 0.28s var(--ease-out),
        filter 0.28s var(--ease-out),
        transform 0.28s var(--ease-out);
}

.top_notice-enter-from,
.top_notice-leave-to {
    opacity: 0;
    filter: blur(var(--motion-blur));
    transform: translate(-50%, -8px);
}

@keyframes topNoticeSpin {
    to {
        transform: rotate(360deg);
    }
}

@keyframes topNoticeProgress {
    0% {
        transform: translateX(-110%);
    }

    100% {
        transform: translateX(260%);
    }
}
</style>
