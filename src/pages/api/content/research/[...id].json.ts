import type {APIRoute} from 'astro'
import { contentCacheKey } from '@/utils/incremental-content'
import {publicContent,contentRecord,jsonResponse} from '@/libs/content-api'
export const prerender=true
export async function getStaticPaths() {
 return (await publicContent('research')).map(entry=>({params:{id:entry.id},props:{entry},cacheKey:contentCacheKey(entry)}))
}
export const GET:APIRoute=({props})=>jsonResponse({schemaVersion:1,...contentRecord(props.entry,'research',false,true)})
