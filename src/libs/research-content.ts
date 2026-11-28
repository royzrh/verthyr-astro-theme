import {getCollection,type CollectionEntry} from 'astro:content'
export type ResearchEntry=CollectionEntry<'research'>|CollectionEntry<'researchEn'>
export const researchKinds={paper:{zh:'论文',en:'Paper'},project:{zh:'研究项目',en:'Project'},note:{zh:'研究笔记',en:'Note'}}
export const researchStatuses={ongoing:{zh:'进行中',en:'Ongoing'},completed:{zh:'已完成',en:'Completed'},published:{zh:'已发表',en:'Published'}}
export function isPublished(data:{draft:boolean;publishDate:Date}) {return !data.draft&&data.publishDate.getTime()<=Date.now()}
export async function getResearch(en=false,publicOnly=import.meta.env.PROD):Promise<ResearchEntry[]> {
  const zh=await getCollection('research',entry=>!publicOnly||isPublished(entry.data))
  let entries:ResearchEntry[]=zh
  return entries.sort((a,b)=>Number(b.data.featured)-Number(a.data.featured)||b.data.publishDate.getTime()-a.data.publishDate.getTime()||a.id.localeCompare(b.id))
}

export function researchDate(date:Date){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(date)}
