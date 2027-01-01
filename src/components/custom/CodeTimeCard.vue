<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { fetchJson } from '@/utils/api'

/**
 * CodeTime 编程时长卡片：
 * 数据由站内 /api/codetime 服务端代理 codetime.dev 获取（带缓存），
 * 界面沿用站点浅色卡片风格，只展示累计编程时长。
 */
const props = defineProps({
    title: { type: String, default: '' },
    titleKey: { type: String, default: 'codetime.title' },
    subtitle: { type: String, default: '' },
    subtitleKey: { type: String, default: 'codetime.subtitle' },
    link: { type: String, default: 'https://codetime.dev' },
})

const { t } = useI18n()

const minutes = ref(null)
const status = ref('loading') // loading | done | error

const titleText = computed(() => props.title || t(props.titleKey))
const subtitleText = computed(() => props.subtitle || t(props.subtitleKey))
const hours = computed(() => (minutes.value === null ? 0 : Math.floor(minutes.value / 60)))
const restMinutes = computed(() => (minutes.value === null ? 0 : minutes.value % 60))

onMounted(async () => {
    try {
        const data = await fetchJson('/api/codetime', { auth: false })
        const value = Number(data && data.minutes)
        if (!Number.isFinite(value) || value < 0) throw new Error('invalid')
        minutes.value = value
        status.value = 'done'
    } catch {
        status.value = 'error'
    }
})
</script>

<template>
    <div class="codetime_card">
        <div class="codetime_main">
            <div class="codetime_header">
                <span class="codetime_title">{{ titleText }}</span>
                <span v-if="subtitleText" class="codetime_subtitle">{{ subtitleText }}</span>
            </div>

            <div v-if="status === 'done'" class="codetime_value">
                <span class="codetime_figure">
                    <span class="codetime_number">{{ hours }}</span>
                    <span class="codetime_unit">{{ t('codetime.hours') }}</span>
                </span>
                <span class="codetime_figure">
                    <span class="codetime_number">{{ restMinutes }}</span>
                    <span class="codetime_unit">{{ t('codetime.minutes') }}</span>
                </span>
            </div>
            <p v-else class="codetime_placeholder">
                {{ status === 'loading' ? t('codetime.loading') : t('codetime.failed') }}
            </p>

            <p class="codetime_note">{{ t('codetime.note') }}</p>
        </div>

        <a v-if="link" :href="link" target="_blank" rel="noopener noreferrer" class="codetime_link">
            codetime.dev ↗
        </a>
    </div>
</template>

<style scoped>
/* 浅色卡片：与关于我资料卡同一底色与圆角 */
.codetime_card {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding: 16px;
    border-radius: var(--border-radius);
    background-color: var(--theme-color-2);
    color: var(--text-color);
}

.codetime_main {
    min-width: 0;
}

.codetime_header {
    display: flex;
    align-items: baseline;
    gap: 10px;
    margin-bottom: 8px;
}

.codetime_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 14px;
    color: var(--text-color);
}

.codetime_subtitle {
    font-family: 'Poppins Regular';
    font-size: 11px;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: #9a9a9a;
}

.codetime_value {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 14px;
}

.codetime_figure {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
}

.codetime_number {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 30px;
    line-height: 1.2;
    color: var(--theme-color);
}

.codetime_unit {
    font-family: 'GenSenRounded-R';
    font-size: 13px;
    color: #7a7a7a;
}

.codetime_placeholder {
    margin: 0;
    font-size: 14px;
    line-height: 1.6;
    color: #9a9a9a;
}

.codetime_note {
    margin: 8px 0 0;
    font-size: 12px;
    line-height: 1.6;
    color: #9a9a9a;
}

.codetime_link {
    flex-shrink: 0;
    font-size: 12px;
    color: var(--theme-color);
    text-decoration: none;
    transition: var(--transition-base);
}

.codetime_link:hover {
    opacity: 0.75;
}

@media screen and (max-width: 640px) {
    .codetime_card {
        padding: 14px;
    }

    .codetime_number {
        font-size: 24px;
    }
}
</style>
