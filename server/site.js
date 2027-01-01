import seedSite from './seed/site.js'

/**
 * 站点配置为静态模式（由仓库内 src/config 与 src/i18n 经 pnpm seed:sync 生成种子）；
 * 后端仅在 RSS 订阅流中读取站点名称 / 描述 / 默认语言。
 */
export async function getSite() {
    return seedSite
}
