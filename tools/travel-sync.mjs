import path from 'node:path'
import {readFile,writeFile,mkdir,rename,rm,stat,realpath,open} from 'node:fs/promises'
import {randomUUID,createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {realpathSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {unified} from 'unified'
import remarkParse from 'remark-parse'
import {readAlbum,hash,validateModel} from './photo-editor/model.mjs'
const require=createRequire(realpathSync(fileURLToPath(new URL('../node_modules/astro/package.json',import.meta.url))))
const {parse,stringify}=require('yaml')
const exists=async file=>{try{await stat(file);return true}catch(error){if(error.code==='ENOENT')return false;throw error}}
const failure=message=>Object.assign(Error(message),{status:409})
const statePath=root=>path.join(root,'tools/photo-editor/state')
const markdownParser=unified().use(remarkParse)
export function markdownImageReferences(markdown,accepts){
 const source=String(markdown||''),tree=markdownParser.parse(source),references=[]
 function visit(node){
  if(['image','link','definition'].includes(node.type)&&node.url&&accepts(node.url)){
   const start=node.position.start.offset,end=node.position.end.offset,segment=source.slice(start,end)
   const marker=node.type==='definition'?segment.indexOf(']:')+2:segment.lastIndexOf('](')+2
   const offset=segment.indexOf(node.url,marker)
   if(offset<0)throw failure('游记图片地址包含不支持的转义，请通过图片库重新插入。')
   references.push({url:node.url,start:start+offset,end:start+offset+node.url.length})
  }
  for(const child of node.children||[])visit(child)
 }
 visit(tree);return references
}
export const albumImageReferences=markdown=>markdownImageReferences(markdown,url=>url.startsWith('/zz/images/'))
function blogMarkdown(markdown){let body=String(markdown||'');for(const ref of albumImageReferences(body).sort((a,b)=>b.start-a.start))body=body.slice(0,ref.start)+ref.url.replace('/zz/images/','/content-assets/travel/images/')+body.slice(ref.end);return body}
export const travelSlug=id=>'travel-'+id
export async function withTravelLock(root,action){
 const dir=statePath(root);await mkdir(dir,{recursive:true});const file=path.join(dir,'travel-sync.lock')
 let handle
 try{handle=await open(file,'wx')}catch(error){if(error.code==='EEXIST')throw failure('另一编辑器正在同步旅行内容，请稍后重试。');throw error}
 try{await handle.writeFile(String(process.pid));return await action()}finally{await handle.close();await rm(file,{force:true})}
}
export function splitTravelPost(source){const match=source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);if(!match)throw failure('旅行文章缺少有效的 YAML 头部。');return {metadata:parse(match[1]),body:source.slice(match[0].length)}}
export async function safeTarget(root,relative){
 const file=path.resolve(root,relative);if(!file.startsWith(root+path.sep))throw failure('旅行内容路径越界。')
 let parent=file;while(!await exists(parent))parent=path.dirname(parent)
 const actual=await realpath(parent),base=await realpath(root);if(actual!==base&&!actual.startsWith(base+path.sep))throw failure('旅行内容不能指向外部链接。')
 return file
}
async function atomic(file,data){await mkdir(path.dirname(file),{recursive:true});const tmp=file+'.'+randomUUID()+'.tmp';try{await writeFile(tmp,data,{flag:'wx'});await rename(tmp,file)}finally{await rm(tmp,{force:true})}}
function tripDate(text){const m=String(text).match(/(20\d{2})[.,，\-/年](\d{1,2})[.\-/月](\d{1,2})/);if(m){const date=`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;if(!isNaN(Date.parse(date)))return date}return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date())}
// Only explicit album identities are managed. A blog's category alone never creates an album entry.
export async function syncTravel(root,publishDirectory,model,options={}){
 if(await exists(path.join(root,'src/data/photography.json')))throw failure('Merged photography must use the canonical source editor.')
 return withTravelLock(root,()=>syncTravelUnlocked(root,publishDirectory,model,options))
}
async function syncTravelUnlocked(root,publishDirectory,model,{assetDirectory=path.join(statePath(root),'assets'),afterSync=async()=>{},now=new Date()}={}){
  const manifestFile=await safeTarget(root,'tools/photo-editor/state/travel-sync.json')
  const old=await exists(manifestFile)?JSON.parse(await readFile(manifestFile,'utf8')):{version:1,entries:{}}
  const next={version:1,entries:{}},plan=new Map(),album=path.join(publishDirectory,'zz')
  async function asset(src){
   if(!/^images\/[\p{L}\p{N}._/ -]+\.(?:jpe?g|png|webp|avif)$/iu.test(src)||src.split('/').includes('..'))throw failure('游记图片路径无效。')
   for(const base of [assetDirectory,album]){if(!await exists(base))continue;const candidate=await safeTarget(base,src);if(await exists(candidate))return await readFile(candidate)}
   throw failure('游记图片不存在：'+src)
  }
  const ids=new Set()
  for(const d of model.destinations){
   if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(d.id)||ids.has(d.id))throw failure('目的地 ID 无效或重复。');ids.add(d.id)
   const slug=travelSlug(d.id),dir=`src/content/blogs/${slug}`
   const cover=await asset(d.cover),extension=path.extname(d.cover).toLowerCase(),coverPath=`./images/album-cover${extension}`
   const coverHash=createHash('sha256').update(cover).digest('hex')
   plan.set(await safeTarget(root,dir+'/'+coverPath),cover)
   // Parse references so code examples stay intact and reference-style images also work.
   for(const body of [d.markdown,d.markdownEn])for(const ref of albumImageReferences(body)){
    const src=decodeURIComponent(ref.url.slice(4));plan.set(await safeTarget(root,'public/content-assets/travel/'+src),await asset(src))
   }
   for(const locale of ['zh','en']){
    const key=d.id+'|'+locale,body=locale==='zh'?d.markdown:d.markdownEn
    if(locale==='en'&&!body?.trim())continue
    const file=await safeTarget(root,dir+`/index${locale==='en'?'-en':''}.md`)
    if(await exists(file.replace(/\.md$/,'.mdx')))throw failure('旅行同步目录已有 MDX，请先处理冲突：'+slug)
    const current=await exists(file)?splitTravelPost(await readFile(file,'utf8')):null
    if(current&&current.metadata.albumDestination!==d.id)throw failure('旅行同步目录被独立文章占用，未覆盖：'+slug)
    const managed={title:(locale==='en'?d.nameEn||d.nameZh:d.nameZh).slice(0,60),description:((locale==='en'?d.dateEn||d.dateZh:d.dateZh)||(locale==='en'?'Dates to be added':'行程时间待补充')).slice(0,160),publishDate:tripDate(d.dateZh),heroImage:{src:coverPath,alt:d.nameZh},comment:!!d.comments}
    const fingerprint=hash(JSON.stringify({managed,body:body||'',coverHash}))
    const previous=old.entries[key]
    const metadata={...managed,tags:['Travel'],draft:!body?.trim(),...current?.metadata,category:'travel',albumDestination:d.id,language:locale,comment:!!d.comments}
    // Keep the blog editor's custom title, description, dates and cover on later album saves.
    for(const [field,value]of Object.entries(managed))if(!current||JSON.stringify(current.metadata[field])===JSON.stringify(previous?.managed?.[field]))metadata[field]=value
    metadata.tags=['Travel',...(metadata.tags||[]).filter(t=>String(t).toLowerCase()!=='travel')]
    const changed=!current||previous?.fingerprint!==fingerprint
    const syncedBody=blogMarkdown(body)
    const sourceChanged=!current||(previous?previous.fingerprint!==fingerprint:current.body.trim()!==(syncedBody.trim()||'游记整理中。'))
    if(sourceChanged||!metadata.updatedDate)metadata.updatedDate=new Date(Math.max(new Date(now).getTime(),new Date(metadata.publishDate).getTime(),new Date(metadata.updatedDate||0).getTime())).toISOString()
    next.entries[key]={file:path.relative(root,file),fingerprint,managed}
    const blogBody=syncedBody
    const text=`---\n${stringify(metadata).trimEnd()}\n---\n\n${blogBody.trim()?blogBody.replace(/^\n+/,''):'游记整理中。\n'}`
    if(changed||!current.metadata.updatedDate)plan.set(file,text)
   }
  }
  // Withdrawal hides the blog copy without deleting source, assets or any comments.
  for(const [key,entry]of Object.entries(old.entries))if(!next.entries[key]){
   const file=await safeTarget(root,entry.file)
   if(await exists(file)){const current=splitTravelPost(await readFile(file,'utf8'));if(current.metadata.albumDestination===key.split('|')[0]){current.metadata.draft=true;plan.set(file,`---\n${stringify(current.metadata).trimEnd()}\n---\n\n${current.body.replace(/^\n+/,'')}`)}}
  }
  plan.set(manifestFile,JSON.stringify(next,null,2)+'\n')
  const writes=[]
  for(const [file,data]of plan){const buffer=Buffer.isBuffer(data)?data:Buffer.from(data);const before=await exists(file)?await readFile(file):null;if(!before||!before.equals(buffer))writes.push({file,buffer,before})}
  if(!writes.length){await afterSync();return {changed:0}}
  const backup=path.join(root,'tools/content-editor/backups','travel-sync-'+Date.now()+'-'+randomUUID().slice(0,8))
  // Validate and prepare everything before touching any article.
  await mkdir(backup,{recursive:true});for(const item of writes)if(item.before)await atomic(path.join(backup,path.relative(root,item.file)),item.before)
  const applied=[]
  try{for(const item of writes){await atomic(item.file,item.buffer);applied.push(item)}await afterSync()}catch(error){for(const item of applied.reverse()){if(item.before)await atomic(item.file,item.before);else await rm(item.file,{force:true})}throw error}
  return {changed:writes.length,backup}
}
export async function syncAlbumTravel(root,publishDirectory){
 if(await exists(path.join(root,'src/data/photography.json')))return {skipped:true}
 return withTravelLock(root,async()=>{
 const html=await readFile(path.join(publishDirectory,'zz/index.html'),'utf8'),baseline=readAlbum(html)
 let model=baseline
 const draft=path.join(statePath(root),'draft.json')
 if(await exists(draft)){const saved=JSON.parse(await readFile(draft,'utf8'));if(saved.baseHash===hash(html))model=validateModel(saved.model,baseline,new Map(saved.uploaded||[]))}
 return syncTravelUnlocked(root,publishDirectory,model)
 })
}
