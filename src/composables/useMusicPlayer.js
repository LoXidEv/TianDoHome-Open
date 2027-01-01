// 全站唯一的音乐播放状态：导航栏播放器与 /music 音乐页共用同一个 <audio> 元素，
// 曲目、进度、播放 / 暂停状态与歌词完全联动，避免两个播放器同时发声。
import { computed, reactive } from 'vue'
import config from '@/config'
import { i18n } from '@/i18n/i18n'
import { getLyric, getPlaylistDetail, getPlaylistTracks, getSongUrl } from '@/api/music'

const music = config.music
const t = (key, params) => i18n.global.t(key, params)

// 失败重试策略：同一首歌最多尝试 maxAttempts 次，每次间隔 retryDelay 毫秒
const maxAttempts = Math.max(1, Number(music.maxAttempts) || 3)
const retryDelay = Math.max(0, Number(music.retryDelay) || 1200)
// 单次加载超时：超时按失败处理，避免长时间卡在 loading 状态
const LOAD_TIMEOUT = 15000

export const musicState = reactive({
  playlist: null,
  tracks: [],
  currentIndex: -1,
  playlistLoading: false,
  playlistError: false,
  trackStatus: 'idle', // idle | loading | ready | error
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  notice: '',
  lyricLoading: false,
  lyricLines: [], // [{ time, text }]
})

export const currentTrack = computed(
  () => musicState.tracks[musicState.currentIndex] || null
)

// 当前歌词行：按播放时间二分查找，长歌词也不会逐行遍历
export const activeLyricIndex = computed(() => {
  const lines = musicState.lyricLines
  if (!lines.length) return -1
  const time = musicState.currentTime + 0.2
  let low = 0
  let high = lines.length - 1
  let found = -1
  while (low <= high) {
    const mid = (low + high) >> 1
    if (lines[mid].time <= time) {
      found = mid
      low = mid + 1
    } else {
      high = mid - 1
    }
  }
  return found
})

let audio = null
let playlistToken = 0
let trackToken = 0
let lyricToken = 0
let loadTimer = null
let retryTimer = null
let failedToken = -1
let attempts = 0
let pendingAutoplay = false
// Web Audio：把同一个音频元素接入分析器，供音乐页绘制真实频谱
let audioContext = null
let analyser = null
let spectrumData = null
let mediaSource = null

function clearLoadTimer() {
  if (loadTimer) {
    clearTimeout(loadTimer)
    loadTimer = null
  }
}

function clearRetryTimer() {
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
}

function getAudio() {
  if (audio) return audio
  const el = new Audio()
  el.preload = 'auto'
  el.addEventListener('timeupdate', () => {
    musicState.currentTime = el.currentTime
  })
  el.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(el.duration) && el.duration > 0) musicState.duration = el.duration
  })
  el.addEventListener('canplay', onCanPlay)
  el.addEventListener('play', () => {
    musicState.isPlaying = true
  })
  el.addEventListener('pause', () => {
    musicState.isPlaying = false
  })
  el.addEventListener('ended', playNext)
  el.addEventListener('error', onAudioError)
  audio = el
  return el
}

/** 判断音频地址是否来自支持 CORS 的网易 CDN（只有这类音源能接入分析器） */
function isCorsAudio(url) {
  try {
    const host = new URL(url, window.location.href).hostname
    return /(^|\.)music\.126\.net$/i.test(host) || /(^|\.)music\.127\.net$/i.test(host)
  } catch {
    return false
  }
}

/** 在用户手势内准备音频上下文；失败时保持原生音频输出，不影响播放 */
function prepareAudioContext() {
  if (typeof window === 'undefined' || !audio) return
  if (!audioContext) {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    try {
      audioContext = new Ctx()
    } catch {
      audioContext = null
      return
    }
  }
  if (audioContext.state === 'running') {
    connectAnalyser()
  } else {
    audioContext.resume().then(connectAnalyser).catch(() => {})
  }
}

/** 把音频元素接入分析器；只在 CORS 音源且上下文已运行时执行，避免静音 */
function connectAnalyser() {
  if (analyser || !audioContext || !audio) return
  if (audio.crossOrigin !== 'anonymous') return
  if (audioContext.state !== 'running') {
    audioContext.resume().then(() => {
      if (audioContext && audioContext.state === 'running') connectAnalyser()
    }).catch(() => {})
    return
  }
  try {
    mediaSource = audioContext.createMediaElementSource(audio)
    const node = audioContext.createAnalyser()
    node.fftSize = 128
    node.smoothingTimeConstant = 0.75
    mediaSource.connect(node)
    node.connect(audioContext.destination)
    analyser = node
    spectrumData = new Uint8Array(node.frequencyBinCount)
  } catch {
    mediaSource = null
    analyser = null
    spectrumData = null
  }
}

