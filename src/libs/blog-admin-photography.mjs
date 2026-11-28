import {sitePublisherToken} from './blog-site-backend'
import {preparePhoto} from './photo-browser-upload.mjs'
import {slugValid} from './photography-model.mjs'
import {loadPhotography,planPhotography,manifestPath,journalPath} from './photography-online.mjs'
const el=(tag,cls='',text='')=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node}
const button=(text,handler,cls='')=>{const b=el('button',cls,text);b.type='button';b.addEventListener('click',handler);return b}
export function setupAdminPhotography(preview,authURL,openArticle){
 const panel=document.querySelector('#admin-photography-panel'),content=panel.querySelector('.admin-photo-content'),status=panel.querySelector('#admin-photo-status'),save=panel.querySelector('#admin-photo-save'),reload=panel.querySelector('#admin-photo-reload'),dirtyLabel=panel.querySelector('.admin-photo-dirty'),tabs=[...panel.querySelectorAll('[data-photo-tab]')]
 let model=null,revision='',dirty=false,busy=false,active='home',photoId='',destId='',uploads=new Map(),epoch=0,dragId='',previousOrder=null,previewManifest=null,previewAssets=new Map(),publishedAssets=new Map(),previewRevision=0,savedDestinations=new Set()
 const assetURL=src=>uploads.has(src)||publishedAssets.has(src)?'data:image/webp;base64,'+(uploads.get(src)||publishedAssets.get(src)).base64:'/zz/'+src.split('/').map(encodeURIComponent).join('/')
 const mark=()=>{dirty=true;refresh()}
 function refresh(){save.disabled=busy||!dirty||!model;reload.disabled=busy;dirtyLabel.textContent=busy?'正在处理…':dirty?'有未保存的修改':model?'所有修改已保存':'';dirtyLabel.dataset.dirty=String(dirty);content.disabled=busy;tabs.forEach(t=>{t.disabled=busy;t.setAttribute('aria-pressed',String(t.dataset.photoTab===active))})}
 function field(label,obj,key,{area=false,type='text'}={}){
  const wrap=el('label','admin-photo-field',label),input=el(area?'textarea':'input')
  if(area)input.rows=7;else input.type=type
  input.value=obj[key]??'';input.addEventListener('input',()=>{obj[key]=input.value;mark()});wrap.append(input);return wrap
 }
 function check(label,obj,key){const wrap=el('label','admin-photo-check'),i=el('input');i.type='checkbox';i.checked=!!obj[key];i.addEventListener('change',()=>{obj[key]=i.checked;mark()});wrap.append(i,document.createTextNode(label));return wrap}
 function pair(label,obj,key,area=false){const group=el('div','admin-photo-grid');group.append(field(label+'（中文）',obj[key],'zh',{area}),field(label+'（English）',obj[key],'en',{area}));return group}
 const grid=(...nodes)=>{const g=el('div','admin-photo-grid');g.append(...nodes);return g}
 const section=(title,...nodes)=>{const s=el('section','admin-photo-card');s.append(el('h2','',title),...nodes);return s}
 async function uploadFiles(files,purpose,onDone){
  if(busy||!files.length)return
  if(files.length+uploads.size>12){status.textContent='每次最多处理 12 张新图片，请先保存。';return}
  busy=true;refresh()
  const requestEpoch=epoch
  try{
   for(const file of files){
    status.textContent='读取 EXIF 并压缩：'+file.name
    const result=await preparePhoto(file,purpose,stage=>{status.textContent=stage+'：'+file.name})
    if(requestEpoch!==epoch)return
    uploads.set(result.upload.src,result.upload);onDone(result)
    dirty=true
    const r=result.report;status.textContent=(r.exifFound?'EXIF 已读取并锁定':'未读取到 EXIF，未伪造参数')+' · WebP '+r.width+' × '+r.height+' · '+Math.round(r.originalBytes/1024)+' → '+Math.round(r.bytes/1024)+' KB'+(r.square?' · 1:1 裁剪':'')+(r.overTarget?'（高细节图片，保留画质）':'')
   }
  }catch(e){status.textContent=e.message||'图片处理失败。'}
  finally{if(requestEpoch===epoch){busy=false;render()}}
 }
 function uploadControl(label,mode,onDone,multiple=false){const wrap=el('label','admin-photo-upload',label),input=el('input');input.type='file';input.accept='image/jpeg,image/png,image/webp,image/tiff';input.multiple=multiple;input.addEventListener('change',()=>void uploadFiles([...input.files],mode,onDone));wrap.append(input);return wrap}
 function imageField(label,obj,key,mode='cover'){
  const box=el('div','admin-photo-image'),img=el('img');img.alt=label;img.src=assetURL(obj[key]);if(mode==='portrait')img.classList.add('admin-photo-square');box.append(img)
  const controls=el('div','admin-photo-image-controls'),select=el('select')
  const choices=new Map([[obj[key],label+' · 当前图片'],...model.photos.map(p=>[p.src,p.title||p.src]),...model.destinations.map(d=>[d.cover,d.nameZh])])
  for(const src of uploads.keys())if(!choices.has(src))choices.set(src,src)
  for(const [src,title]of choices){if(!src)continue;const option=el('option','',title);option.value=src;select.append(option)}
  select.value=obj[key];select.setAttribute('aria-label',label);select.addEventListener('change',()=>{obj[key]=select.value;img.src=assetURL(obj[key]);mark()})
  const info=el('p','admin-photo-hint')
  const showExif=()=>{const x=uploads.get(obj[key])?.exif||model.assetExif?.[obj[key]]||model.photos.find(p=>p.src===obj[key]);info.textContent=x?[x.camera,x.lens,x.aperture,x.shutter,x.focal,x.iso?'ISO '+x.iso:'',x.capturedAt,x.gps?'GPS '+x.gps.latitude+', '+x.gps.longitude:''].filter(Boolean).join(' · ')||'未读取到 EXIF':'历史图片没有独立 EXIF 记录'}
  select.addEventListener('change',showExif);showExif()
  controls.append(el('strong','',label),select,uploadControl(mode==='portrait'?'上传头像（自动裁剪为 1:1）':'上传并替换',mode,r=>{obj[key]=r.photo.src}),info);box.append(controls);return box
 }
 function home(){const h=model.hero;content.append(section('首页主图',imageField('首页主图',h,'src','hero'),pair('主图标签',h,'tag'),pair('主标题',h,'heading'),pair('引言',h,'quote',true),grid(field('拍摄地点',h,'location'),field('拍摄设备',h,'gear'))))}
 function about(){const a=model.about;content.append(section('关于相册',imageField('个人照片',a,'portrait','portrait'),field('照片说明',a,'label'),pair('自我介绍',a,'intro',true)))}
 function reorderPhoto(source,target){
  if(source===target)return
  const from=model.photos.findIndex(p=>String(p.id)===source),to=model.photos.findIndex(p=>String(p.id)===target)
  if(from<0||to<0)return
  previousOrder=model.photos.map(p=>p.id)
  const [item]=model.photos.splice(from,1);model.photos.splice(to,0,item);mark();render()
 }
 function gallery(){
  const top=el('div','admin-photo-top');top.append(el('p','',model.photos.length+' 张照片'),uploadControl('上传照片（可多选）','standard',r=>{model.photos.unshift(r.photo);photoId=String(r.photo.id)},true));content.append(top)
  if(!model.photos.length){content.append(el('p','','尚无照片，请上传。'));return}
  const sortbar=el('div','admin-photo-sort'),sort=el('select')
  sort.setAttribute('aria-label','相册排序方式')
  for(const [value,label] of [['manual','自定义顺序'],['newest','拍摄时间 · 新到旧'],['oldest','拍摄时间 · 旧到新'],['title','标题 · 升序'],['reverse','反转当前顺序']]){
   const option=el('option','',label);option.value=value;sort.append(option)
  }
  const apply=button('应用排序',()=>{
   if(sort.value==='manual')return
   previousOrder=model.photos.map(p=>p.id)
   if(sort.value==='reverse')model.photos.reverse()
   else if(sort.value==='title')model.photos.sort((a,b)=>String(a.title||'').localeCompare(String(b.title||''),'zh-CN',{numeric:true}))
   else {
    const timestamp=p=>Date.parse(String(p.capturedAt||p.date||'').replace(' ','T'))
    const direction=sort.value==='newest'?-1:1
    model.photos.sort((a,b)=>{const x=timestamp(a),y=timestamp(b);return !Number.isFinite(x)?Number.isFinite(y)?1:0:!Number.isFinite(y)?-1:direction*(x-y)})
   }
   mark();render();status.textContent='已调整相册顺序，保存后生效。'
  })
  apply.disabled=true;sort.addEventListener('change',()=>{apply.disabled=sort.value==='manual'})
  const undo=button('撤销排序',()=>{
   if(!previousOrder)return
   const rank=new Map(previousOrder.map((id,i)=>[String(id),i]))
   model.photos.sort((a,b)=>(rank.get(String(a.id))??Infinity)-(rank.get(String(b.id))??Infinity));previousOrder=null;mark();render()
  });undo.disabled=!previousOrder
  sortbar.append(sort,apply,undo);content.append(sortbar,el('p','admin-photo-hint','拖拽缩略图调整顺序，手机端可使用照片编辑区的前移、后移或置顶按钮。保存后同步至前台。'))
  const selected=model.photos.find(p=>String(p.id)===photoId)||model.photos[0];photoId=String(selected.id)
  const layout=el('div','admin-photo-split'),list=el('div','admin-photo-list')
  for(const [index,p] of model.photos.entries()){
   const id=String(p.id),b=button('',()=>{photoId=id;render()},'admin-photo-list-item'),img=el('img');img.loading='lazy';img.alt='';img.draggable=false;img.src=assetURL(p.src)
   b.append(el('span','admin-photo-order',String(index+1).padStart(2,'0')),img,el('span','admin-photo-list-title',p.title||'未命名'));b.setAttribute('aria-pressed',String(id===photoId));b.draggable=true
   b.addEventListener('dragstart',e=>{dragId=id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',id);b.classList.add('is-dragging')})
   b.addEventListener('dragover',e=>{if(!dragId||dragId===id)return;e.preventDefault();e.dataTransfer.dropEffect='move';b.classList.add('is-drop-target')})
   b.addEventListener('dragleave',()=>b.classList.remove('is-drop-target'))
   b.addEventListener('drop',e=>{e.preventDefault();b.classList.remove('is-drop-target');const source=dragId;dragId='';if(source)reorderPhoto(source,id)})
   b.addEventListener('dragend',()=>{dragId='';list.querySelectorAll('.is-dragging,.is-drop-target').forEach(n=>n.classList.remove('is-dragging','is-drop-target'))})
   list.append(b)
  }
  const details=el('div','admin-photo-details'),image=el('img','admin-photo-preview');image.src=assetURL(selected.src);image.alt=selected.title||'照片预览'
  const film=el('label','admin-photo-field','照片类型'),select=el('select');for(const v of new Set(['Digital','Film',selected.film])){const o=el('option','',v==='Digital'?'数码 Digital':v==='Film'?'胶片 Film':v);o.value=v;select.append(o)}select.value=selected.film;select.addEventListener('change',()=>{selected.film=select.value;mark()});film.append(select)
  const exif=el('dl','admin-photo-exif')
  for(const [k,v]of [['相机',selected.camera],['镜头',selected.lens],['光圈',selected.aperture],['快门',selected.shutter],['焦距',selected.focal],['ISO',selected.iso],['原始拍摄时间',selected.capturedAt],['GPS',selected.gps?selected.gps.latitude+', '+selected.gps.longitude:'']]){exif.append(el('dt','',k),el('dd','',v||'—'))}
  const actions=el('div','admin-photo-row')
  const move=delta=>{const i=model.photos.indexOf(selected),j=i+delta;if(j<0||j>=model.photos.length)return;reorderPhoto(photoId,String(model.photos[j].id))}
  actions.append(button('置顶',()=>reorderPhoto(photoId,String(model.photos[0].id))),button('前移',()=>move(-1)),button('后移',()=>move(1)),button('置底',()=>reorderPhoto(photoId,String(model.photos.at(-1).id))),button('移出相册',()=>{if(!confirm('移出这张照片？目的地中的关联也将移除，图片文件不会删除。'))return;model.photos=model.photos.filter(p=>p!==selected);for(const d of model.destinations)d.photoIds=d.photoIds.filter(id=>String(id)!==photoId);photoId='';mark();render()},'admin-photo-danger'))
  details.append(section('照片编辑',image,grid(field('标题',selected,'title'),film,field('地点',selected,'location'),field('显示日期',selected,'date')),field('照片说明',selected,'desc',{area:true}),el('h3','','原始 EXIF（已锁定）'),el('p','admin-photo-hint','拍摄参数从原图读取并保存，压缩或编辑标题、说明不会改变原始 EXIF。无 EXIF 的字段显示为 —。'),exif,actions));layout.append(list,details);content.append(layout)
 }
 function destinations(){
  const top=el('div','admin-photo-top');top.append(el('p','',model.destinations.length+' 个目的地'),button('新增目的地',()=>{const id=prompt('请输入目的地 ID（小写英文、数字、连字符）');if(id===null)return;if(!slugValid(id)||model.destinations.some(d=>d.id===id)){status.textContent='目的地 ID 无效或已存在。';return}model.destinations.push({id,nameZh:'',nameEn:'',dateZh:'',dateEn:'',filter:'',cover:model.hero.src,photoIds:[],markdown:'',markdownEn:'',comments:true,draft:true});destId=id;mark();render()}));content.append(top)
  const d=model.destinations.find(d=>d.id===destId)||model.destinations[0];if(!d)return;destId=d.id
  const layout=el('div','admin-photo-split'),list=el('div','admin-photo-list')
  for(const item of model.destinations){const b=button('',()=>{destId=item.id;render()},'admin-photo-list-item'),img=el('img');img.alt='';img.src=assetURL(item.cover);b.append(img,el('span','',item.nameZh||item.id));b.setAttribute('aria-pressed',String(item.id===destId));list.append(b)}
  const details=el('div','admin-photo-details'),photoChoices=el('div','admin-photo-choices')
  for(const p of model.photos){const l=el('label','admin-photo-choice'),i=el('input'),img=el('img');i.type='checkbox';i.checked=d.photoIds.some(id=>String(id)===String(p.id));i.addEventListener('change',()=>{d.photoIds=i.checked?[...d.photoIds,p.id]:d.photoIds.filter(id=>String(id)!==String(p.id));mark()});img.src=assetURL(p.src);img.alt='';img.loading='lazy';l.append(i,img,el('span','',p.title));photoChoices.append(l)}
  const journal=section('旅行游记（与博客同步）',el('p','admin-photo-hint','正文修改将同步至同一篇旅行博客，评论与原有文章身份保持不变。'))
  const entryAction=button(savedDestinations.has(d.id)?'进入完整文章编辑器':'保存并进入文章编辑器',async()=>{
   if(dirty){if(!confirm('先保存当前相册修改，再进入文章编辑器？'))return;if(!await saveChanges())return}
   if(savedDestinations.has(d.id))openArticle(d.id)
  })
  journal.append(entryAction)
  for(const [key,label]of [['markdown','中文游记'],['markdownEn','英文游记']]){
   const f=field(label,d,key,{area:true});const ta=f.querySelector('textarea');ta.rows=13
   journal.append(f,uploadControl('上传并插入图片（WebP）','destination',r=>{const insertion='\n![](/zz/'+r.photo.src+')\n';d[key]=d[key].slice(0,ta.selectionStart)+insertion+d[key].slice(ta.selectionEnd)}))
  }
  journal.append(check('允许评论',d,'comments'),check('暂不公开（同步到博客草稿）',d,'draft'))
  const actions=el('div','admin-photo-row')
  const move=delta=>{const i=model.destinations.indexOf(d),j=i+delta;if(j<0||j>=model.destinations.length)return;[model.destinations[i],model.destinations[j]]=[model.destinations[j],model.destinations[i]];mark();render()}
  actions.append(button('前移',()=>move(-1)),button('后移',()=>move(1)),button('移除目的地',()=>{if(!confirm('移除此目的地，并将关联游记设为草稿？'))return;model.destinations=model.destinations.filter(x=>x!==d);destId='';mark();render()},'admin-photo-danger'))
  details.append(section('目的地 · '+d.id,imageField('封面',d,'cover'),grid(field('中文名称',d,'nameZh'),field('英文名称',d,'nameEn'),field('中文日期',d,'dateZh'),field('英文日期',d,'dateEn'),field('筛选关键词',d,'filter')),actions),section('关联照片',photoChoices),journal)
  layout.append(list,details);content.append(layout)
 }
 function render(){content.replaceChildren();if(model){({home,gallery,destinations,about}[active])()}refresh()}
 async function request(method='GET',payload){
  if(preview){
   const blogs=window.repoFiles?.src?.content?.blogs
   const getArticle=path=>{const m=/^src\/content\/blogs\/([^/]+)\/(index(?:-en)?\.md)$/.exec(path);return m?blogs?.[m[1]]?.[m[2]]:undefined}
   if(!previewManifest){
    const r=await fetch('/api/admin-photography.json',{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('本地相册读取失败。')
    const initial=await r.json()
    const {destinations,...rest}=initial.model
    previewManifest={...rest,destinations:destinations.map(({markdown,markdownEn,comments,draft,...d})=>d)}
    for(const [key,record] of initial.records){const [id,lang]=key.split('|'),path=journalPath(id,lang),slug='travel-'+id,name=lang==='en'?'index-en.md':'index.md';if(!getArticle(path)){blogs[slug]??={};blogs[slug][name]={path,content:'---\n'+JSON.stringify(record.metadata)+'\n---\n\n'+record.body+'\n'}}}
    for(const src of initial.assets)previewAssets.set('public/zz/'+src,'preview-asset')
   }
   const read=async path=>path===manifestPath?JSON.stringify(previewManifest):getArticle(path)?.content??null
   const before=await loadPhotography(read)
   if(method==='GET')return {model:before.model,revision:'preview-'+previewRevision}
   if(payload.revision!=='preview-'+previewRevision)throw Error('本地源稿已更新，请重新读取。')
   const exists=path=>path===manifestPath||previewAssets.has(path)||!!getArticle(path)||path.startsWith('public/zz/images/')&&!path.startsWith('public/zz/images/editor/')
   // Preview uses the same write planner, but only changes the in-memory CMS repository.
   const plan=await planPhotography(before,payload,path=>previewAssets.get(path)||'preview-asset',exists)
   for(const [path,value] of plan.writes){
    if(path===manifestPath)previewManifest=JSON.parse(value.text)
    else if(path.startsWith('public/zz/')){previewAssets.set(path,'preview-asset');if(value.base64)publishedAssets.set(path.slice('public/zz/'.length),{base64:value.base64})}
    else if(path.endsWith('.md')){const parts=path.split('/'),slug=parts.at(-2),name=parts.at(-1);blogs[slug]??={};blogs[slug][name]={path,content:value.text}}
   }
   previewRevision++
   return {model:plan.model,revision:'preview-'+previewRevision,changed:!!plan.writes.size}
  }
  const token=await sitePublisherToken();const r=await fetch(authURL.replace(/\/$/,'')+'/site/photography',{method,signal:AbortSignal.timeout(method==='PUT'?90000:45000),headers:{Authorization:'Bearer '+token,...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{})});const body=await r.json().catch(()=>({}));if(!r.ok)throw Error(body.message||'相册服务连接失败。');return body
 }
 async function load(force=false){
  if(busy)return;if(model&&!force){render();return}
  const currentEpoch=epoch;busy=true;status.textContent='正在读取相册源稿…';refresh()
  try{const data=await request();if(currentEpoch!==epoch)return;model=data.model;revision=data.revision;savedDestinations=new Set(model.destinations.map(d=>d.id));uploads.clear();previousOrder=null;dirty=false;status.textContent=preview?'本地预览：修改不会写入源码或线上。':'';render()}
  catch(e){if(currentEpoch===epoch)status.textContent=e.message||'读取失败，请重试。'}
  finally{if(currentEpoch===epoch){busy=false;refresh()}}
 }
 async function saveChanges(){if(!dirty||busy)return false;const currentEpoch=epoch;busy=true;refresh();status.textContent='正在保存相册与关联游记…';try{
  const result=await request('PUT',{model,revision,uploads:[...uploads.values()]});if(currentEpoch!==epoch)return
  model=result.model;revision=result.revision;savedDestinations=new Set(model.destinations.map(d=>d.id));uploads.clear();previousOrder=null;dirty=false;status.textContent=preview?'已保存本地预览，未写入仓库。':result.changed?'已提交相册与游记更新，请查看发布进度。':'没有需要提交的变更。';render();return true
 }catch(e){if(currentEpoch===epoch)status.textContent=e.message||'保存失败，修改仍保留。';return false}finally{if(currentEpoch===epoch){busy=false;refresh()}}}
 save.addEventListener('click',()=>void saveChanges())
 reload.addEventListener('click',()=>{if(!dirty||confirm('放弃未保存的相册修改并重新读取？'))void load(true)})
 for(const t of tabs)t.addEventListener('click',()=>{active=t.dataset.photoTab;render()})
 window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=''}})
 return {show(){panel.hidden=false;void load(!dirty)},hide(){panel.hidden=true},hasUnsaved(){return dirty||busy},reset(){epoch++;model=null;uploads.clear();dirty=false;busy=false;revision='';panel.hidden=true;content.replaceChildren();refresh()}}
}
