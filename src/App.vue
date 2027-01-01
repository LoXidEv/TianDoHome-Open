<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import Navbar from './components/UI/Navbar.vue';
import SiteBackground from './components/SiteBackground.vue';
import PageRunner from './components/PageRunner.vue';
import MoeCounter from './components/MoeCounter.vue';
import TopNotice from './components/TopNotice.vue';
import SiteFooter from './components/SiteFooter.vue';
import { configVersion } from '@/config'
import { loadPlaylist } from '@/composables/useMusicPlayer'
import { preloadSignatures } from '@/composables/useSignatures';

/* ===== 配置热更新 =====
 * configVersion 变化时（开发模式改配置 / 编辑器应用草稿），
 * 让页面组件重新执行 setup，读取最新配置；编辑器自身不重建，避免丢失编辑状态。
 */
const route = useRoute()
const viewKey = computed(() =>
  route.name === 'dashboard' ? route.path : `${route.path}-${configVersion.value}`
)
// 彩蛋只在首页出现，其它路由不挂载（同时卸载时自动退出游戏）
const isHomePage = computed(() => route.path === '/')
// 全屏页面（后台管理）：隐藏页脚与萌萌计数器，独占整个窗口（保留站点背景与导航栏）
const isFullscreen = computed(() => Boolean(route.meta.fullscreen))
// 全窗口展示的页面（音乐页、博客列表页）不显示全站页脚
const showFooter = computed(() => !route.meta.hideFooter && !isFullscreen.value)

/* ===== 图片点击预览 ===== */
const previewSrc = ref('')
const previewAlt = ref('')
let previousOverflow = ''

function onDocumentClick(event) {
  const target = event.target
  const image = target && target.closest ? target.closest('img[data-preview]') : null
  if (!image) return

  // 记录打开前的滚动状态，关闭时还原（兼容详情弹窗内再次预览）
  if (!previewSrc.value) previousOverflow = document.body.style.overflow
  previewSrc.value = image.currentSrc || image.src
  previewAlt.value = image.alt || ''
  document.body.style.overflow = 'hidden'
}

function closePreview() {
  previewSrc.value = ''
  document.body.style.overflow = previousOverflow
}

function onPreviewKeydown(event) {
  if (event.key === 'Escape') closePreview()
}

/* ===== 全局鼠标视差 ===== */
// 在根元素写入 --pointer-x / --pointer-y（范围 -1 ~ 1），
// 页面各处通过 CSS 变量按不同系数产生视差。
const reduceMotion =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const root = typeof document !== 'undefined' ? document.documentElement : null
let targetX = 0
let targetY = 0
let currentX = 0
let currentY = 0
let rafId = null

function renderPointer() {
  rafId = null
  if (!root) return

  // 缓动跟随，避免鼠标移动时生硬
  currentX += (targetX - currentX) * 0.1
  currentY += (targetY - currentY) * 0.1

  const settled = Math.abs(targetX - currentX) < 0.001 && Math.abs(targetY - currentY) < 0.001
  if (settled) {
    currentX = targetX
    currentY = targetY
  }

  root.style.setProperty('--pointer-x', currentX.toFixed(4))
  root.style.setProperty('--pointer-y', currentY.toFixed(4))

  if (!settled) rafId = requestAnimationFrame(renderPointer)
}

function schedulePointer() {
  if (rafId === null) rafId = requestAnimationFrame(renderPointer)
}

function onPointerMove(event) {
  if (reduceMotion) return
  if (event.pointerType && event.pointerType !== 'mouse') return

  targetX = Math.max(-1, Math.min(1, (event.clientX / window.innerWidth - 0.5) * 2))
  targetY = Math.max(-1, Math.min(1, (event.clientY / window.innerHeight - 0.5) * 2))
  schedulePointer()
}

function resetPointer() {
  targetX = 0
  targetY = 0
  schedulePointer()
}

onMounted(() => {
  // 进入网站即主动预热音乐列表与签名墙内容，避免首次打开时等待
  loadPlaylist()
  preloadSignatures()
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onPreviewKeydown)

  if (reduceMotion) return
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  document.addEventListener('mouseleave', resetPointer)
  window.addEventListener('blur', resetPointer)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onPreviewKeydown)
  window.removeEventListener('pointermove', onPointerMove)
  document.removeEventListener('mouseleave', resetPointer)
  window.removeEventListener('blur', resetPointer)
  if (rafId !== null) cancelAnimationFrame(rafId)
  if (previewSrc.value) document.body.style.overflow = ''
})
</script>

