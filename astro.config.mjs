// @ts-check

import { rehypeHeadingIds, unified } from '@astrojs/markdown-remark'
// Adapters
// Integrations
import mdx from '@astrojs/mdx'
import sitemap from '@astrojs/sitemap'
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
import { siteConfig } from './src/site.config.ts'

/** @type {import('@astrojs/markdown-remark').RemarkPlugins} */
const siteRemarkPlugins = [remarkMath, remarkGfm]
siteRemarkPlugins.push([remarkAddZoomable, {className:'zoomable'}])
siteRemarkPlugins.push(remarkReadingTime)

// Deploy HANDS at the root of your domain.
// https://astro.build/config
export default defineConfig({
  // Top-Level Options
  site: siteConfig.url,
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

  integrations: [mdx({optimize:true}), sitemap()],
  scopedStyleStrategy: 'where',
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
      [rehypeExternalLinks, {content: {type: 'text', value: ' ↗'}, target: '_blank', rel: ['nofollow', 'noopener', 'noreferrer']}]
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
