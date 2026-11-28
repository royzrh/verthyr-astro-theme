import rss from '@astrojs/rss'
import {siteConfig} from '@/site-config'
import {getBlogCollection} from '@/server'
import type {APIContext} from 'astro'
export async function GET(context:APIContext){return rss({title:siteConfig.title,description:siteConfig.description.zh,site:context.site!,items:(await getBlogCollection()).map(p=>({title:p.data.title,description:p.data.description,pubDate:p.data.publishDate,link:'/blog/'+p.id}))})}
