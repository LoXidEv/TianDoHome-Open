<script setup>
import { computed, ref } from 'vue'

/**
 * 画廊：作品以「扑克牌摊开」的方式层叠展示。
 * - 卡片仅展示图片，不显示文字；
 * - 行数由静态排布预先决定（同一行卡片 offsetTop 相同）；
 * - 悬停时同一行的后续卡片整体右移一个层叠量，只把悬停卡片完全露出来，
 *   其余卡片之间的层叠关系保持不变（不会被逐张拆开）；不会跨行、不换行；
 * - 顶部展示艺术家头像 / 名称 / 介绍，底部为版权说明。
 */
const props = defineProps({
    images: { type: Array, default: () => [] },
    artist: { type: Object, default: () => ({}) },
    notice: { type: String, default: '' },
})

const cards = computed(() =>
    props.images
        .map((item) => (typeof item === 'string' ? { src: item, alt: '' } : item))
        .filter((item) => item && item.src)
)

const fanEl = ref(null)
// 每张卡片的横向位移（px），只在悬停卡片所在行内生效
const pushes = ref([])

function measurePushes(index) {
    const fan = fanEl.value
    if (!fan) return
    const cardEls = Array.from(fan.querySelectorAll('.gallery_card'))
    if (!cardEls.length) return

    const hovered = cardEls[index]
    // 同一行的卡片 offsetTop 相同：据此找出本行最后一张，位移不会跨行
    const rowTop = hovered.offsetTop
    let rowEnd = index
    while (rowEnd + 1 < cardEls.length && cardEls[rowEnd + 1].offsetTop === rowTop) rowEnd += 1

    let push = 0
    if (rowEnd > index) {
        // 与右侧相邻卡片的层叠量：整体右移这段距离即可让悬停卡片完全露出
        const next = cardEls[index + 1]
        const overlap = hovered.offsetLeft + hovered.offsetWidth - next.offsetLeft
        // 行尾卡片最多移动到容器右缘，空间不足时只推可用距离
        const last = cardEls[rowEnd]
        const freeSpace = Math.max(0, fan.clientWidth - (last.offsetLeft + last.offsetWidth))
        push = Math.max(0, Math.min(overlap, freeSpace))
    }

    pushes.value = cardEls.map((_, i) => (i > index && i <= rowEnd ? push : 0))
}
</script>

<template>
    <div class="gallery">
        <!-- 画廊头部的艺术家信息仅作展示，不提供展开介绍 -->
        <div v-if="artist.avatar || artist.name || artist.intro" class="gallery_artist">
            <img v-if="artist.avatar" :src="artist.avatar" :alt="artist.name || ''" class="gallery_avatar"
                loading="lazy" decoding="async">
            <span class="gallery_meta">
                <span v-if="artist.name" class="gallery_name">{{ artist.name }}</span>
                <span v-if="artist.intro" class="gallery_intro">{{ artist.intro }}</span>
            </span>
        </div>

        <div ref="fanEl" class="gallery_fan" @mouseleave="pushes = []">
            <figure v-for="(card, index) in cards" :key="card.src" class="gallery_card"
                :style="{ '--card-z': index, '--card-push': `${pushes[index] || 0}px` }"
                @mouseenter="measurePushes(index)">
                <img :src="card.src" :alt="card.alt || ''"
                    class="gallery_image" loading="lazy" decoding="async" data-preview draggable="false">
            </figure>
        </div>

        <p v-if="notice" class="gallery_notice">{{ notice }}</p>
    </div>
</template>

<style scoped>
.gallery {
    width: 100%;
}

/* ===== 艺术家信息（仅展示，不提供展开介绍） ===== */
.gallery_artist {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 2px 2px 0;
}

.gallery_avatar {
    width: 50px;
    height: 50px;
    flex-shrink: 0;
    border-radius: var(--border-radius);
    object-fit: cover;
    background-color: var(--theme-color-2);
    user-select: none;
}

.gallery_meta {
    display: block;
    min-width: 0;
}

.gallery_name {
    display: block;
    font-family: 'Poppins SemiBold', 'GenSenRounded-B';
    font-size: 14px;
    line-height: 1.4;
    color: var(--text-color);
}

.gallery_intro {
    display: block;
    margin-top: 2px;
    max-width: 640px;
    font-size: 13px;
    line-height: 1.7;
    color: #7a7a7a;
}

/* ===== 层叠卡片 ===== */
.gallery_fan {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: flex-start;
    row-gap: 10px;
    /* 右侧留出与层叠量等宽的内边距，换行时最后一张不会溢出容器 */
    padding: 24px clamp(28px, 4vw, 64px) 18px 10px;
}

.gallery_card {
    position: relative;
    z-index: var(--card-z, 0);
    flex: 0 0 auto;
    width: clamp(112px, 14vw, 180px);
    aspect-ratio: 3 / 4;
    /* 负外边距让同排卡片层叠；换行时新行从容器左缘开始，不会外溢 */
    margin-right: clamp(-64px, -4vw, -28px);
    overflow: hidden;
    border: 3px solid var(--theme-color-2);
    border-radius: var(--border-radius);
    background-color: var(--theme-color-2);
    /* 用位移展开，不改变布局，因此行数始终固定 */
    transform: translateX(var(--card-push, 0px));
    transition: transform 0.4s var(--ease-out);
}

.gallery_card:last-child {
    margin-right: 0;
}

.gallery_card:hover {
    z-index: 50;
}

.gallery_image {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    user-select: none;
}

/* ===== 版权说明 ===== */
.gallery_notice {
    margin-top: 14px;
    padding-left: 2px;
    font-size: 12px;
    line-height: 1.7;
    color: #9a9a9a;
}

@media screen and (max-width: 700px) {
    .gallery_fan {
        justify-content: flex-start;
        padding: 20px clamp(26px, 12vw, 56px) 14px 6px;
    }

    .gallery_card {
        width: clamp(108px, 30vw, 150px);
        margin-right: clamp(-56px, -12vw, -26px);
    }

    .gallery_intro {
        font-size: 12px;
    }
}
</style>
