// 自定义组件注册表：自动收集 src/components/custom 下的所有 .vue 文件
// 新增组件只需把文件放进该目录，无需修改页面或路由代码
const modules = import.meta.glob('./*.vue', { eager: true })

export const customComponents = Object.fromEntries(
  Object.entries(modules).map(([path, mod]) => [
    path.replace(/^\.\//, '').replace(/\.vue$/, ''),
    mod.default,
  ])
)

/** 按文件名获取自定义组件；找不到时返回 null 并在开发环境给出提示 */
export function getCustomComponent(name) {
  if (!name) return null
  const component = customComponents[name]
  if (!component && import.meta.env.DEV) {
    console.warn(
      `[custom] 未找到组件 "${name}"，请检查 src/components/custom/${name}.vue 是否存在`
    )
  }
  return component || null
}
