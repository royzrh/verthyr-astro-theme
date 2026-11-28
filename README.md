<div align="center">

# Verthyr

**A bilingual, editorial Astro theme for personal websites, technical writing, research and photography.**

面向个人网站、技术写作、学术展示与摄影的双语编辑式 Astro 主题。

[![Version](https://img.shields.io/badge/version-1.1.0-527260)](https://github.com/royzrh/verthyr-astro-theme)
[![Astro](https://img.shields.io/badge/Astro-7.4.13-FF5D01?logo=astro)](https://astro.build/)
[![License](https://img.shields.io/badge/license-Apache--2.0-527260)](LICENSE)
[![Build](https://github.com/royzrh/verthyr-astro-theme/actions/workflows/ci.yml/badge.svg)](https://github.com/royzrh/verthyr-astro-theme/actions/workflows/ci.yml)

[Live Demo](https://verthyr.royzhao.cn) · [Author's Website](https://royzhao.cn) · [中文说明](#中文说明) · [English](#english)

</div>

---

Verthyr 是一款面向个人网站的开源 Astro 主题，由 [Roy Zhao](https://royzhao.cn) 维护，在 Axi Theme 的基础上结合个人网站实践持续开发。以温暖的纸张色调、编辑式排版、玻璃导航及动态背景为设计语言，整合博客、学术研究、摄影相册、旅行游记、时刻、友链与内容管理界面。默认静态构建，无需数据库即可体验完整的页面与本地交互。

## 中文说明

### 特性

| 功能 | 说明 |
| --- | --- |
| 编辑式设计 | 米色与森林绿配色、玻璃导航及编辑式阅读布局，固定嫩绿叶片背景 |
| 响应式布局 | 适配桌面、平板及移动端 |
| 动效 | 白天固定嫩绿叶片 Living ASCII、夜间 Fluid 背景、导航展开动效 |
| 相册与时刻 | 全屏相册、照片灯箱、目的地与时刻卡片（示例数据） |
| 研究 | 研究介绍、项目与成果展示 |
| 账号与评论 | 可选 Supabase 账号认证；仅关于与友链开放认证留言 |
| 明暗模式 | 仅跟随系统主题 |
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
git clone https://github.com/royzrh/verthyr-astro-theme.git
cd verthyr-astro-theme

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
| `theme.title / author / author_en` | 网站名称与站长姓名 |
| `theme.description / description_en` | 中英文站点介绍 |
| `theme.personal.githubUsername` | GitHub 贡献日历用户名；留空展示虚构日历 |
| `theme.personal.blogStartDate` | 建站日期 |
| `theme.header.menu` | 导航菜单 |
| `public/home-page.json` | 首页简介和头像 |
| `public/about-page.json` | 关于页 |
| `public/research-page.json` | 研究展示 |
| `public/links.json` | 友链与朋友圈 |
| `src/data/photography.json` | 摄影相册、图片与目的地 |
| `SITE_URL` | 部署站点 URL |

默认友链包含主题作者的网站 [royzhao.cn](https://royzhao.cn)。你可以按需增删友链、更换头像及示例封面。

### 写作与内容结构

文章存放于 `src/content/blogs/<slug>/index.md`，研究内容与合集分别位于 `src/content/research/` 和 `src/content/collection/`。支持 `.md` 和 `.mdx`。

新建文章，例如 `src/content/blogs/hello/index.md`：

```yaml
---
title: "你好，Verthyr"
description: "我的第一篇文章"
category: daily
publishDate: 2026-01-01
tags: [Verthyr, Astro]
heroImage:
  src: "./cover.webp"
  alt: "文章封面"
  width: 1200
  height: 720
---
```

正文写在第二个 `---` 之后。

- 文章目录名称决定永久链接，例如 `hello/index.md` 对应 `/blog/hello`。
- 英文译文可在同目录添加 `index-en.md` 或 `index-en.mdx`；无译文时显示默认正文。研究和合集具有独立内容集合。
- 可选 `updatedDate`、`heroImage`、`pdfUrl` 等字段。
- 设置 `draft: true` 可排除草稿；未来日期的文章也不会进入已发布集合。
- 可通过 `tags` 添加多个标签，通过 `category` 指定分类。

### 项目结构

```text
verthyr-astro-theme/
├── public/
│   ├── fonts/              # 字体与许可
│   ├── icons/              # 通用图标
│   └── images/             # 头像与示例封面
├── src/
│   ├── assets/styles/      # 主题色彩与阅读排版
│   ├── components/         # 页面与通用组件
│   ├── content/blogs/      # 博客及可选英文译文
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

Verthyr 输出纯静态文件，基础静态功能无需环境密钥、账号服务或数据库；账号和评论可选择接入 Supabase。可以托管在 Cloudflare Pages、Vercel 或支持静态文件的服务器上。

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

A bilingual, editorial Astro theme for personal websites, technical writing, research and photography. Maintained by Roy Zhao and adapted from Axi Theme, it brings together blogging, research, photography, travel journals, Moments, friends and an editorial workspace in a static-first site.

### Quick start

```bash
git clone https://github.com/royzrh/verthyr-astro-theme.git
cd verthyr-astro-theme
corepack enable
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Use Node.js 22.23.4+ (Node 24 recommended) and pnpm 11.25.0.

Customize `src/site.config.ts` for the site identity and navigation; edit the JSON content files listed above for the profile, friends and gallery. Write Markdown or MDX posts under `src/content/blogs/<slug>/index.md`. An optional `index-en.md` provides an English translation; otherwise the default article is rendered. Draft and future-dated posts are excluded from published collections.

### Highlights

- Warm editorial palette, responsive profile homepage and asymmetric blog grid.
- System-aware light and dark modes, with no manual toggle.
- Chinese and English routing, categories, tags, archives, search and links.
- KaTeX, Shiki, reading navigation, related articles, RSS and sitemap.
- Static builds with experimental Astro incremental caching.
- Original navigation and background animation engine, research page, immersive gallery and moments examples.
- Optional Supabase authentication and verified comments on About and Links only; all other interactions are local previews.

Run `pnpm build` and publish `dist/`. Set `SITE_URL` to your production URL. Cloudflare Pages and Vercel can build directly from GitHub; root-domain GitHub Pages hosting is also supported with an appropriate deployment workflow.

## Optional account integration / 可选账号接入

See [backend reference](backend-reference/README.md) for independent backend setup. Copy `.env.example` to `.env` and set your own Supabase URL and publishable key. Never use a service-role or secret key. Live comments require a compatible profile and comment schema with row-level security and verified-email policies; a blank Supabase project is not sufficient. The hosted demo reuses the main site’s account service. Sessions remain origin-specific; the same registered account works on either site. Only About and Links support live verified-account comments; other modules are local previews.

## Complete demo / 完整演示站

演示站以虚构站长Verthyr的身份展示主题，示例文章、研究、相册和时刻并非真实个人经历。包含原站导航、动画、文章阅读布局、摄影及目的地页面、友链、搜索和后台编辑界面。默认后台为本地体验模式，不写入 GitHub。主站账号仅用于演示站登录与留言身份验证；仅关于与友链支持真实认证留言。其他板块只展示本地预览内容，不访问数据库。

## Scope / 主题范围

Verthyr is a reusable standalone theme with a fictional demo, not a public mirror of the original personal website. Private data and management credentials are not included. Optional account and comment components require a compatible Supabase backend. The hosted demo shares the maintainer’s account service but stores About and Links messages under separate page paths. It does not publish content or synchronize other features with the maintainer’s personal website.

Verthyr 是面向通用个人网站的独立版本，不包含原个人站点的私人数据或管理凭据。演示站共用主站账号服务，仅关于页与友链页允许经过邮箱认证的账号留言（保留既有留言命名空间，避免历史留言丢失）；其他用户须配置自己的兼容后端。

## Contributors / 贡献者

| Contributor / 贡献者 | Role / 贡献内容 |
| --- | --- |
| [Roy Zhao](https://github.com/royzrh) | Project maintainer, design direction and feature decisions / 项目维护、设计方向与功能决策 |
| [ChatGPT (GPT-6.2)](https://chatgpt.com/) | AI-assisted development, component refactoring, testing and documentation / AI 辅助开发、组件重构、测试与文档维护 |

## Contributing / 参与贡献

Issues and pull requests are welcome. Please run `pnpm check` and `pnpm build` before submitting changes. For UI changes, include relevant screenshots and describe the tested screen sizes.

欢迎通过 [Issues](https://github.com/royzrh/verthyr-astro-theme/issues) 提交问题与功能建议，也欢迎提交 Pull Request。

## License & Credits / 许可证与致谢

Verthyr is distributed under the [Apache License 2.0](LICENSE). It is adapted from [Axi Theme](https://axi404.top/); the original license and attribution are retained in [NOTICE](NOTICE). The bundled Outfit font is distributed under the [SIL Open Font License](public/fonts/Outfit-OFL.txt).

Thanks to the original theme authors and the open-source projects that make Verthyr possible, including [Astro](https://astro.build/), [Tailwind CSS](https://tailwindcss.com/), [KaTeX](https://katex.org/) and [Shiki](https://shiki.style/).

---

<div align="center">

**Verthyr** · Maintained by [Roy Zhao](https://royzhao.cn)

</div>
