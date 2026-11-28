import type { APIRoute, ImageMetadata } from 'astro'
import { getImage } from 'astro:assets'
import type { CollectionEntry } from 'astro:content'
import rss from '@astrojs/rss'
import type { Root } from 'mdast'
import rehypeStringify from 'rehype-stringify'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import remarkRehype from 'remark-rehype'
import { unified } from 'unified'
import { visit } from 'unist-util-visit'
import config from '@/site-config'
import { withBase } from '@/utils/paths'
import { getBlogCollection } from '@/server'
import { latestPublishedDate } from '@/libs/post-statistics.mjs'

const imagesGlob = import.meta.glob<{ default: ImageMetadata }>(
  '/src/content/blogs/**/*.{jpeg,jpg,png,gif,webp,avif}'
)

async function renderContent(post: CollectionEntry<'blog'>, origin: URL) {
  function replaceImages() {
    return async (tree: Root) => {
      const promises: Promise<void>[] = []
      visit(tree, node => {
        if (!['image','link','definition'].includes(node.type) || !('url' in node) || typeof node.url !== 'string') return
        if (node.url.startsWith('/')) {
          node.url = new URL(withBase(node.url), origin).href
          return
        }
        if (/^(?:https?:|mailto:|tel:)/.test(node.url)) return
        if (node.type !== 'image') {node.url = new URL(node.url, new URL(withBase(`/blog/${post.id}/`),origin)).href;return}
        const imagePath = `/src/content/blogs/${post.id}/${node.url.replace('./', '')}`
        const load = imagesGlob[imagePath]
        if (load) promises.push(load().then(async image => {
          node.url = new URL(withBase((await getImage({src:image.default})).src), origin).href
        }))
      })
      await Promise.all(promises)
    }
  }
  return String(await unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(replaceImages).use(remarkRehype).use(rehypeKatex,{throwOnError:false,strict:false}).use(rehypeStringify).process(post.body || ''))
}

export const GET: APIRoute = async context => {
  const origin = context.site ?? new URL(import.meta.env.SITE)
  const site = new URL(withBase('/'), origin)
  const posts = (await getBlogCollection()).sort((a,b)=>(b.data.updatedDate??b.data.publishDate).getTime()-(a.data.updatedDate??a.data.publishDate).getTime())
  const latest = latestPublishedDate(posts)
  return rss({
    trailingSlash:false,
    stylesheet:withBase('/scripts/pretty-feed-v3.xsl'),
    title:config.title,
    customData:latest?`<lastBuildDate>${latest.toUTCString()}</lastBuildDate>`:'',
    description:config.description || 'Roy Zhao',
    site,
    items:await Promise.all(posts.map(async post => ({
      ...post.data,
      pubDate:post.data.updatedDate??post.data.publishDate,
      categories:[...new Set([...(post.data.tags||[]),post.data.category==='travel'?'Travel':post.data.category])],
      link:new URL(withBase(`/blog/${post.id}`), origin).href,
      content:await renderContent(post, origin)
    })))
  })
}
