import type {APIRoute} from 'astro'
import {publicContent,contentRecord,jsonResponse,type ContentKind} from '@/libs/content-api'
export const prerender=true
export function getStaticPaths() {
 return (['blog','research'] as ContentKind[]).flatMap(kind=>[false,true].map(en=>({params:{feed:kind+(en?'-en':'')},props:{kind,en}})))
}
export const GET:APIRoute=async({props})=>{
 const {kind,en}=props as {kind:ContentKind;en:boolean}
 const entries=await publicContent(kind,en)
 return jsonResponse({schemaVersion:1,type:kind,locale:en?'en':'zh',total:entries.length,items:entries.map(entry=>contentRecord(entry,kind,en))})
}
