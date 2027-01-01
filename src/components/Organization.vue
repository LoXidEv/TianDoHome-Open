<script setup>
import config from '@/config'

defineProps({
    obj: {
        type: Object,
        default: () => ({
            title: '',
            content: '',
            items: [],
        }),
    },
})

// 复制后打乱一次，避免直接修改配置数组
const avatarList = [...config.organization.avatars].sort(() => 0.5 - Math.random())
</script>

<template>
    <div class="org_card">
        <img v-if="obj.logo" :src="obj.logo" class="card_logo" alt="">
        <img v-for="(value, index) in avatarList" :key="value" :src="value"
            :class="`card_logo_avatar_${index + 1}`" alt="" loading="lazy">

        <div class="org_content_container">
            <div class="org_title">{{ obj.title }}</div>
            <div v-if="obj.content" class="org_content">{{ obj.content }}</div>
            <a v-if="obj.link" :href="obj.link" target="_blank" rel="noopener noreferrer" class="org_link">
                {{ $t('organization.officialWebsite') }} ↗
            </a>
        </div>
    </div>
</template>

<style scoped>
/* 组织卡片：浅色底 + 圆角，无边框、无阴影 */
.org_card {
    position: relative;
    max-width: 100%;
    height: 240px;
    padding: 12px;
    border-radius: var(--border-radius);
    background-color: var(--theme-color-2);
    overflow: hidden;
}

.org_content_container {
    position: absolute;
    z-index: 10;
    bottom: 12px;
    left: 12px;
    width: calc(100% - 24px);
}

.org_title {
    font-family: 'Poppins Bold', 'GenSenRounded-B';
    font-size: 30px;
    font-weight: bold;
    line-height: 1.2;
}

.org_content {
    margin: 6px 0 10px;
    font-size: 14px;
    line-height: 1.6;
    color: #6f6f6f;
    max-width: 60%;
}

.org_link {
    display: inline-block;
    font-size: 14px;
    color: var(--theme-color);
    text-decoration: none;
    padding: 2px 0;
    border-radius: var(--border-radius);
    transition: var(--transition-base);
}

.org_link:hover {
    padding: 2px 8px;
    background-color: var(--navbar-hover);
}

.card_logo {
    z-index: 1;
    position: absolute;
    bottom: 70px;
    right: 80px;
    width: 100px;
    transition: var(--transition-base);
    user-select: none;
}

.card_logo_avatar_1,
.card_logo_avatar_2,
.card_logo_avatar_3 {
    position: absolute;
    width: 50px;
    border-radius: var(--border-radius);
    transition: var(--transition-base);
    user-select: none;
}

.card_logo_avatar_1 {
    z-index: 5;
    bottom: 80px;
    transform: rotate(-20deg);
    right: 170px;
}

.card_logo_avatar_2 {
    z-index: 4;
    bottom: 50px;
    transform: rotate(20deg);
    right: 50px;
}

.card_logo_avatar_3 {
    z-index: 3;
    bottom: 140px;
    transform: rotate(6deg);
    right: 50px;
}

.org_card:hover .card_logo,
.org_card:hover .card_logo_avatar_1,
.org_card:hover .card_logo_avatar_2,
.org_card:hover .card_logo_avatar_3 {
    transform: translateY(-4px);
}

.org_card:hover .card_logo_avatar_1 {
    transform: rotate(-20deg) translateY(-4px);
}

.org_card:hover .card_logo_avatar_2 {
    transform: rotate(20deg) translateY(-4px);
}

.org_card:hover .card_logo_avatar_3 {
    transform: rotate(6deg) translateY(-4px);
}

@media screen and (max-width: 540px) {
    .org_card {
        height: 210px;
    }

    .card_logo,
    .card_logo_avatar_1,
    .card_logo_avatar_2,
    .card_logo_avatar_3 {
        opacity: 0.5;
        filter: blur(2px);
    }

    .org_content {
        max-width: 100%;
    }
}
</style>
