# HANDS

A bilingual editorial Astro theme for personal websites. 米色编辑式个人网站主题。

## Getting started / 快速开始

Requires Node.js 22.23.4+ (Node 24 recommended) and pnpm 11.25.0.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
corepack pnpm build
```

Edit `src/site.config.ts` to set your site URL, name, profile and social links. Edit `friends` to customize the links page. Replace the neutral SVG avatar and example covers under `public/images/`. Content lives in `src/content/blog/{zh,en}/`; set a unique `permalink` per language and use the same permalink for translations. Categories must not collide with article slugs or the reserved slug `all`. Drafts and future-dated posts are excluded.

The output is static `dist/`. Deploy it to Vercel, Cloudflare Pages, or a domain-root GitHub Pages site. No database, API credentials or account service is required. The experimental Astro incremental build feature uses `node_modules/.astro`; preserve that cache between builds when supported. Run `pnpm exec astro build --force` to rebuild every route.

## Features

- Responsive editorial homepage and asymmetric blog grid.
- Chinese and English pages, color themes, archive and local search.
- Markdown/MDX, KaTeX math, syntax highlighting, desktop/mobile contents, related posts and RSS.
- Astro 7 static output with incremental route caching.

This standalone edition intentionally excludes the original personal site's private publishing dashboard, account backend, comments, newsletter and personal photography collection.

## License

Apache-2.0. HANDS is adapted from [Axi Theme](https://axi404.top/). Original license and attribution are retained; see LICENSE and NOTICE. Outfit is licensed under SIL OFL.
