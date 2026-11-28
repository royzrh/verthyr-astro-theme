import {XMLParser} from 'fast-xml-parser'
const MAX_BYTES=5*1024*1024
const list=value=>value==null?[]:Array.isArray(value)?value:[value]
const scalar=value=>typeof value==='object'&&value!==null?String(value['#text']??''):String(value??'')
export function webURL(value,base){
 if(typeof value!=='string'||!value.trim())return ''
 try{const u=new URL(value,base);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return '';u.hash='';return u.href}catch{return ''}
}
export function plainTitle(value){return scalar(value).replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim().slice(0,300)}
export function feedSources(data){
 const seen=new Set()
 return (data.friends??[]).flatMap(group=>group.link_list??[]).flatMap(friend=>{
  if(!/^https?:\/\//i.test(friend.link??''))return []
  const home=webURL(friend.link)
  if(!home||['example.com','www.example.com'].includes(new URL(home).hostname)||seen.has(home))return []
  seen.add(home)
  return [{id:home,home,name:String(friend.name??new URL(home).hostname),avatar:webURL(friend.avatar,'https://example.com/'),feed:webURL(friend.rss??friend.feed??'',home)}]
 })
}
export function parseFeed(xml,feedURL,sourceId,now=Date.now()){
 if(typeof xml!=='string'||xml.length>MAX_BYTES||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Invalid feed XML')
 const doc=new XMLParser({ignoreAttributes:false,attributeNamePrefix:'@_',removeNSPrefix:true,parseTagValue:false,trimValues:true}).parse(xml,true)
 let entries,atom=false
 if(doc.rss&&Object.hasOwn(doc.rss,'channel'))entries=list(doc.rss.channel?.item)
 else if(Object.hasOwn(doc,'feed')){entries=list(doc.feed.entry);atom=true}
 else if(doc.RDF)entries=list(doc.RDF.item)
 else throw Error('Unsupported feed')
 const seen=new Set(),posts=[]
 for(const entry of entries){
  const links=list(entry.link)
  const link=atom?links.find(link=>typeof link==='object'&&(!link['@_rel']||link['@_rel']==='alternate')&&(!link['@_type']||link['@_type']==='text/html')):entry.link
  const url=webURL(typeof link==='object'?link?.['@_href']:scalar(link),feedURL)
  const title=plainTitle(entry.title)
  const date=Date.parse(scalar(entry.published??entry.pubDate??entry.date??entry.updated))
  if(!url||!title||!Number.isFinite(date)||date>now||seen.has(url))continue
  seen.add(url);posts.push({url,title,publishedAt:new Date(date).toISOString(),sourceId})
 }
 return posts.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)||a.url.localeCompare(b.url)).slice(0,60)
}
export async function fetchText(url,fetcher=fetch,timeout=20000){
 const response=await fetcher(url,{signal:AbortSignal.timeout(timeout),credentials:'omit',referrerPolicy:'no-referrer',headers:{Accept:'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.5'}})
 if(!response.ok)throw Error(`HTTP ${response.status}`)
 if(Number(response.headers.get('content-length'))>MAX_BYTES)throw Error('Feed too large')
 const reader=response.body?.getReader()
 if(!reader)return response.text()
 const decoder=new TextDecoder();let size=0,text=''
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES)throw Error('Feed too large');text+=decoder.decode(value,{stream:true})}return text+decoder.decode()}finally{await reader.cancel().catch(()=>{})}
}
export function advertisedFeeds(html,home){
 return [...html.matchAll(/<link\b[^>]*>/gi)].flatMap(([tag])=>{
  const attrs=Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/gs)].map(m=>[m[1].toLowerCase(),m[3]]))
  const url=webURL(attrs.href,home)
  return /(?:rss|atom)\+xml/i.test(attrs.type??'')&&url?[url]:[]
 })
}
/**
 * @param {import('./friend-feed-types').CircleSource[]} sources
 * @param {Partial<import('./friend-feed-types').CircleSnapshot>} previous
 * @returns {Promise<import('./friend-feed-types').CircleSnapshot>}
 */
export async function collectFeeds(sources,previous={sources:[],posts:[]},fetcher=fetch,now=Date.now()){
 const checkedAt=new Date(now).toISOString()
 const results=await Promise.all(sources.map(async source=>{
  const old=previous.sources?.find(old=>old.id===source.id)
  const candidates=[source.feed,old?.feed,webURL('/rss.xml',source.home)].filter(Boolean)
  const tried=new Set()
  const attempt=async feed=>{
   if(tried.has(feed))return null;tried.add(feed)
   const posts=parseFeed(await fetchText(feed,fetcher),feed,source.id,now)
   return {source:{...source,feed,status:'ok',checkedAt},posts}
  }
  for(const feed of candidates){try{const result=await attempt(feed);if(result)return result}catch{}}
  try{
   const html=await fetchText(source.home,fetcher,12000)
   const alternatives=[...advertisedFeeds(html,source.home),webURL('/atom.xml',source.home),webURL('/feed.xml',source.home)]
   for(const feed of alternatives){try{const result=await attempt(feed);if(result)return result}catch{}}
  }catch{}
  const posts=(previous.posts??[]).filter(post=>post.sourceId===source.id&&webURL(post.url)&&Date.parse(post.publishedAt)<=now)
  return {source:{...source,feed:source.feed||old?.feed||'',status:old?'cached':'unavailable',checkedAt:old?.checkedAt??null},posts}
 }))
 const posts=results.flatMap(result=>result.posts).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)||a.url.localeCompare(b.url))
 return {schemaVersion:1,checkedAt,sources:results.map(result=>result.source),posts}
}