/**
 * 读取当前音频频谱，填充 target（0~1）。
 * 返回 false 表示分析器尚未就绪，调用方应保持静态基线而不是随机动画。
 */
export function readSpectrum(target) {
  if (!analyser || !spectrumData || !target || !target.length) return false
  analyser.getByteFrequencyData(spectrumData)
  const count = target.length
  const usable = Math.max(1, Math.floor(spectrumData.length * 0.75))
  for (let i = 0; i < count; i += 1) {
    const start = Math.floor((i / count) ** 1.6 * usable)
    const end = Math.max(start + 1, Math.floor(((i + 1) / count) ** 1.6 * usable))
    let sum = 0
    for (let j = start; j < end; j += 1) sum += spectrumData[j]
    const average = sum / (end - start) / 255
    target[i] = Math.min(1, average ** 1.35 * 1.25)
  }
  return true
}

/** 解析 LRC 文本：[mm:ss.xx]歌词，支持一行多个时间戳 */
function parseLyric(text) {
  const lines = []
  const stamp = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g
  String(text || '')
    .split('\n')
    .forEach((raw) => {
      const stamps = [...raw.matchAll(stamp)]
      if (!stamps.length) return
      const content = raw.replace(stamp, '').trim()
      if (!content) return
      stamps.forEach((match) => {
        const minutes = Number(match[1]) || 0
        const seconds = Number(match[2]) || 0
        const fraction = match[3] ? Number(`0.${match[3]}`) : 0
        lines.push({ time: minutes * 60 + seconds + fraction, text: content })
      })
    })
  return lines.sort((a, b) => a.time - b.time)
}

async function loadLyric(songId) {
  const token = ++lyricToken
  musicState.lyricLoading = true
  musicState.lyricLines = []
  try {
    const lrc = await getLyric(music.apiBase, songId)
    if (token !== lyricToken) return
    musicState.lyricLines = parseLyric(lrc)
  } catch {
    if (token !== lyricToken) return
    musicState.lyricLines = []
  } finally {
    if (token === lyricToken) musicState.lyricLoading = false
  }
}

/** 加载歌单（详情 + 曲目），两个播放入口共享；已加载时直接复用 */
export async function loadPlaylist(force = false) {
  if (musicState.playlistLoading) return
  if (!force && musicState.playlist) return

  musicState.playlistLoading = true
  musicState.playlistError = false
  musicState.notice = ''
  clearLoadTimer()
  clearRetryTimer()
  attempts = 0
  failedToken = -1
  const token = ++playlistToken

  try {
    const [detail, list] = await Promise.all([
      getPlaylistDetail(music.apiBase, music.playlistId),
      getPlaylistTracks(music.apiBase, music.playlistId, music.limit),
    ])
    if (token !== playlistToken) return

    musicState.playlist = detail
    musicState.tracks = list
    musicState.currentIndex = list.length ? 0 : -1
    musicState.trackStatus = 'idle'
    musicState.currentTime = 0
    musicState.duration = list.length ? list[0].duration : 0
    if (!list.length) musicState.notice = t('music.empty')
  } catch {
    if (token !== playlistToken) return
    musicState.playlistError = true
    musicState.notice = t('music.playlistError')
  } finally {
    if (token === playlistToken) musicState.playlistLoading = false
  }
}

function handleFailure(index, token) {
  if (token !== trackToken) return
  if (index !== musicState.currentIndex) return
  // 同一次尝试可能同时触发 timeout / error 等回调，这里去重
  if (failedToken === token) return
  failedToken = token

  clearLoadTimer()
  musicState.isPlaying = false
  pendingAutoplay = false
  musicState.trackStatus = 'error'

  // 断网时不再空转重试
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    musicState.notice = t('music.offline')
    return
  }

  // 未达到上限时自动重试当前歌曲，不切换到下一首
  if (attempts < maxAttempts) {
    musicState.notice = t('music.retrying', { current: attempts, total: maxAttempts })
    retryTimer = setTimeout(() => {
      if (index === musicState.currentIndex && musicState.trackStatus === 'error') {
        selectTrack(index, true, true)
      }
    }, retryDelay)
    return
  }

  // 达到上限后停止尝试，交给用户决定重试或换歌
  musicState.notice = t('music.playFailed')
}

