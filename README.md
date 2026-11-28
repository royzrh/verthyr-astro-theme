<div align="center">

# HANDS

**An editorial Astro theme for personal websites.**

为记录生活、分享知识与表达个人风格而设计。

[![Version](https://img.shields.io/badge/version-1.0.0-527260)](https://github.com/royzrh/hands-astro-theme)
[![Astro](https://img.shields.io/badge/Astro-7.4.13-FF5D01?logo=astro)](https://astro.build/)
[![License](https://img.shields.io/badge/license-Apache--2.0-527260)](LICENSE)
[![Build](https://github.com/royzrh/hands-astro-theme/actions/workflows/ci.yml/badge.svg)](https://github.com/royzrh/hands-astro-theme/actions/workflows/ci.yml)

[Live Demo](https://hands.royzhao.cn) · [Author's Website](https://royzhao.cn) · [中文说明](#中文说明) · [English](#english)

</div>

---

HANDS 是一款源自 [Roy Zhao 的个人网站](https://royzhao.cn) 的独立 Astro 主题。以温暖的纸张色调、克制的界面细节和编辑式排版为设计基础，提供适合个人博客、技术笔记与学术写作的静态网站体验。

## 中文说明

### 特性

| 功能 | 说明 |
| --- | --- |
| 编辑式设计 | 米色与森林绿配色、不对称博客网格、专注阅读的文章布局 |
| 响应式布局 | 适配桌面、平板及移动端 |
| 明暗模式 | 跟随系统主题，也可手动切换 |
| 双语支持 | 中文默认路径，英文使用 `/en/` |
| 内容管理 | 基于 Astro Content Collections，支持 Markdown 和 MDX |
| 技术写作 | KaTeX 数学公式、Shiki 代码高亮、代码复制与标题锚点 |
| 阅读体验 | 桌面与移动端目录、同分类文章推荐、上一篇与下一篇 |
| 内容导航 | 文章分类、标签、归档、站内搜索、友链 |
| 静态输出 | RSS、Sitemap，无需数据库或后端服务 |
| 增量构建 | 支持 Astro 实验性增量构建，复用未变化的文章路由 |

### 快速开始

**环境要求：** Node.js 22.23.4 或更高版本（推荐 Node.js 24），pnpm 11.25.0。

```bash
git clone https://github.com/royzrh/hands-astro-theme.git
cd hands-astro-theme

corepack enable
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

打开终端显示的本地开发地址，即可预览主题。

| 命令 | 用途 |
| --- | --- |
| `pnpm dev` | 启动开发服务器 |
| `pnpm check` | 检查 Astro 与 TypeScript |
| `pnpm build` | 检查并构建静态网站 |
| `pnpm preview` | 预览构建产物 |

### 个性化配置

主要配置集中在 [`src/site.config.ts`](src/site.config.ts)。

| 配置项 | 用途 |
| --- | --- |
| `title` | 网站名称 |
| `url` | 网站正式访问地址，可通过 `SITE_URL` 环境变量覆盖 |
| `author` | 站点作者 |
| `description.zh / en` | 中英文简介 |
| `location.zh / en` | 中英文位置标签 |
| `avatar` | 头像资源路径 |
| `social` | 社交链接 |
| `friends` | 友情链接 |
| `startDate` | 站点起始日期配置 |
| `animatedBackground` | 首页动态背景开关 |

默认友链包含主题作者的网站 [royzhao.cn](https://royzhao.cn)。你可以按需增删友链、更换头像及示例封面。

### 写作与内容结构

中文文章存放于 `src/content/blog/zh/`，英文文章存放于 `src/content/blog/en/`。支持 `.md` 和 `.mdx`。

新建文章，例如 `src/content/blog/zh/hello.md`：

```yaml
---
title: "你好，HANDS"
description: "我的第一篇文章"
permalink: hello
locale: zh
category: daily
publishDate: 2026-01-01
tags: [HANDS, Astro]
heroImage:
  src: "/images/meadow.svg"
  alt: "文章封面"
  width: 1200
  height: 720
---
```

正文写在第二个 `---` 之后。

- `permalink` 决定文章路径，例如 `/blog/hello`。
- 英文译文使用相同的 `permalink`、不同的 `locale: en`。
- 每种语言内的永久链接必须唯一；避免与分类名称及保留路径 `all` 冲突。
- 可选 `updatedDate`、`heroImage`、`pdfUrl` 等字段。
- 设置 `draft: true` 可排除草稿；未来日期的文章也不会进入已发布集合。
- 可通过 `tags` 添加多个标签，通过 `category` 指定分类。

### 项目结构

```text
hands-astro-theme/
├── public/
│   ├── fonts/              # 字体与许可
│   ├── icons/              # 通用图标
│   └── images/             # 头像与示例封面
├── src/
│   ├── assets/styles/      # 主题色彩与阅读排版
│   ├── components/         # 页面与通用组件
│   ├── content/blog/       # 中英文文章
│   ├── layouts/            # 全站基础布局
│   ├── pages/              # 静态页面与路由
│   ├── plugins/            # Markdown 与代码高亮处理
│   ├── utils/              # 通用工具
│   ├── content.config.ts   # 内容集合定义
│   └── site.config.ts      # 站点个性化配置
├── astro.config.mjs
├── tailwind.config.mjs
├── package.json
├── LICENSE
└── NOTICE
```

### 部署

HANDS 输出纯静态文件，无需环境密钥、账号服务或数据库。可以托管在 Cloudflare Pages、Vercel 或支持静态文件的服务器上。

| 设置 | 值 |
| --- | --- |
| 生产分支 | `main` |
| 安装命令 | `pnpm install --frozen-lockfile` |
| 构建命令 | `pnpm build` |
| 输出目录 | `dist` |
| Node.js | 24（推荐） |
| pnpm | 11.25.0 |
| `SITE_URL` | 你的正式网站 URL |

**Cloudflare Pages：** 导入 GitHub 仓库，设置构建命令、输出目录及版本环境变量 `NODE_VERSION` 和 `PNPM_VERSION`；按需绑定自定义域名。

**Vercel：** 导入仓库，选择 Astro 框架预设，核对构建和输出设置，并填写站点 URL。

**GitHub Pages：** 通过 GitHub Actions 构建并发布 `dist/`。当前主题默认面向域名根路径部署；如果使用 `username.github.io/repository/` 子路径，需要进一步适配 Astro base 和站内资源链接。

### 增量构建

主题启用了 Astro 的实验性增量构建功能。支持缓存的构建环境可保留 `node_modules/.astro`，复用未发生变化的路由产物。

```bash
pnpm exec astro build --force
```

以上命令可强制重新构建。实际缓存命中取决于构建环境与内容依赖；首次构建仍需生成所有页面。

## English

HANDS is a bilingual, editorial-style Astro theme for personal blogs and academic or technical writing. It is derived from Roy Zhao's personal website and designed as an independently maintained static-site starter.

### Quick start

```bash
git clone https://github.com/royzrh/hands-astro-theme.git
cd hands-astro-theme
corepack enable
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Use Node.js 22.23.4+ (Node 24 recommended) and pnpm 11.25.0.

Customize `src/site.config.ts` for the site title, author, bilingual biography, avatar, social links and friends. Write Markdown or MDX posts in `src/content/blog/zh/` and `src/content/blog/en/`. Keep permalinks unique within each language; translations should share a permalink. Draft and future-dated posts are excluded from published collections.

### Highlights

- Warm editorial palette, responsive profile homepage and asymmetric blog grid.
- System-aware light and dark modes, with manual switching.
- Chinese and English routing, categories, tags, archives, search and links.
- KaTeX, Shiki, reading navigation, related articles, RSS and sitemap.
- Static builds with experimental Astro incremental caching.

Run `pnpm build` and publish `dist/`. Set `SITE_URL` to your production URL. Cloudflare Pages and Vercel can build directly from GitHub; root-domain GitHub Pages hosting is also supported with an appropriate deployment workflow.

## Scope / 主题范围

HANDS is a reusable standalone theme, not a public mirror of the original personal website. Private publishing tools, authentication, databases, comments, newsletter services and personal photography are not included.

HANDS 是面向通用个人网站的独立版本，不包含原个人站点的专用发布后台、账号数据库、评论订阅服务和私人摄影数据。

## Contributing / 参与贡献

Issues and pull requests are welcome. Please run `pnpm check` and `pnpm build` before submitting changes. For UI changes, include relevant screenshots and describe the tested screen sizes.

欢迎通过 [Issues](https://github.com/royzrh/hands-astro-theme/issues) 提交问题与功能建议，也欢迎提交 Pull Request。

## License & Credits / 许可证与致谢

HANDS is distributed under the [Apache License 2.0](LICENSE). It is adapted from [Axi Theme](https://axi404.top/); the original license and attribution are retained in [NOTICE](NOTICE). The bundled Outfit font is distributed under the [SIL Open Font License](public/fonts/Outfit-OFL.txt).

Thanks to the original theme authors and the open-source projects that make HANDS possible, including [Astro](https://astro.build/), [Tailwind CSS](https://tailwindcss.com/), [KaTeX](https://katex.org/) and [Shiki](https://shiki.style/).

---

<div align="center">

**HANDS** · Maintained by [Roy Zhao](https://royzhao.cn)

</div>