<template>
  <!-- 全站视差背景：固定铺满窗口，位于所有内容之后（全屏页面同样保留站点背景） -->
  <SiteBackground :key="'bg-' + configVersion" />
  <!-- 统一路由出口：普通页面套站内宽度，全屏页面（后台管理）独占整个窗口，
       两者放在同一个 Transition 里，跨布局切换时也能正常播放折叠页面动效 -->
  <RouterView v-slot="{ Component }">
    <Transition name="page" mode="out-in">
      <div v-if="isFullscreen" :key="viewKey" class="loxi_fullscreen">
        <component :is="Component" />
      </div>
      <div v-else :key="viewKey" class="loxi_page">
        <div class="loxi_width">
          <component :is="Component" />
        </div>
      </div>
    </Transition>
  </RouterView>
  <!-- 页脚：位于页面正常文档流末尾，滚动到底部自然出现，人物形象飘落 -->
  <SiteFooter v-if="showFooter" :key="'footer-' + configVersion" />
  <!-- 导航栏：全屏后台同样保留，后台内容区已预留底部空间避免被遮挡 -->
  <Navbar :key="'nav-' + configVersion" />
  <!-- 萌萌计数器：固定在网站顶部居中展示 -->
  <MoeCounter v-if="!isFullscreen" :key="'counter-' + configVersion" />
  <!-- 统一顶部面包屑提示：加载 / 保存 / 错误等全站复用 -->
  <TopNotice />
  <!-- 彩蛋小游戏：仅在首页通过键盘输入 Konami 指令触发 -->
  <PageRunner v-if="isHomePage" :key="'runner-' + configVersion" />

  <Teleport to="body">
    <Transition name="image_preview">
      <div v-if="previewSrc" class="image_preview" role="dialog" aria-modal="true" @click="closePreview">
        <img :src="previewSrc" :alt="previewAlt" class="image_preview_img">
      </div>
    </Transition>
  </Teleport>
</template>

<style>
/* 页面层背景透明，让固定视差背景透过留白区域显示 */
.loxi_page {
  display: flex;
  justify-content: center;
  align-items: flex-start;
  min-height: 100vh;
  width: 100%;
  transition: opacity var(--duration-base) var(--ease-out);
}

/* 欣赏视差模式：隐藏全部内容，只保留背景与导航栏（导航栏用于退出） */
.parallax-view .loxi_page {
  opacity: 0;
  pointer-events: none;
}

.loxi_width {
  width: 100%;
  max-width: 1040px;
  padding: 36px 24px 140px;
}

/* 全屏页面（后台管理）容器：占满窗口，内部自行滚动 */
.loxi_fullscreen {
  position: relative;
  z-index: 1;
  width: 100%;
  min-height: 100vh;
}

@media screen and (max-width: 640px) {
  .loxi_width {
    padding: 24px 18px 120px;
  }
}

/* ===== 图片预览弹窗 ===== */
.image_preview {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 5vh 5vw;
  background-color: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  cursor: zoom-out;
}

.image_preview_img {
  max-width: 100%;
  max-height: 50%;
  object-fit: contain;
  border-radius: var(--border-radius);
  user-select: none;
}

.image_preview-enter-active,
.image_preview-leave-active {
  transition:
    opacity var(--duration-base) var(--ease-out),
    filter var(--duration-base) var(--ease-out);
}

.image_preview-enter-active .image_preview_img,
.image_preview-leave-active .image_preview_img {
  transition:
    opacity var(--duration-base) var(--ease-out),
    transform var(--duration-base) var(--ease-out);
}

.image_preview-enter-from,
.image_preview-leave-to {
  opacity: 0;
  filter: blur(var(--motion-blur));
}

.image_preview-enter-from .image_preview_img {
  opacity: 0;
  transform: scale(0.94);
}

.image_preview-leave-to .image_preview_img {
  opacity: 0;
  transform: scale(0.98);
}

/* 可预览图片统一使用放大指针 */
img[data-preview] {
  cursor: zoom-in;
}
</style>
