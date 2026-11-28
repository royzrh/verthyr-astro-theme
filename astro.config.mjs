// @ts-check

import { rehypeHeadingIds, unified } from '@astrojs/markdown-remark'
// Adapters
// Integrations
import VerthyrIntegration from './src/site-integration.ts'
import { defineConfig } from 'astro/config'
// Rehype & remark packages
import rehypeKatex from 'rehype-katex'
import remarkMath from 'remark-math'
import remarkGfm from 'remark-gfm'
import rehypeExternalLinks from 'rehype-external-links'
import { remarkAddZoomable, remarkReadingTime } from './src/plugins/remark-plugins.ts'

// Others

// Local integrations
// Local rehype & remark plugins
import rehypeAutolinkHeadings from './src/plugins/rehype-auto-link-headings.ts'
// Shiki
import {
  addCopyButton,
  addLanguage,
  addTitle,
  transformerNotationDiff,
  transformerNotationHighlight,
  updateStyle
} from './src/plugins/shiki-transformers.ts'
import config from './src/site.config.ts'

/** @type {import('@astrojs/markdown-remark').RemarkPlugins} */
const siteRemarkPlugins = [remarkMath, remarkGfm]
if (config.integ.mediumZoom.enable) siteRemarkPlugins.push([remarkAddZoomable, config.integ.mediumZoom.options ?? {}])
siteRemarkPlugins.push(remarkReadingTime)

// Main site at the domain root; the photography archive lives at /zz/.
// https://astro.build/config
export default defineConfig({
  // Top-Level Options
  site: process.env.SITE_URL || 'https://example.com',
  base: '/',
  build: { assets: 'assets' },
  devToolbar: { enabled: false },
  trailingSlash: 'never',

  // Internationalization
  i18n: {
    locales: ['zh', 'en'],
    defaultLocale: 'zh',
    routing: {
      prefixDefaultLocale: false
    }
  },

  output: 'static',
  experimental: { incrementalBuild: true },

  image: {
    service: {
      entrypoint: 'astro/assets/services/noop'
    }
  },

  integrations: [
    // royzhao-site will automatically add sitemap and mdx
    // sitemap(),
    // mdx(),
    // tailwind({ applyBaseStyles: false }),
    VerthyrIntegration(config),

    // Temporary fix vercel adapter
    // static build method is not needed

  ],
  // root: './my-project-directory',

  // Prefetch Options
  prefetch: true,
  // Server Options
  server: {
    host: '127.0.0.1'
  },
  // Markdown Options
  markdown: {
    processor: unified({
    remarkPlugins: siteRemarkPlugins,
    rehypePlugins: [
      rehypeHeadingIds,
      [rehypeKatex, {}],
      [
        rehypeAutolinkHeadings,
        {
          behavior: 'append',
          properties: { className: ['anchor'] },
          content: { type: 'text', value: '#' }
        }
      ],
      [rehypeExternalLinks, {content: {type: 'text', value: config.content?.externalLinksContent || ' ↗'}, target: '_blank', rel: ['nofollow', 'noopener', 'noreferrer']}]
    ],
    remarkRehype: {
      footnoteLabel: '脚注',
      footnoteBackLabel: '返回内容',
      footnoteBackContent: '↑'
    }
    }),
    // https://docs.astro.build/en/guides/syntax-highlighting/
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'github-dark'
      },
      transformers: [
        transformerNotationDiff(),
        transformerNotationHighlight(),
        updateStyle(),
        addTitle(),
        addLanguage(),
        addCopyButton(2000)
      ]
    }
  },
  vite: {
    build: {
      rollupOptions: {
        output: {
          // GitHub Pages skips files whose names start with an underscore.
          assetFileNames: 'assets/site-[name].[hash][extname]'
        }
      }
    },
  }
})
