import type {SupabaseClient,User} from '@supabase/supabase-js'
import {siteAuthClient} from './site-auth-client'
import {normalizeBlogURL} from './account-blog-url.mjs'
const blogs=new Map<string,string>()
function paintBlogWebsite(node:HTMLAnchorElement){
 const url=blogs.get(node.dataset.blogWebsite||'');node.hidden=false
 if(url){node.href=url;node.textContent=url.replace(/^https?:\/\//,'').replace(/\/$/,'');node.target='_blank';node.rel='noopener noreferrer'}
 else{node.href='#';node.textContent=node.dataset.blogPlaceholder||'绑定网址'}
}
export function accountBlogWebsite(userId:string|null|undefined,en=false){
 const node=document.createElement('a');node.className='roy-blog-website';node.dataset.blogWebsite=userId||'';node.dataset.blogPlaceholder=en?'Link website':'绑定网址';paintBlogWebsite(node);return node
}
function refreshBlogNodes(){
 document.querySelectorAll<HTMLAnchorElement>('[data-blog-website]').forEach(paintBlogWebsite)
 document.querySelectorAll<HTMLElement>('[data-blog-badge]').forEach(node=>{node.hidden=!blogs.has(node.dataset.blogBadge||'')})
 document.querySelectorAll<HTMLAnchorElement>('[data-blog-avatar]').forEach(node=>{
  const url=blogs.get(node.dataset.blogAvatar||'')
  if(url){node.href=url;node.target='_blank';node.rel='noopener noreferrer';node.setAttribute('aria-label',node.dataset.blogLabel||'Visit blog')}
  else{node.removeAttribute('href');node.removeAttribute('target');node.removeAttribute('aria-label')}
 })
}
export function accountBlogBadge(userId:string|null|undefined,en=false){
 const node=document.createElement('span');node.className='roy-blog-badge';node.dataset.blogBadge=userId||'';node.hidden=!blogs.has(userId||'');node.setAttribute('role','img');node.setAttribute('aria-label',en?'Blog linked':'已绑定博客');node.title=en?'Blog linked':'已绑定博客';return node
}
export function accountBlogAvatar(avatar:HTMLElement,userId:string|null|undefined,name:string,en=false){
 const node=document.createElement('a');node.className='roy-blog-avatar-link';node.dataset.blogAvatar=userId||'';node.dataset.blogLabel=en?`Visit ${name}’s blog`:`访问 ${name} 的博客`;node.append(avatar)
 const url=blogs.get(userId||'');if(url){node.href=url;node.target='_blank';node.rel='noopener noreferrer';node.setAttribute('aria-label',node.dataset.blogLabel)}return node
}
export async function loadAccountBlogs(api:SupabaseClient,ids:(string|null|undefined)[]){
 const unique=[...new Set(ids.filter((id):id is string=>!!id))]
 for(let i=0;i<unique.length;i+=50){
  const batch=unique.slice(i,i+50)
  try{const {data,error}=await api.from('roy_top_blogs').select('user_id,blog_url').in('user_id',batch).abortSignal(AbortSignal.timeout(10000));if(error)continue
   batch.forEach(id=>blogs.delete(id));for(const row of data||[]){const url=normalizeBlogURL(row.blog_url);if(url)blogs.set(row.user_id,url)}
  }catch{/* Existing initials and text remain usable while the service is offline. */}
 }
 refreshBlogNodes()
}
class BlogSettings extends HTMLElement{
 private api?:SupabaseClient
 private user:User|null=null
 private version=0
 private stop?:()=>void
 private busy=false
 private get en(){return this.dataset.en==='true'}
 private t(zh:string,en:string){return this.en?en:zh}
 private el<T extends HTMLElement=HTMLElement>(selector:string){return this.querySelector<T>(selector)!}
 private status(text:string){this.el('[data-blog-status]').textContent=text}
 async connectedCallback(){
  if(this.dataset.ready)return;this.dataset.ready='true';this.hidden=true
  const template=document.createElement('template')
  template.innerHTML=`<div class="roy-blog-settings-row"><button type="button" data-blog-edit></button><a data-blog-current target="_blank" rel="noopener noreferrer" hidden></a></div><form data-blog-form hidden><label class="roy-blog-input-label">${this.t('博客网址（公开）','Blog URL (public)')}<input name="blog-url" type="url" inputmode="url" autocomplete="url" maxlength="2048" placeholder="https://" /></label><p class="roy-blog-hint">${this.t('绑定后，其他人可点击你的头像访问博客。','Once linked, others can visit your blog by clicking your avatar.')}</p><div class="roy-blog-settings-row"><button type="submit">${this.t('保存网址','Save URL')}</button><button type="button" data-blog-cancel>${this.t('取消','Cancel')}</button><button type="button" data-blog-remove hidden>${this.t('解除绑定','Unlink')}</button></div></form><p data-blog-status class="roy-blog-status" role="status" aria-live="polite"></p>`
  this.replaceChildren(template.content.cloneNode(true))
  this.el('[data-blog-edit]').addEventListener('click',()=>{this.el('[data-blog-form]').hidden=false;this.el<HTMLInputElement>('[name=blog-url]').focus();this.status('')})
  this.el('[data-blog-current]').addEventListener('click',event=>{event.preventDefault();this.el<HTMLButtonElement>('[data-blog-edit]').click()})
  this.el('[data-blog-cancel]').addEventListener('click',()=>{this.el('[data-blog-form]').hidden=true;this.status('')})
  this.el('[data-blog-remove]').addEventListener('click',()=>void this.save(true))
  this.el('[data-blog-form]').addEventListener('submit',event=>{event.preventDefault();event.stopPropagation();void this.save(false)})
  try{
   this.api=await siteAuthClient();const {data}=await this.api.auth.getSession()
   const {data:listener}=this.api.auth.onAuthStateChange((_event,session)=>setTimeout(()=>{if(this.isConnected&&this.user?.id!==session?.user.id)void this.identity(session?.user??null)},0));this.stop=()=>listener.subscription.unsubscribe()
   await this.identity(data.session?.user??null)
  }catch{this.hidden=true}
 }
 disconnectedCallback(){this.stop?.();this.version++}
 private async identity(user:User|null){
  const version=++this.version;this.user=user;this.hidden=!user;this.el('[data-blog-form]').hidden=true;this.status('');if(!user)return
  await loadAccountBlogs(this.api!,[user.id]);if(version!==this.version)return;this.paint()
 }
 private paint(){
  const url=blogs.get(this.user?.id||'')||''
  this.el('[data-blog-edit]').textContent=this.t(url?'修改博客网址':'绑定网址',url?'Edit blog URL':'Link website')
  this.el('[data-blog-edit]').hidden=!!url
  const link=this.el<HTMLAnchorElement>('[data-blog-current]');link.hidden=!url;link.textContent=url;link.title=this.t('点击修改博客网址','Click to edit your blog URL');link.removeAttribute('target');if(url)link.href=url;else link.removeAttribute('href')
  this.el<HTMLInputElement>('[name=blog-url]').value=url;this.el('[data-blog-remove]').hidden=!url
  this.querySelectorAll<HTMLButtonElement>('button').forEach(button=>button.disabled=this.busy)
 }
 private async save(remove:boolean){
  const user=this.user;if(!user||this.busy)return
  const value=this.el<HTMLInputElement>('[name=blog-url]').value,url=normalizeBlogURL(value)
  if(!remove&&!url){this.status(this.t('请输入有效的 http:// 或 https:// 博客网址。','Enter a valid http:// or https:// blog URL.'));return}
  this.busy=true;this.querySelectorAll<HTMLButtonElement>('button').forEach(button=>button.disabled=true)
  try{
   const result=remove?await this.api!.from('roy_top_blogs').delete().eq('user_id',user.id):await this.api!.from('roy_top_blogs').upsert({user_id:user.id,blog_url:url},{onConflict:'user_id'})
   if(result.error)throw result.error;if(this.user?.id!==user.id)return
   if(remove)blogs.delete(user.id);else blogs.set(user.id,url)
   refreshBlogNodes();this.el('[data-blog-form]').hidden=true;this.status(this.t(remove?'已解除博客绑定。':'博客网址已绑定。',remove?'Blog unlinked.':'Blog URL linked.'))
  }catch{this.status(this.t('暂时无法保存博客网址，请稍后重试。','Could not save your blog URL. Please try again.'))}
  finally{this.busy=false;if(this.user?.id===user.id)this.paint()}
 }
}
if(!customElements.get('roy-blog-settings'))customElements.define('roy-blog-settings',BlogSettings)
