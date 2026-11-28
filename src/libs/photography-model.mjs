export const exifFields=['camera','cameraOriginal','aperture','shutter','focal','iso','lens','gps','capturedAt']
export const slugValid=id=>typeof id==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)&&!['index','assets','images'].includes(id)
export function safeImage(src){return typeof src==='string'&&src.length<500&&/^images\/[\p{L}\p{N}._/ -]+\.(?:jpe?g|png|webp|avif)$/iu.test(src)&&!src.split('/').includes('..')}
function string(value,max=10000){if(typeof value!=='string'||value.length>max||value.includes('\0'))throw Error('内容格式无效或过长。');return value}
export function validateModel(input,baseline,uploaded=new Map()){
 if(!input||input.version!==1||!Array.isArray(input.photos)||!Array.isArray(input.destinations)||input.photos.length>2000||input.destinations.length>100)throw Error('相册数据格式无效。')
 const out=structuredClone(baseline)
 for(const kind of ['hero','about']){
  const fields=kind==='hero'?['src','location','gear']:['portrait','label']
  for(const key of fields)out[kind][key]=string(input[kind]?.[key],1000)
  for(const key of kind==='hero'?['tag','heading','quote']:['intro']){out[kind][key]={zh:string(input[kind]?.[key]?.zh),en:string(input[kind]?.[key]?.en)}}
 }
 for(const src of [out.hero.src,out.about.portrait])if(!safeImage(src))throw Error('图片必须来自相册本地图片目录。')
 const originals=new Map(baseline.photos.map(p=>[String(p.id),p])),ids=new Set()
 out.photos=input.photos.map(p=>{
  if(!['string','number'].includes(typeof p.id)||!/^[-a-zA-Z0-9_]+$/.test(String(p.id))||ids.has(String(p.id)))throw Error('照片 ID 无效或重复。');ids.add(String(p.id))
  const original=originals.get(String(p.id))||uploaded.get(String(p.id));if(!original)throw Error('新增照片必须通过图片上传处理。')
  if(p.src!==original.src)throw Error('照片源文件不能直接替换，请上传新照片。')
  for(const key of exifFields)if(JSON.stringify(p[key]??'')!==JSON.stringify(original[key]??''))throw Error('已有 EXIF 信息不可修改：'+key)
  const result=structuredClone(original)
  for(const key of ['title','location','date','desc'])result[key]=string(p[key]??'',key==='desc'?20000:500)
  if(!['Digital','Film',original.film].includes(p.film))throw Error('照片类型需为数码或胶片。');result.film=p.film
  if(!safeImage(result.src))throw Error('照片地址无效。')
  return result
 })
 const destIds=new Set()
 out.destinations=input.destinations.map(d=>{
  if(!slugValid(d.id)||destIds.has(d.id))throw Error('目的地目录名需为不重复的小写英文、数字或连字符。');destIds.add(d.id)
  const result={id:d.id}
  for(const key of ['nameZh','nameEn','dateZh','dateEn','filter'])result[key]=string(d[key]||'',300)
  if(!result.nameZh.trim())throw Error('目的地名称不能为空。')
  result.cover=string(d.cover||'',500);if(!safeImage(result.cover))throw Error('请为目的地选择封面。')
  if(!Array.isArray(d.photoIds))throw Error('目的地照片列表无效。')
  const chosen=new Set(d.photoIds.map(String));result.photoIds=out.photos.filter(p=>chosen.has(String(p.id))).map(p=>p.id)
  result.markdown=string(d.markdown||'',200000);result.markdownEn=string(d.markdownEn||'',200000);result.comments=d.comments===true
  return result
 })
 return out
}
