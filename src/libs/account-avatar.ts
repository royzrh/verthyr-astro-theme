import './account-blog'
import type {SupabaseClient,User} from '@supabase/supabase-js'
import {siteAuthClient} from './site-auth-client'
const avatars=new Map<string,string>()
const valid=(value:unknown):value is string=>typeof value==='string'&&value.length<=22000&&/^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
function draw(node:HTMLElement){const data=avatars.get(node.dataset.avatarUser||'');node.style.backgroundImage=data?`url("${data}")`:'';node.style.backgroundSize='cover';node.style.backgroundPosition='center';node.textContent=data?'':node.dataset.avatarInitial||'R'}
export function accountAvatar(userId:string|null|undefined,name:string,className=''){
 const node=document.createElement('span');node.className='roy-account-avatar '+className
 node.dataset.avatarUser=userId||'';node.dataset.avatarInitial=[...name][0]||'R';node.setAttribute('aria-hidden','true');draw(node);return node
}
function refresh(){document.querySelectorAll<HTMLElement>('[data-avatar-user]').forEach(draw)}
export async function loadAccountAvatars(api:SupabaseClient,ids:(string|null|undefined)[]){
 const unique=[...new Set(ids.filter((id):id is string=>!!id))]
 for(let i=0;i<unique.length;i+=50){
  const batch=unique.slice(i,i+50)
  try{const {data,error}=await api.from('roy_top_avatars').select('user_id,avatar_data').in('user_id',batch).abortSignal(AbortSignal.timeout(10000));if(error)continue
   for(const id of batch)avatars.delete(id)
   for(const row of data||[])if(valid(row.avatar_data))avatars.set(row.user_id,row.avatar_data)
  }catch{/* Keep initials if avatars are temporarily unavailable. */}
 }
 refresh()
}
function blobData(blob:Blob){return new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('read'));reader.readAsDataURL(blob)})}
export async function compressAccountAvatar(file:File):Promise<{data:string;bytes:number;edge:number}>{
 if(!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type)||file.size>32*1024*1024||!file.size)throw Error('format')
 const url=URL.createObjectURL(file),image=new Image();image.decoding='async'
 try{
  await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(Error('format'));image.src=url})
  const {naturalWidth:w,naturalHeight:h}=image;if(!w||!h||w*h>100000000)throw Error('dimensions')
  const side=Math.min(w,h)
  for(const edge of [192,160,128]){
   const canvas=document.createElement('canvas');canvas.width=canvas.height=Math.min(edge,side)
   const context=canvas.getContext('2d');if(!context)throw Error('canvas')
   context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high'
   context.drawImage(image,(w-side)/2,(h-side)/2,side,side,0,0,canvas.width,canvas.height)
   for(const quality of [.88,.78,.68]){
    let blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',quality))
    if(!blob||blob.type!=='image/webp')blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality))
    if(blob&&blob.size<=16384){const data=await blobData(blob);if(valid(data))return {data,bytes:blob.size,edge:canvas.width}}
   }
  }
  throw Error('size')
 }finally{URL.revokeObjectURL(url);image.src=''}
}
class AccountAvatarSettings extends HTMLElement{
 private api?:SupabaseClient
 private user:User|null=null
 private version=0
 private stop?:()=>void
 private busy=false
 private get en(){return this.dataset.en==='true'}
 private t(zh:string,en:string){return this.en?en:zh}
 private el<T extends HTMLElement>(s:string){return this.querySelector<T>(s)!}
 private status(text:string){this.el('[data-avatar-status]').textContent=text}
 async connectedCallback(){
  if(this.dataset.ready)return;this.dataset.ready='true';this.hidden=true
  this.innerHTML=`<roy-blog-settings data-en="${this.en?'true':'false'}"></roy-blog-settings><div class="roy-avatar-settings-row"><span data-avatar-preview></span><div class="roy-avatar-actions"><button type="button" data-avatar-choose>${this.t('设置头像','Set avatar')}</button><button type="button" data-avatar-remove hidden>${this.t('移除','Remove')}</button></div><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden /><span data-avatar-status role="status" aria-live="polite"></span></div>`
  this.el('[data-avatar-choose]').addEventListener('click',()=>{if(this.busy)return;this.el<HTMLInputElement>('input[type=file]').value='';this.el<HTMLInputElement>('input[type=file]').click()})
  this.el('input[type=file]').addEventListener('change',()=>void this.choose())
  this.el('[data-avatar-remove]').addEventListener('click',()=>void this.removeAvatar())
  try{
   this.api=await siteAuthClient();const {data}=await this.api.auth.getSession()
   const {data:listener}=this.api.auth.onAuthStateChange((_event,session)=>setTimeout(()=>{if(this.isConnected&&session?.user.id!==this.user?.id)void this.identity(session?.user??null)},0))
   this.stop=()=>listener.subscription.unsubscribe();await this.identity(data.session?.user??null)
  }catch{this.hidden=true}
 }
 disconnectedCallback(){this.stop?.();this.version++}
 private async identity(user:User|null){
  const version=++this.version;this.user=user;this.hidden=!user;this.status('');if(!user)return
  const {data}=await this.api!.from('roy_top_profiles').select('nickname').eq('user_id',user.id).maybeSingle()
  await loadAccountAvatars(this.api!,[user.id]);if(version!==this.version)return
  this.el('[data-avatar-preview]').replaceChildren(accountAvatar(user.id,data?.nickname||'R'))
  this.updateButtons()
 }
 private updateButtons(){
  const present=!!avatars.get(this.user?.id||'')
  this.el('[data-avatar-choose]').textContent=this.t(present?'更换头像':'设置头像',present?'Change avatar':'Set avatar')
  this.el<HTMLButtonElement>('[data-avatar-remove]').hidden=!present
  this.querySelectorAll<HTMLButtonElement>('.roy-avatar-settings-row button').forEach(b=>b.disabled=this.busy)
 }
 private changed(userId:string,data?:string){if(data)avatars.set(userId,data);else avatars.delete(userId);refresh();window.dispatchEvent(new CustomEvent('roy-avatar-changed',{detail:{userId}}));this.updateButtons()}
 private async choose(){
  const file=this.el<HTMLInputElement>('input[type=file]').files?.[0],user=this.user;if(!file||!user||this.busy)return
  this.busy=true;this.updateButtons();this.status(this.t('正在压缩…','Optimizing…'))
  try{
   const result=await compressAccountAvatar(file);if(this.user?.id!==user.id)return
   this.status(this.t('正在保存…','Saving…'))
   const {error}=await this.api!.from('roy_top_avatars').upsert({user_id:user.id,avatar_data:result.data},{onConflict:'user_id'});if(error)throw error
   if(this.user?.id!==user.id)return
   this.changed(user.id,result.data);this.status(this.t(`已保存 · ${(result.bytes/1024).toFixed(1)} KB`,`Saved · ${(result.bytes/1024).toFixed(1)} KB`))
  }catch(error){this.status((error as {code?:string}).code==='PGRST205'?this.t('头像功能尚未启用，请稍后重试。','Avatars are not enabled yet.'):this.t('无法保存头像。请使用 32 MB 内的 JPG、PNG 或 WebP 图片，再试一次。','Could not save. Use a JPG, PNG or WebP image under 32 MB and try again.'))}
  finally{this.busy=false;this.updateButtons()}
 }
 private async removeAvatar(){
  const user=this.user;if(!user||this.busy)return;this.busy=true;this.updateButtons()
  try{const {error}=await this.api!.from('roy_top_avatars').delete().eq('user_id',user.id);if(error)throw error;if(this.user?.id===user.id){this.changed(user.id);this.status(this.t('已恢复默认头像。','Default avatar restored.'))}}
  catch{this.status(this.t('暂时无法移除头像，请重试。','Could not remove avatar. Please try again.'))}finally{this.busy=false;this.updateButtons()}
 }
}
if(!customElements.get('roy-avatar-settings'))customElements.define('roy-avatar-settings',AccountAvatarSettings)
