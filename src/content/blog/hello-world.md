---
title: 第一篇文章
excerpt: 这篇示例文章演示了 frontmatter 字段与 Markdown 排版，可以删掉，也可以直接改。
date: 2026-01-01
category: 示例
tags:
  - 示例
  - Markdown
cover: /img/placeholder/cover.svg
coverAlt: 示例封面
readingTime: 2
origin: original
enabled: true
---

这是一篇示例文章。删掉 `src/content/blog/hello-world.md`，或者在后台「文章管理」里新建你自己的文章都可以。

## frontmatter 字段

- `title`：标题
- `excerpt`：摘要，列表卡片和首页「最近文章」会显示
- `date`：日期，格式 `YYYY-MM-DD`
- `category` / `tags`：分类与标签
- `cover` / `coverAlt`：封面图
- `readingTime`：预计阅读分钟数，不填会按字数估算
- `origin`：`original` 原创 / `repost` 转载 / `collected` 网络收集
- `source` / `sourceUrl`：转载或网络收集时的来源名称与链接
- `enabled`：`false` 时隐藏这篇文章

## 正文排版

正文就是普通的 Markdown，站点已经写好标题、段落、引用、列表、代码块和图片的样式。

> 引用块会显示成浅色底的一小段话。

```js
console.log('代码块会保持等宽字体并带浅色背景')
```

图片会自动带点击放大预览：

![示例图片](/img/placeholder/cover.svg)