/** 切换曲目；autoplay 为 true 时在 canplay 后自动播放 */
export async function selectTrack(index, autoplay = true, isRetry = false) {
  if (index < 0 || index >= musicState.tracks.length) return
  if (musicState.trackStatus === 'loading' && index === musicState.currentIndex) return

  // 用户主动切歌时重置次数；自动重试则沿用当前尝试次数
  if (!isRetry) {
    attempts = 0
    clearRetryTimer()
  }

  const token = ++trackToken
  const el = getAudio()
  // 点击切歌属于用户手势：此时创建 / 恢复音频上下文，后续才能读取频谱
  prepareAudioContext()

  clearLoadTimer()
  pendingAutoplay = autoplay
  attempts += 1
  musicState.trackStatus = 'loading'
  musicState.isPlaying = false
  musicState.currentTime = 0
  musicState.currentIndex = index
  musicState.duration = musicState.tracks[index].duration || 0
  musicState.notice = ''

  el.pause()
  el.removeAttribute('src')
  el.load()

  // 加载超时兜底，防止一直停留在 loading 状态
  loadTimer = setTimeout(() => {
    if (token === trackToken && musicState.trackStatus === 'loading') {
      handleFailure(index, token)
    }
  }, LOAD_TIMEOUT)

  // 歌词与播放地址并行获取，互不阻塞
  loadLyric(musicState.tracks[index].id)

  try {
    const url = await getSongUrl(music.apiBase, musicState.tracks[index].id, music.level)
    if (token !== trackToken) return
    if (!url) {
      handleFailure(index, token)
      return
    }
    // 网易 CDN 返回 ACAO *，允许接入 Web Audio 做真实频谱；
    // 其它来源不设置 crossOrigin，避免因缺少 CORS 头导致音频静音
    el.crossOrigin = isCorsAudio(url) ? 'anonymous' : null
    el.src = url
    el.load()
    connectAnalyser()
  } catch {
    if (token !== trackToken) return
    handleFailure(index, token)
  }
}

export function doPlay() {
  if (musicState.trackStatus !== 'ready') return
  const el = getAudio()
  prepareAudioContext()
  connectAnalyser()
  const result = el.play()
  if (result && typeof result.catch === 'function') {
    result.catch(() => {
      musicState.isPlaying = false
      musicState.notice = t('music.playBlocked')
    })
  }
}

export function togglePlay() {
  if (musicState.currentIndex < 0) return
  if (musicState.trackStatus !== 'ready') {
    selectTrack(musicState.currentIndex, true)
    return
  }
  if (getAudio().paused) doPlay()
  else getAudio().pause()
}

export function playNext() {
  const total = musicState.tracks.length
  if (!total) return
  selectTrack((musicState.currentIndex + 1) % total, true)
}

export function playPrev() {
  const total = musicState.tracks.length
  if (!total) return
  selectTrack((musicState.currentIndex - 1 + total) % total, true)
}

/** 跳转到指定播放时间（秒） */
export function seek(time) {
  if (musicState.trackStatus !== 'ready') return
  const el = getAudio()
  const target = Math.max(0, Math.min(time, musicState.duration || time))
  el.currentTime = target
  musicState.currentTime = target
}

/* ===== 音频事件 ===== */
function onCanPlay() {
  clearLoadTimer()
  clearRetryTimer()
  // 播放成功后重置重试计数，避免后续偶发错误被误判为连续失败
  attempts = 0
  failedToken = -1
  if (musicState.trackStatus === 'loading' || musicState.trackStatus === 'idle') {
    musicState.trackStatus = 'ready'
  }
  if (pendingAutoplay) {
    pendingAutoplay = false
    doPlay()
  }
}

function onAudioError() {
  // 切歌时清空 src 也会触发 error，此时不应计入当前歌曲的失败次数
  if (!audio || !audio.src) return
  if (musicState.trackStatus === 'loading' || musicState.trackStatus === 'ready') {
    handleFailure(musicState.currentIndex, trackToken)
  }
}

// 开发模式热更新时停掉旧音频，避免同时存在多个播放器
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    if (audio) {
      audio.pause()
      audio = null
    }
    if (audioContext) {
      audioContext.close().catch(() => {})
      audioContext = null
      analyser = null
      spectrumData = null
      mediaSource = null
    }
  })
}
