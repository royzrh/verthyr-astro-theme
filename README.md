<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/verthyr-wordmark-dark-50c6fabffd97.svg">
  <img src="public/brand/verthyr-wordmark-light-6191cb4ca3c6.svg" alt="VERTHYR" width="380">
</picture>

# Verthyr

**A bilingual Astro theme for writing, research and photography.**

一款用于记录生活、研究与摄影的双语 Astro 主题。

[![Version](https://img.shields.io/badge/version-0.1.0-527260)](https://github.com/royzrh/verthyr-astro-theme)
[![Astro](https://img.shields.io/badge/Astro-7.4.13-FF5D01?logo=astro)](https://astro.build/)
[![License](https://img.shields.io/badge/license-Apache--2.0-527260)](LICENSE)
[![Build](https://github.com/royzrh/verthyr-astro-theme/actions/workflows/ci.yml/badge.svg)](https://github.com/royzrh/verthyr-astro-theme/actions/workflows/ci.yml)

[主题演示 / Live Demo](https://verthyr.royzhao.cn) · [作者博客 / Author's Blog](https://royzhao.cn) · [中文](#中文说明) · [English](#english)

[Issues](https://github.com/royzrh/verthyr-astro-theme/issues) · [Pull Requests](https://github.com/royzrh/verthyr-astro-theme/pulls) · [Contributors](https://github.com/royzrh/verthyr-astro-theme/graphs/contributors)

</div>

---

## 中文说明

基于 [Astro](https://astro.build/) 与 [Axi Theme](https://github.com/Axi404/Axi-Theme) 开发，结合个人网站的设计与使用需求，对页面、组件和交互进行了大量自定义。

### 主题特性

| 模块 | 功能 |
| --- | --- |
| [首页](https://verthyr.royzhao.cn/) | 响应式布局、动态背景、系统明暗模式 |
| [博客](https://verthyr.royzhao.cn/blog/all) | Markdown、MDX、数学公式、代码高亮与文章目录 |
| [研究](https://verthyr.royzhao.cn/academic) | 研究方向、项目与成果展示 |
| [相册](https://verthyr.royzhao.cn/photography) | 摄影作品、目的地与旅行游记 |
| [时刻](https://verthyr.royzhao.cn/moments) | 日常记录与互动预览 |
| [友链](https://verthyr.royzhao.cn/links) · [关于](https://verthyr.royzhao.cn/about) | 可选账号认证与留言 |
| [内容后台](https://verthyr.royzhao.cn/admin) | 内容编辑与管理界面 |
| [English](https://verthyr.royzhao.cn/en/) | 中英文界面与可选文章译文 |

### 快速开始

环境要求：[Node.js](https://nodejs.org/) 22.23.4+（推荐 24）及 [pnpm](https://pnpm.io/) 11.25.0。

```bash
git clone https://github.com/royzrh/verthyr-astro-theme.git
cd verthyr-astro-theme
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

### 个性化配置

| 内容 | 配置位置 |
| --- | --- |
| 站点信息与导航 | [src/site.config.ts](src/site.config.ts) |
| 首页与关于 | [home-page.json](public/home-page.json) · [about-page.json](public/about-page.json) |
| 博客文章 | [src/content/blogs](src/content/blogs/) |
| 研究内容 | [research-page.json](public/research-page.json) · [src/content/research](src/content/research/) |
| 摄影相册 | [photography.json](src/data/photography.json) |
| 友情链接 | [links.json](public/links.json) |
| 环境变量 | [.env.example](.env.example) |

运行 `pnpm build` 生成 `dist/`，通过 `SITE_URL` 设置正式域名。支持 [Cloudflare Pages](https://pages.cloudflare.com/)、[Vercel](https://vercel.com/) 等静态托管平台。GitHub Pages 子路径部署需要额外适配资源路径。

### 关于演示站

演示内容为虚构示例。仅账号认证及关于页、友链页的认证留言接入 [Supabase](https://supabase.com/)，其他交互为本地预览。静态站点无需数据库即可运行；独立后端接入参见 [Backend Reference](backend-reference/README.md)。

## English

Verthyr is a bilingual personal website theme built with [Astro](https://astro.build/) and adapted from [Axi Theme](https://github.com/Axi404/Axi-Theme). It includes a blog, research pages, photography, travel journals, Moments, friends and a content management interface.

See the [live demo](https://verthyr.royzhao.cn/en/), [site configuration](src/site.config.ts) and [sample articles](src/content/blogs/). Run the quick-start commands above to develop locally, or run `pnpm build` to generate the static site.

The demo uses Supabase only for authentication and verified messages on About and Links. Other interactions are local previews. See the [backend reference](backend-reference/README.md) for independent integration.

## Contributors / 贡献者

| Contributor | Role |
| --- | --- |
| [Roy Zhao](https://github.com/royzrh) | Maintainer · 项目维护与设计 |
| [ChatGPT (GPT-6.2)](https://chatgpt.com/) | AI-assisted development · AI 辅助开发 |
| [Claude](https://claude.ai/) | AI-assisted development · AI 辅助开发 |

欢迎提交 [Issues](https://github.com/royzrh/verthyr-astro-theme/issues) 与 [Pull Requests](https://github.com/royzrh/verthyr-astro-theme/pulls)。

## Credits & License / 致谢与许可

感谢 [Axi Theme](https://github.com/Axi404/Axi-Theme)、[Living ASCII](https://github.com/yusen-dev/living-ascii)、[Three.js](https://threejs.org/)、[Astro](https://astro.build/)、[Tailwind CSS](https://tailwindcss.com/)、[KaTeX](https://katex.org/) 与 [Shiki](https://shiki.style/) 等开源项目的作者及贡献者。

主题采用 [Apache-2.0](LICENSE) 许可。第三方许可与原始署名见 [NOTICE](NOTICE)。官方 VERTHYR 字标为单独声明的品牌标识，详见 [品牌资产说明](public/brand/README.md)。

The official VERTHYR wordmark is a separately reserved brand asset; see the [brand asset notice](public/brand/README.md).

---

<div align="center">

**Verthyr** · Maintained by [Roy Zhao](https://royzhao.cn)

</div>
