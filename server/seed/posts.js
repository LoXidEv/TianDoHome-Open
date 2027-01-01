// 自动生成，请勿手动修改；在项目根目录运行 node scripts/sync-seed.mjs 重新生成。
export default [
  {
    "id": "hello-world",
    "markdown": "---\ntitle: 第一篇文章\nexcerpt: 这篇示例文章演示了 frontmatter 字段与 Markdown 排版，可以删掉，也可以直接改。\ndate: 2026-01-01\ncategory: 示例\ntags:\n  - 示例\n  - Markdown\ncover: /img/placeholder/cover.svg\ncoverAlt: 示例封面\nreadingTime: 2\norigin: original\nenabled: true\n---\n\n这是一篇示例文章。删掉 `src/content/blog/hello-world.md`，或者在后台「文章管理」里新建你自己的文章都可以。\n\n## frontmatter 字段\n\n- `title`：标题\n- `excerpt`：摘要，列表卡片和首页「最近文章」会显示\n- `date`：日期，格式 `YYYY-MM-DD`\n- `category` / `tags`：分类与标签\n- `cover` / `coverAlt`：封面图\n- `readingTime`：预计阅读分钟数，不填会按字数估算\n- `origin`：`original` 原创 / `repost` 转载 / `collected` 网络收集\n- `source` / `sourceUrl`：转载或网络收集时的来源名称与链接\n- `enabled`：`false` 时隐藏这篇文章\n\n## 正文排版\n\n正文就是普通的 Markdown，站点已经写好标题、段落、引用、列表、代码块和图片的样式。\n\n> 引用块会显示成浅色底的一小段话。\n\n```js\nconsole.log('代码块会保持等宽字体并带浅色背景')\n```\n\n图片会自动带点击放大预览：\n\n![示例图片](/img/placeholder/cover.svg)\n"
  }
]
