import type {APIRoute} from 'astro'
import {withBase} from '@/utils/paths'
export const GET: APIRoute = () => new Response(
  `User-agent: *\nAllow: ${withBase('/')}\nSitemap: ${new URL(withBase('/sitemap-index.xml'), import.meta.env.SITE).href}\n`,
  {headers:{'Content-Type':'text/plain; charset=utf-8'}}
)
