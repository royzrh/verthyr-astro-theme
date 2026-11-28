import {getBlogCollection,getBlogCollectionEn} from '@/server'
import {getResearch,isPublished} from './research-content'
import type {BlogPostEntry} from '@/utils/server'
import type {ResearchEntry} from './research-content'
export type ContentKind='blog'|'research'
export async function publicContent(kind:ContentKind,en=false) {
  const entries=kind==='blog'?(en?await getBlogCollectionEn():await getBlogCollection()):await getResearch(en,true)
  return entries.filter(entry=>isPublished(entry.data)).sort((a,b)=>b.data.publishDate.getTime()-a.data.publishDate.getTime()||a.id.localeCompare(b.id))
}
export function contentRecord(entry:BlogPostEntry|ResearchEntry,kind:ContentKind,en=false,detail=false) {
  const data=entry.data, locale=en?'en':'zh'
  const pathname=`${en?'/en':''}/${kind==='blog'?'blog':'academic'}/${entry.id}`
  const record={id:entry.id,type:kind,locale,contentLanguage:entry.collection.endsWith('En')?'en':'zh',title:data.title,description:data.description,
    publishDate:data.publishDate.toISOString(),updatedDate:data.updatedDate?.toISOString()||null,tags:data.tags,
    url:`${import.meta.env.SITE||'https://example.com'}${pathname}`,path:pathname,
    heroImage:data.heroImage?{src:typeof data.heroImage.src==='string'?data.heroImage.src:data.heroImage.src.src,alt:data.heroImage.alt||data.title}:null,
    ...(kind==='blog'?{category:(data as BlogPostEntry['data']).category,...((data as BlogPostEntry['data']).pdfUrl?{pdfUrl:(data as BlogPostEntry['data']).pdfUrl}:{}),...((data as BlogPostEntry['data']).notificationRequestId?{notificationRequestId:(data as BlogPostEntry['data']).notificationRequestId}:{})}:{kind:(data as ResearchEntry['data']).kind,status:(data as ResearchEntry['data']).status,authors:(data as ResearchEntry['data']).authors,venue:(data as ResearchEntry['data']).venue||null,doi:(data as ResearchEntry['data']).doi||null,links:(data as ResearchEntry['data']).links,attachments:(data as ResearchEntry['data']).attachments}),
    ...(detail?{editorMetadata:{title:data.title,description:data.description,publishDate:data.publishDate.toISOString(),...(data.updatedDate?{updatedDate:data.updatedDate.toISOString()}:{}),tags:data.tags,draft:data.draft,comment:data.comment,language:entry.collection.endsWith('En')?'en':'zh',...(data.heroImage?{heroImage:{src:typeof data.heroImage.src==='string'?data.heroImage.src:data.heroImage.src.src,alt:data.heroImage.alt||data.title}}:{}),...(kind==='blog'?{category:(data as BlogPostEntry['data']).category,...((data as BlogPostEntry['data']).pdfUrl?{pdfUrl:(data as BlogPostEntry['data']).pdfUrl}:{}),...((data as BlogPostEntry['data']).albumDestination?{albumDestination:(data as BlogPostEntry['data']).albumDestination}:{}),...((data as BlogPostEntry['data']).pixivLink?{pixivLink:(data as BlogPostEntry['data']).pixivLink}:{})}:{kind:(data as ResearchEntry['data']).kind,status:(data as ResearchEntry['data']).status,authors:(data as ResearchEntry['data']).authors,featured:(data as ResearchEntry['data']).featured,...((data as ResearchEntry['data']).venue?{venue:(data as ResearchEntry['data']).venue}:{}),...((data as ResearchEntry['data']).doi?{doi:(data as ResearchEntry['data']).doi}:{}),links:(data as ResearchEntry['data']).links,attachments:(data as ResearchEntry['data']).attachments})},format:entry.filePath?.endsWith('.mdx')?'mdx':'markdown',body:entry.body||''}:{})
  }
  return record
}
export function jsonResponse(value:unknown) {return new Response(JSON.stringify(value,null,2),{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=300','Access-Control-Allow-Origin':'*','X-Content-Type-Options':'nosniff'}})}
