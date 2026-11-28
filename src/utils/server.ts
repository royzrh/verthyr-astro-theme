import {getCollection,type CollectionEntry} from 'astro:content'
export type BlogPostEntry=CollectionEntry<'blog'>
export async function getBlogCollection(en=false) {
 const all=await getCollection('blog',({data})=>!data.draft&&data.publishDate.getTime()<=Date.now())
 return all.filter(p=>p.data.locale===(en?'en':'zh')).map(p=>({...p,id:p.data.permalink})).sort((a,b)=>(b.data.updatedDate??b.data.publishDate).getTime()-(a.data.updatedDate??a.data.publishDate).getTime())
}
