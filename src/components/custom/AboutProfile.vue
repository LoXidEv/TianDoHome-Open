<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { artistParagraphs } from '@/utils/artist'

const props = defineProps({
    desktopImage: { type: String, default: '' },
    mobileImage: { type: String, default: '' },
    ocArtist: { type: [String, Object], default: '' },
    ocArtistAvatar: { type: String, default: '' },
    ocArtistDetail: { type: [String, Array, Object], default: () => [] },
    skillsImage: { type: String, default: '' },
    heading: { type: [String, Object], default: '' },
    roles: { type: [String, Object], default: '' },
    intro: { type: [Array, Object], default: () => [] },
    ocTitle: { type: [String, Object], default: '' },
    ocSubtitle: { type: [String, Object], default: '' },
    placeholder: { type: [String, Object], default: '' },
    ocFields: { type: Array, default: () => [] },
})

const { locale, fallbackLocale } = useI18n()

/** 支持直接写字符串，或写 { zh, tc, en } 形式的多语言对象 */
function localized(value) {
    if (value == null) return ''
    if (typeof value === 'string') return value
    if (Array.isArray(value)) return value
    if (typeof value === 'object') {
        const key = String(locale.value).split('-')[0]
        const fallback =
            typeof fallbackLocale.value === 'string' ? fallbackLocale.value : 'zh'
        return value[key] ?? value[fallback] ?? value.zh ?? Object.values(value)[0] ?? ''
    }
    return String(value)
}

const introItems = computed(() => {
    const value = localized(props.intro)
    return Array.isArray(value) ? value : []
})

const resolvedFields = computed(() =>
    props.ocFields.map((field) => ({
        ...field,
        label: localized(field.label),
        value: localized(field.value),
    }))
)

// 点击画师署名卡片后，在该卡片上方像折叠框一样展开详细介绍
const artistOpen = ref(false)
const ocArtistParagraphs = computed(() => artistParagraphs(localized(props.ocArtistDetail)))
</script>

<template>
    <div class="profile_card">
        <div class="profile_intro">
            <div class="profile_media">
                <picture>
                    <source v-if="mobileImage" media="(max-width: 640px)" :srcset="mobileImage">
                    <img :src="desktopImage || mobileImage" :alt="localized(heading) || 'Cover'" class="profile_oc" data-preview>
                </picture>
                <div v-if="localized(ocArtist)" class="profile_oc_artist_box">
                    <div class="artist_fold profile_oc_artist_fold" :class="{ is_open: artistOpen }"
                        :aria-hidden="!artistOpen">
                        <div class="artist_fold_inner">
                            <div class="profile_oc_artist_detail">
                                <p v-for="(paragraph, index) in ocArtistParagraphs" :key="index">{{ paragraph }}</p>
                            </div>
                        </div>
                    </div>
                    <button type="button" class="profile_oc_artist" :aria-expanded="artistOpen"
                        @click="artistOpen = !artistOpen">
                        <img v-if="ocArtistAvatar" :src="ocArtistAvatar" :alt="localized(ocArtist)"
                            class="profile_oc_artist_avatar" loading="lazy" decoding="async">
                        <span>{{ localized(ocArtist) }}</span>
                    </button>
                </div>
            </div>

            <div class="profile_main">
                <h3 v-if="localized(heading)" class="profile_heading">{{ localized(heading) }}</h3>
                <p v-if="localized(roles)" class="profile_roles">{{ localized(roles) }}</p>

                <ul v-if="introItems.length" class="profile_list">
                    <li v-for="(item, index) in introItems" :key="index">{{ item }}</li>
                </ul>

                <img v-if="skillsImage" :src="skillsImage" alt="Skills" class="profile_skills" loading="lazy"
                    data-preview>

                <div v-if="resolvedFields.length" class="oc_section">
                    <div class="oc_header">
                        <span class="oc_title">{{ localized(ocTitle) }}</span>
                        <span class="oc_subtitle">{{ localized(ocSubtitle) }}</span>
                    </div>
                    <dl class="oc_grid">
                        <div v-for="(field, index) in resolvedFields" :key="field.label || index"
                            :class="['oc_item', { oc_item_wide: field.wide }]">
                            <dt class="oc_label">{{ field.label }}</dt>
                            <dd :class="['oc_value', { oc_value_empty: !field.value }]">
                                {{ field.value || localized(placeholder) }}
                            </dd>
                        </div>
                    </dl>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
/* 资料卡片：浅色底 + 圆角，无边框、无阴影 */
.profile_card {
    padding: 16px;
    border-radius: var(--border-radius);
    background-color: var(--theme-color-2);
    color: var(--text-color);
}

.profile_intro {
    display: flex;
    align-items: flex-start;
    gap: 20px;
}

.profile_media {
    position: relative;
    flex: 0 0 33%;
    border-radius: var(--border-radius);
}

