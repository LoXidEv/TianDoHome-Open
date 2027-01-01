import { ref } from 'vue'
import websiteRaw from './website.jsonc?raw'
import themeRaw from './theme.jsonc?raw'

/** 去掉 JSONC 中的行注释与块注释（字符串内的内容保持不变） */
function stripComments(source) {
  let output = ''
  let inString = false
  let escaped = false

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]
    const next = source[i + 1]

    if (inString) {
      output += char
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }

    if (char === '"') {
      inString = true
      output += char
      continue
    }

    if (char === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i += 1
      output += '\n'
      continue
    }

    if (char === '/' && next === '*') {
      i += 2
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1
      i += 1
      output += ' '
      continue
    }

    output += char
  }

  return output
}

/** 去掉对象/数组末尾多余的逗号（字符串内的逗号保持不变） */
function stripTrailingCommas(source) {
  let output = ''
  let inString = false
  let escaped = false

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]

    if (inString) {
      output += char
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }

    if (char === '"') {
      inString = true
      output += char
      continue
    }

    if (char === ',') {
      let lookahead = i + 1
      while (lookahead < source.length && /\s/.test(source[lookahead])) lookahead += 1
      if (source[lookahead] === '}' || source[lookahead] === ']') continue
    }

    output += char
  }

  return output
}

/** 解析 JSONC 内容为对象 */
function parseJsonc(source) {
  return JSON.parse(stripTrailingCommas(stripComments(source)))
}

/** 深合并：数组整体替换，对象递归合并，保证未覆盖的字段沿用默认值 */
export function deepMerge(base, override) {
  if (override === undefined || override === null) return base
  if (Array.isArray(override)) return override
  if (typeof override !== 'object') return override
  if (typeof base !== 'object' || base === null || Array.isArray(base)) return override

  const merged = { ...base }
  for (const [key, value] of Object.entries(override)) {
    merged[key] = key in base ? deepMerge(base[key], value) : value
  }
  return merged
}

let websiteBase = parseJsonc(websiteRaw)
let themeBase = parseJsonc(themeRaw)

const website = deepMerge(websiteBase, null)
const theme = deepMerge(themeBase, null)

/**
 * 全站唯一配置源：
 * - 直接来自仓库内的静态配置文件 src/config/website.jsonc 与 theme.jsonc；
 * 组件统一通过 `import config from '@/config'` 读取。
 */
export const config = { ...website, theme }

/** 配置版本号：开发模式更新配置后 +1，用来强制页面按新配置重建 */
export const configVersion = ref(0)

/** 用新配置就地覆盖旧对象，保持组件里已导入的引用不变 */
function assignInPlace(target, source) {
  for (const key of Object.keys(target)) {
    if (!(key in source)) delete target[key]
  }
  Object.assign(target, source)
}

// 配置项键名 -> CSS 变量名（用于把主题写入 :root）
const THEME_VAR_MAP = {
  textColor: '--text-color',
  themeColor: '--theme-color',
  themeColor2: '--theme-color-2',
  themeColor3: '--theme-color-3',
  logoBackground: '--logo-background',
  borderColor: '--border-color',
  backgroundColor: '--background-color',
  navbarHover: '--navbar-hover',
  navbarHover2: '--navbar-hover-2',
  backgroundColorNavbar: '--background-color-navbar',
  backgroundColorOc: '--background-color-oc',
  borderRadius: '--border-radius',
  easeOut: '--ease-out',
  easeInOut: '--ease-in-out',
  durationFast: '--duration-fast',
  durationBase: '--duration-base',
  durationSlow: '--duration-slow',
  motionDuration: '--motion-duration',
  motionBlur: '--motion-blur',
  motionDistance: '--motion-distance',
  foldAngle: '--fold-angle',
  motionStagger: '--motion-stagger',
}

/** 将 theme 配置写入根元素 CSS 变量 */
export function applyTheme(themeConfig = config.theme) {
  if (!themeConfig) return
  const root = document.documentElement
  for (const [key, cssVar] of Object.entries(THEME_VAR_MAP)) {
    if (themeConfig[key] != null && themeConfig[key] !== '') {
      root.style.setProperty(cssVar, themeConfig[key])
    }
  }
}

/** 将站点基础信息（语言、标题图标）写入文档 */
export function applySiteMeta() {
  const { htmlLang, favicon } = config.site || {}
  if (htmlLang) document.documentElement.lang = htmlLang
  if (favicon) {
    let link = document.querySelector('link[rel="icon"]')
    if (!link) {
      link = document.createElement('link')
      link.rel = 'icon'
      document.head.appendChild(link)
    }
    link.href = favicon
  }
}

function syncConfigState() {
  assignInPlace(config, {
    ...deepMerge(websiteBase, null),
    theme: deepMerge(themeBase, null),
  })
}

/** 重新应用当前配置（开发模式修改 jsonc 时调用） */
export function refreshConfig() {
  syncConfigState()
  applyTheme()
  applySiteMeta()
  configVersion.value += 1
}

// 开发模式热更新：修改 website.jsonc / theme.jsonc 后无需刷新浏览器
if (import.meta.hot) {
  import.meta.hot.accept(['./website.jsonc?raw', './theme.jsonc?raw'], ([websiteModule, themeModule]) => {
    try {
      if (websiteModule) websiteBase = parseJsonc(websiteModule.default)
      if (themeModule) themeBase = parseJsonc(themeModule.default)
      refreshConfig()
    } catch (error) {
      console.warn('[config] 配置解析失败，已保留上一次配置：', error)
    }
  })
}

export default config
