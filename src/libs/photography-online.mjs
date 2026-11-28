import {parse,stringify} from 'yaml'
import {validateModel,safeImage,slugValid,exifFields} from './photography-model.mjs'
export const manifestPath='src/data/photography.json'
export const journalPath=(id,lang)=>'src/content/blogs/travel-'+id+'/index'+(lang==='en'?'-en':'')+'.md'
export const splitJournal=raw=>{
 const match=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw)
 if(!match)throw Error('游记源稿格式无效。')
 return {metadata:parse(match[1]),body:raw.slice(match[0].length).trim()}
}
const serialize=(metadata,body)=>'---\n'+stringify(metadata).trimEnd()+'\n---\n\n'+(body.trim()||'即将更新～')+'\n'
export async function loadPhotography(read){
 const raw=await read(manifestPath)
 if(raw===null)throw Error('相册源稿不存在。')
 const data=JSON.parse(raw),records=new Map()
 const model={...data,version:1,destinations:await Promise.all(data.destinations.map(async d=>{
  if(!slugValid(d.id))throw Error('目的地 ID 无效。')
  const dest={...d,filter:d.filter||'',markdown:'',markdownEn:'',comments:true,draft:true}
  await Promise.all(['zh','en'].map(async lang=>{
   const relative=journalPath(d.id,lang),raw=await read(relative)
   if(raw===null)return
   const record=splitJournal(raw)
   if(record.metadata?.albumDestination!==d.id)throw Error('游记关联冲突：'+d.id)
   records.set(d.id+'|'+lang,{...record,relative})
   dest[lang==='zh'?'markdown':'markdownEn']=record.body
   if(lang==='zh'){dest.comments=record.metadata.comment!==false;dest.draft=record.metadata.draft===true}
  }))
  return dest
 }))}
 return {model,records}
}
const dateOf=value=>{const m=String(value).match(/(20\d{2})[^\d]+(\d{1,2})[^\d]+(\d{1,2})/);const date=m?m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'):'';return date&&Number.isFinite(Date.parse(date))?date:new Date().toISOString().slice(0,10)}
const editorImage=/^images\/editor\/[a-f0-9-]{36}\.webp$/
export function checkUpload(upload){
 if(!upload||!editorImage.test(upload.src)||typeof upload.base64!=='string'||upload.base64.length>4*1024*1024||!/^[A-Za-z0-9+/]+={0,2}$/.test(upload.base64))throw Error('上传图片格式或大小无效。')
 const b=atob(upload.base64),v=new DataView(Uint8Array.from(b,c=>c.charCodeAt(0)).buffer)
 if(b.length<30||b.slice(0,4)!=='RIFF'||b.slice(8,12)!=='WEBP'||v.getUint32(4,true)+8!==b.length)throw Error('图片必须为有效 WebP。')
 let off=12,frames=0
 while(off+8<=b.length){const type=b.slice(off,off+4),size=v.getUint32(off+4,true);if(off+8+size>b.length)throw Error('WebP 数据无效。');if(['ANIM','ANMF','EXIF','XMP '].includes(type))throw Error('仅允许静态、去除原始元数据的 WebP。');if(type==='VP8 '||type==='VP8L')frames++;off+=8+size+(size%2)}
 if(frames!==1||off!==b.length)throw Error('WebP 数据无效。')
 return upload
}
function normalizeExif(value={}){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('EXIF 格式无效。')
 const result={}
 for(const key of exifFields){
  if(key==='gps'){const g=value.gps;if(g!=null){if(!Number.isFinite(g.latitude)||!Number.isFinite(g.longitude)||Math.abs(g.latitude)>90||Math.abs(g.longitude)>180||!(g.altitude==null||Number.isFinite(g.altitude)))throw Error('GPS 无效。');result.gps={latitude:g.latitude,longitude:g.longitude,altitude:g.altitude??null}}}
  else if(value[key]!=null){if(typeof value[key]!=='string'||value[key].length>500||value[key].includes('\0'))throw Error('EXIF 格式无效。');result[key]=value[key]}
 }
 return result
}
function newPhoto(p,uploads){
 const upload=uploads.get(p.src)
 if(!upload)throw Error('新增照片需要上传对应图片。')
 const metadata=normalizeExif(upload.exif)
 const result={id:p.id,src:p.src,category:'landscape',film:'Digital',title:'',date:'',location:'',desc:'',camera:'',aperture:'',shutter:'',focal:'',...metadata}
 // EXIF must match the immutable upload snapshot, not editable form values.
 return result
}
export async function planPhotography(before,input,assets,exists,now=new Date()){
 if(!input||!Array.isArray(input.uploads)||input.uploads.length>12)throw Error('单次最多上传 12 张图片，请分批保存。')
 const uploads=new Map()
 for(let u of input.uploads){checkUpload(u);u={...u,exif:normalizeExif(u.exif)};if(uploads.has(u.src)||await exists('public/zz/'+u.src))throw Error('图片名称冲突，请重新上传。');uploads.set(u.src,u)}
 const oldIds=new Set(before.model.photos.map(p=>String(p.id))),newPhotos=new Map()
 for(const p of input.model?.photos||[])if(!oldIds.has(String(p.id)))newPhotos.set(String(p.id),newPhoto(p,uploads))
 const next=validateModel(input.model,before.model,newPhotos)
 const oldById=new Map(before.model.destinations.map(d=>[d.id,d]))
 for(const d of next.destinations)d.draft=typeof input.model.destinations.find(x=>x.id===d.id)?.draft==='boolean'?input.model.destinations.find(x=>x.id===d.id).draft:oldById.get(d.id)?.draft??!d.markdown.trim()
 const writes=new Map(),refs=new Set([next.hero.src,next.about.portrait,...next.photos.map(p=>p.src),...next.destinations.map(d=>d.cover)])
 for(const d of next.destinations)for(const body of [d.markdown,d.markdownEn])for(const match of body.matchAll(/\/zz\/(images\/[^\s)>"']+)/g)){let src;try{src=decodeURIComponent(match[1])}catch{throw Error('游记图片地址无效。')}if(!safeImage(src))throw Error('游记图片地址无效。');refs.add(src)}
 const assetExif={...(before.model.assetExif||{})}
 for(const src of refs){if(uploads.has(src)){
   const upload=uploads.get(src)
   writes.set('public/zz/'+src,{base64:upload.base64})
   assetExif[src]=upload.exif
 }else if(!await exists('public/zz/'+src))throw Error('图片不存在：'+src)}
 if(Object.keys(assetExif).length)next.assetExif=assetExif
 for(const d of next.destinations){
  const old=oldById.get(d.id)
  for(const lang of ['zh','en']){
   const key=d.id+'|'+lang,relative=journalPath(d.id,lang),record=before.records.get(key),body=(lang==='zh'?d.markdown:d.markdownEn).trim()
   if(lang==='en'&&!body&&!record)continue
   if(!record&&(await exists(relative)||await exists(relative+'x')))throw Error('游记目录已被其他文章占用：'+d.id)
   const title=lang==='zh'?d.nameZh:d.nameEn||d.nameZh,description=(lang==='zh'?d.dateZh:d.dateEn||d.dateZh)||'Travel journal'
   const oldTitle=lang==='zh'?old?.nameZh:old?.nameEn||old?.nameZh,oldDate=lang==='zh'?old?.dateZh:old?.dateEn||old?.dateZh
   const coverChanged=!old||d.cover!==old.cover
   const changed=!record||body!==(lang==='zh'?old?.markdown:old?.markdownEn)?.trim()||title!==oldTitle||description!==oldDate||d.comments!==old?.comments||(lang==='zh'&&d.draft!==old?.draft)||coverChanged
   if(!changed)continue
   const metadata=record?{...record.metadata}:{title:title.slice(0,60),description:description.slice(0,160),publishDate:dateOf(d.dateZh),draft:!body,language:lang}
   if(!record||title!==oldTitle)metadata.title=title.slice(0,60)
   if(!record||description!==oldDate)metadata.description=description.slice(0,160)
   metadata.category='travel';metadata.albumDestination=d.id;metadata.tags=['Travel',...(metadata.tags||[]).filter(t=>String(t).toLowerCase()!=='travel')];metadata.comment=d.comments
   if(lang==='zh')metadata.draft=d.draft;else if(!body)metadata.draft=true;else if(!record)metadata.draft=false
   if(coverChanged||!metadata.heroImage){
    const cover='./images/album-cover'+d.cover.slice(d.cover.lastIndexOf('.')).toLowerCase()
    metadata.heroImage={src:cover,alt:d.nameZh}
    writes.set(relative.slice(0,relative.lastIndexOf('/')+1)+cover.slice(2), uploads.has(d.cover)?{base64:uploads.get(d.cover).base64}:{sha:await assets('public/zz/'+d.cover)})
   }
   metadata.updatedDate=new Date(Math.max(now.getTime(),Date.parse(metadata.publishDate)||0,Date.parse(metadata.updatedDate)||0)).toISOString()
   writes.set(relative,{text:serialize(metadata,body)})
  }
 }
 const ids=new Set(next.destinations.map(d=>d.id))
 for(const [key,record] of before.records)if(!ids.has(key.split('|')[0])&&record.metadata.draft!==true)writes.set(record.relative,{text:serialize({...record.metadata,draft:true},record.body)})
 const {destinations,...other}=next
 const manifest={...other,destinations:destinations.map(({markdown,markdownEn,comments,draft,...d})=>d)}
 const {destinations:oldD,...oldOther}=before.model
 const oldManifest={...oldOther,destinations:oldD.map(({markdown,markdownEn,comments,draft,...d})=>d)}
 if(JSON.stringify(manifest)!==JSON.stringify(oldManifest))writes.set(manifestPath,{text:JSON.stringify(manifest,null,2)+'\n'})
 return {model:next,writes}
}