.profile_media picture {
    display: block;
}

.profile_oc {
    display: block;
    width: 100%;
    object-fit: cover;
    border-radius: var(--border-radius);
}

/* 人物形象画师署名卡片（点击后在卡片上方像折叠框一样展开详细介绍） */
/* 介绍面板左对齐卡片左缘向右延伸，狭窄窗口下不会超出浏览器左侧 */
.profile_oc_artist_box {
    position: absolute;
    right: 8px;
    bottom: 8px;
    z-index: 3;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
}

.profile_oc_artist {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 3px 8px;
    font-family: 'GenSenRounded-R';
    font-size: 11px;
    line-height: 1.4;
    color: #5f5f5f;
    background-color: var(--background-color-navbar);
    border-radius: var(--border-radius);
    box-shadow: rgba(0, 0, 0, 0.12) 0 1px 4px;
    -webkit-backdrop-filter: blur(4px);
    backdrop-filter: blur(4px);
    border: none;
    cursor: pointer;
    user-select: none;
    transition: var(--transition-base);
}

.profile_oc_artist:focus-visible {
    outline: 2px solid var(--theme-color);
    outline-offset: 2px;
}

/* 仅桌面端（支持悬停）显示悬浮 hover 效果；移动端只有点击 */
@media (hover: hover) and (pointer: fine) {
    .profile_oc_artist:hover {
        box-shadow: rgba(0, 0, 0, 0.16) 0 4px 12px;
        transform: translateY(-2px);
    }
}

/* 折叠展开容器：详情在卡片上方展开，宽度按视口自适应 */
.profile_oc_artist_fold {
    width: min(260px, calc(100vw - 80px));
    max-width: 100%;
}

.artist_fold {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    transition:
        grid-template-rows 0.38s var(--ease-out),
        opacity 0.28s var(--ease-out);
}

.artist_fold.is_open {
    grid-template-rows: 1fr;
    opacity: 1;
}

.artist_fold_inner {
    overflow: hidden;
}

.profile_oc_artist_detail {
    max-height: 40vh;
    margin-bottom: 8px;
    padding: 10px 12px;
    overflow-y: auto;
    overflow-wrap: anywhere;
    font-size: 12px;
    line-height: 1.8;
    color: #5f5f5f;
    text-align: left;
    background-color: var(--background-color-navbar);
    border-radius: var(--border-radius);
    box-shadow: rgba(0, 0, 0, 0.12) 0 1px 6px;
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
}

.profile_oc_artist_detail p {
    margin: 0 0 8px;
}

.profile_oc_artist_detail p:last-child {
    margin-bottom: 0;
}

.profile_oc_artist_avatar {
    width: 22px;
    height: 22px;
    flex-shrink: 0;
    border-radius: var(--border-radius);
    object-fit: cover;
}

.profile_main {
    flex: 1;
    min-width: 0;
}

.profile_heading {
    margin: 0 0 6px;
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 20px;
    font-weight: 700;
    line-height: 1.3;
}

.profile_roles {
    margin: 0 0 10px;
    font-size: 13px;
    color: #9a9a9a;
}

.profile_list {
    margin: 0 0 12px;
    padding-left: 20px;
    font-size: 14px;
    line-height: 1.8;
    color: #5f5f5f;
}

.profile_list li {
    margin-bottom: 4px;
}

.profile_list a {
    color: var(--theme-color);
    text-decoration: none;
    transition: var(--transition-base);
}

.profile_list a:hover {
    text-decoration: underline;
}

.profile_skills {
    display: block;
    max-width: 100%;
    margin: 2px 0 0;
}

.oc_section {
    margin-top: 14px;
}

.oc_header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 8px;
}

.oc_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 14px;
    color: var(--text-color);
}

.oc_subtitle {
    font-family: 'Poppins Regular';
    font-size: 11px;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: #9a9a9a;
}

.oc_grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 8px 16px;
    margin: 0;
}

.oc_item {
    display: grid;
    grid-template-columns: 64px 1fr;
    gap: 8px;
    min-width: 0;
    font-size: 13px;
    line-height: 1.6;
}

.oc_item_wide {
    grid-column: 1 / -1;
}

.oc_label {
    color: #9a9a9a;
}

.oc_value {
    margin: 0;
    color: var(--text-color);
    word-break: break-word;
}

.oc_value_empty {
    color: #b0b0b0;
}

@media screen and (max-width: 640px) {
    .profile_intro {
        flex-direction: column;
    }

    .profile_media {
        width: 100%;
        flex: none;
    }

    /* 移动端封面不是同一画师，隐藏署名水印 */
    .profile_oc_artist_box {
        display: none;
    }

    .profile_oc {
        width: 100%;
        height: 200px;
        object-fit: cover;
        object-position: center;
    }

    .oc_grid {
        grid-template-columns: 1fr;
    }
}
</style>
