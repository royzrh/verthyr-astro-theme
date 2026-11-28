# Verthyr

一款简洁的双语 Astro 主题，用于记录生活、研究与摄影。

A bilingual Astro theme for writing, research and photography.

[主题演示 / Demo](https://verthyr.royzhao.cn) · [作者博客 / Blog](https://royzhao.cn)

主题基于 [Astro](https://astro.build/) 与 [Axi Theme](https://github.com/Axi404/Axi-Theme) 开发，结合个人网站的设计与使用需求，重构页面、导航及动效，并扩展博客、研究、相册、游记、时刻与内容管理功能。

### 快速开始

需要 Node.js 22.23.4+（推荐 24）及 pnpm 11.25.0。

```bash
git clone https://github.com/royzrh/verthyr-astro-theme.git
cd verthyr-astro-theme
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

站点配置位于 [`src/site.config.ts`](src/site.config.ts)，示例文章位于 [`src/content/blogs/`](src/content/blogs/)。

运行 `pnpm build` 后，将 `dist/` 部署至静态托管平台，并通过 `SITE_URL` 设置正式域名。

### 关于演示站

演示内容为虚构示例。仅账号认证及关于页、友链页的认证留言接入 Supabase，其余交互均为本地预览。静态站点无需数据库即可运行；独立接入账号服务请参考 [Backend Reference](backend-reference/README.md)。

### 贡献与致谢

由 [Roy Zhao](https://github.com/royzrh) 维护，使用 [ChatGPT (GPT-6.2)](https://chatgpt.com/) 辅助开发。

感谢 Axi Theme、[Living ASCII](https://github.com/yusen-dev/living-ascii) 及其他开源项目的作者与贡献者。欢迎提交 [Issues](https://github.com/royzrh/verthyr-astro-theme/issues) 和 Pull Requests。

开源许可：[Apache-2.0](LICENSE) · [NOTICE](NOTICE)
