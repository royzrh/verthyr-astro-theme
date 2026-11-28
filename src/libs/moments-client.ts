import type {SupabaseClient, User} from '@supabase/supabase-js'
import {bodyHTML,installStyles,createComposer} from './comment-rich.mjs'
import {momentWeathers,momentColors} from './moments-style'
import {commentConfig} from './comment-config'
import {compressMomentPhoto,photoSize,validMomentPhotoPath,MOMENT_PHOTO_BUCKET} from './moment-photo.mjs'

type Moment = {photo_path?:string|null;photo_width?:number|null;photo_height?:number|null;photo_bytes?:number|null;weather?:string|null;card_color?:string|null;id:string; user_id:string|null; author_name:string; body:string; parent_id:string|null; root_id:string|null; reply_to_name:string|null; pinned:boolean; created_at:string; like_count:number; liked:boolean; reply_count:number}
type Thread = {rows:Moment[]; more:boolean; open:boolean; target:Moment; draft:string; loading:boolean}
import {siteAuthClient as client} from './site-auth-client'
import './account-auth'
import {accountBlogAvatar,accountBlogBadge,accountBlogWebsite,loadAccountBlogs} from './account-blog'
import {accountAvatar,loadAccountAvatars} from './account-avatar'
function element<K extends keyof HTMLElementTagNameMap>(tag:K, className='', text?:string) {
  const node=document.createElement(tag); node.className=className
  if (text!==undefined) node.textContent=text
  return node
}
function icon(kind:'heart'|'reply', filled=false) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  for(const [key,value] of Object.entries({width:'16',height:'16',viewBox:'0 0 24 24',fill:filled?'currentColor':'none',stroke:'currentColor','stroke-width':'1.6','aria-hidden':'true'}))svg.setAttribute(key,value)
  const path=document.createElementNS(svg.namespaceURI,'path')
  path.setAttribute('d',kind==='heart'?'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z':'M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5a9 9 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3H13a8.5 8.5 0 0 1 8 8v.5Z')
  svg.append(path);return svg
}

class Moments extends HTMLElement {
  private api?:SupabaseClient
  private readonly demo=import.meta.env.PUBLIC_ENABLE_MOMENTS!=='true'
  private demoRows:Moment[]=[]
  private demoPhotos=new Map<string,string>()
  private sampleRows(){
    return [
      {id:'sample-meadow',body:this.t('清晨的山野，空气里带着青草的气息。','A quiet morning among the hills.'),photo:'/images/meadow.svg',weather:'sunny'},
      {id:'sample-horizon',body:this.t('把一小段暮色收进今天的日记。','A little piece of twilight in today’s journal.'),photo:'/images/horizon.svg',weather:'cloudy'},
      {id:'sample-reading',body:this.t('读完一本书，写下几个新的想法。','Finished a book and wrote down a few new ideas.'),photo:'',weather:'rainy'}
    ].map((r,i)=>{if(r.photo)this.demoPhotos.set(r.id,r.photo);return {id:r.id,user_id:null,author_name:'Lin Chen',body:r.body,parent_id:null,root_id:null,reply_to_name:null,pinned:i===0,created_at:new Date(Date.UTC(2026,0,i+1,9)).toISOString(),like_count:i+2,liked:false,reply_count:0,weather:r.weather,card_color:'paper'}})
  }
  private user:User|null|undefined
  private nickname=''
  private admin=false
  private manage=false
  private canPublish=false
  private photo?:{blob:Blob;width:number;height:number;originalBytes:number}
  private photoPreviewURL=''
  private photoBusy=false
  private photoJob=0
  private version=0
  private posts:Moment[]=[]
  private composer?:ReturnType<typeof createComposer>
  private replyComposers=new Map<string,ReturnType<typeof createComposer>>()
  private replyForms=new Map<string,HTMLFormElement>()
  private threads=new Map<string,Thread>()
  private detailId=''
  private detailClosing=false
  private detailOverflow=''
  private detailOpener?:HTMLElement
  private get detail(){return this.el<HTMLDialogElement>('[data-detail-dialog]')}
  private loginOverflow=''
  private loginClosing=false
  private identityReady=false
  private pendingAction:{kind:'publish'|'reply';root?:string}|null=null
  private get loginDialog(){return this.el<HTMLDialogElement>('.moment-login')}
  private resetLogin(){
    if(!this.loginDialog?.open)return
    this.loginDialog.close();this.loginDialog.getAnimations().forEach(a=>a.cancel());this.loginDialog.classList.remove('is-closing')
    document.documentElement.style.overflow=this.loginOverflow;this.loginClosing=false
  }
  private requestLogin(action:{kind:'publish'|'reply';root?:string}|null=null){
    this.pendingAction=action
    if(this.loginDialog.open||this.loginClosing)return
    this.resetDetail();this.loginOverflow=document.documentElement.style.overflow;document.documentElement.style.overflow='hidden'
    this.el('[data-auth]').hidden=false;this.loginDialog.showModal();this.animateOpen(this.loginDialog)
  }
  private async closeLogin(){
    if(!this.loginDialog.open||this.loginClosing)return
    this.loginClosing=true;await this.animateClose(this.loginDialog)
    if(!this.loginDialog.open)return
    this.pendingAction=null;this.resetLogin();this.el('[data-compose-open]').focus()
  }
  private finishLogin(){
    if(!this.user||!this.identityReady||!this.querySelector<HTMLElement>('roy-account-auth')?.hidden)return
    this.resetLogin();const action=this.pendingAction;this.pendingAction=null
    if(action?.kind==='publish')this.openPublish()
    if(action?.kind==='reply'){const post=this.posts.find(row=>row.id===action.root);if(post)void this.openThread(post,post)}
  }
  private publishOverflow=''
  private publishClosing=false
  private get publishDialog(){return this.el<HTMLDialogElement>('.moment-publish')}
  private animateOpen(dialog:HTMLDialogElement){
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
    dialog.style.willChange='opacity, transform'
    const animation=dialog.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{duration:240,easing:'cubic-bezier(.2,.65,.3,1)'})
    void animation.finished.catch(()=>{}).then(()=>dialog.style.removeProperty('will-change'))
  }
  private async animateClose(dialog:HTMLDialogElement){
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const current=getComputedStyle(dialog),from={opacity:current.opacity,transform:current.transform}
      dialog.getAnimations().filter(animation=>animation.effect instanceof KeyframeEffect&&animation.effect.target===dialog).forEach(animation=>animation.cancel())
      dialog.classList.add('is-closing');dialog.style.willChange='opacity, transform'
      const animation=dialog.animate([from,{opacity:0,transform:'translateY(6px)'}],{duration:180,easing:'cubic-bezier(.4,0,.7,.3)',fill:'forwards'})
      // Backgrounded or paused browser animations must never trap the open dialog.
      await new Promise<void>(resolve=>{const timer=setTimeout(resolve,240);animation.finished.catch(()=>{}).then(()=>{clearTimeout(timer);resolve()})})
      dialog.style.removeProperty('will-change')
    }
  }
  private resetPublish(){
    if(!this.publishDialog?.open)return
    this.publishDialog.close();this.publishDialog.getAnimations().forEach(a=>a.cancel());this.publishDialog.classList.remove('is-closing')
    document.documentElement.style.overflow=this.publishOverflow;this.publishClosing=false
  }
  private openPublish(){
    if(!this.user){this.requestLogin({kind:'publish'});return}
    if(!this.canPublish)return
    if(this.publishClosing||this.detail.open||this.publishDialog.open)return
    this.publishOverflow=document.documentElement.style.overflow;document.documentElement.style.overflow='hidden'
    this.publishDialog.showModal();this.animateOpen(this.publishDialog)
    if(this.nickname)this.composer?.focus();else this.el<HTMLInputElement>('[name=nickname]').focus()
  }
  private async closePublish(){
    if(!this.publishDialog.open||this.publishClosing)return
    const version=this.version;this.publishClosing=true;await this.animateClose(this.publishDialog)
    if(this.version!==version||!this.publishDialog.open)return
    this.resetPublish();this.el('[data-compose-open]').focus()
  }
  private feeding=false
  private more=false
  private poll?:ReturnType<typeof setInterval>
  private unsubscribe?:()=>void
  private authObserver?:MutationObserver
  private get en(){return this.dataset.en==='true'}
  private get titleButton(){return this.ownerDocument.querySelector<HTMLButtonElement>('[data-moments-title]')}
  private t(zh:string,en:string){return this.en?en:zh}
  private el<T extends HTMLElement>(selector:string){return this.querySelector<T>(selector)!}
  private status(text='',error=false){for(const node of this.querySelectorAll<HTMLElement>('[data-status],[data-compose-status]')){node.textContent=text;node.hidden=!text;node.classList.toggle('text-red-600',error)}}
  private failure(error:unknown){
    const code=(error as {code?:string})?.code
    if(code==='P0001')return this.t('发布较频繁，请稍等几秒再试。','Please wait a few seconds before posting again.')
    if(code==='P0002')return this.t('这条内容已不可用，请刷新。','This post is no longer available. Please refresh.')
    if(code==='42501')return this.t('请先登录，或确认账号拥有此操作权限。','Sign in or check your permission for this action.')
    if(code==='23514')return this.t('请先设置昵称，并填写 1–4000 字内容。','Set your nickname and enter 1–4000 characters.')
    if(code==='23505')return this.t('昵称已设置，请刷新页面。','Your nickname is already set. Please refresh.')
    if(code==='otp_expired')return this.t('验证码无效或已过期，请重新获取。','The code is invalid or expired. Request another one.')
    if(code==='over_email_send_rate_limit'||code==='over_request_rate_limit')return this.t('验证码发送频繁，请稍后再试。','Too many requests. Please try again later.')
    if(code==='PGRST202')return this.t('Moments数据服务需要更新，暂时无法完成发布。','The Moments data service needs an update before posting.')
    return this.t('暂时无法完成操作，请重试。','Could not complete the request. Please try again.')
  }
  private async rpc<T>(name:string,args:Record<string,unknown>={}):Promise<T>{
    if(this.demo){
      const target=this.demoRows.find(r=>r.id===args.target_id)
      if(name==='roy_moments_replies')return this.demoRows.filter(r=>r.root_id===args.post_id) as T
      if(name==='roy_moment_like'&&target){target.liked=!!args.value;target.like_count=Math.max(0,target.like_count+(target.liked?1:-1));return {count:target.like_count,liked:target.liked} as T}
      if(name==='roy_moment_publish'&&this.user){const parent=this.demoRows.find(r=>r.id===args.parent);if(parent){this.demoRows.push({id:crypto.randomUUID(),user_id:this.user.id,author_name:this.nickname,body:String(args.content),parent_id:parent.id,root_id:parent.root_id||parent.id,reply_to_name:parent.author_name,pinned:false,created_at:new Date().toISOString(),like_count:0,liked:false,reply_count:0});return null as T}}
      if(name==='roy_moment_manage'&&target&&target.user_id===this.user?.id&&args.action==='delete'){this.demoRows=this.demoRows.filter(r=>r.id!==target.id);return null as T}
      throw Error('Demo operation unavailable')
    }
    const {data,error}=await this.api!.rpc(name,args);if(error)throw error;return data as T
  }
  private button(text:string,handler:()=>void|Promise<void>,className='moment-action'){
    const button=element('button',className,text);button.type='button'
    button.addEventListener('click',()=>{void handler()});return button
  }
  async connectedCallback(){
    if(this.dataset.ready)return;this.dataset.ready='true'
    if(location.protocol==='file:'){this.status(this.t('请通过网站地址打开Moments。','Open Moments through the website address.'));return}
    if(this.demo){this.demoRows=this.sampleRows();this.bind();this.user=null;this.identityReady=true;this.el('[data-compose-open]').hidden=false;await this.loadPosts(true)
      if(commentConfig.configured)try{this.api=await client();const {data:listener}=this.api.auth.onAuthStateChange((_event,session)=>setTimeout(()=>{if(this.isConnected)void this.identity(session?.user??null)},0));this.unsubscribe=()=>listener.subscription.unsubscribe();const {data}=await this.api.auth.getSession();await this.identity(data.session?.user??null)}catch{}
      return
    }
    if(!commentConfig.configured){this.status(this.t('Moments暂未开放。','Moments is not available yet.'));return}
    this.bind()
    try{
      this.api=await client()
      const {data,error}=await this.api.auth.getSession();if(error)throw error
      const {data:listener}=this.api.auth.onAuthStateChange((_event,session)=>{
        setTimeout(()=>{if(this.isConnected&&this.user?.id!==session?.user?.id)void this.identity(session?.user??null)},0)
      })
      this.unsubscribe=()=>listener.subscription.unsubscribe()
      await this.identity(data.session?.user??null)
      this.poll=setInterval(()=>{if(!document.hidden&&!this.hasReplyDraft())void this.loadPosts(true,true)},45000)
    }catch(error){console.warn('Moments initialization:',error instanceof Error?error.message:String(error));this.status(this.failure(error),true)}
  }
  disconnectedCallback(){this.clearPhoto();this.resetLogin();this.resetPublish();this.resetDetail();this.composer?.destroy();this.clearReplyComposers();this.unsubscribe?.();this.authObserver?.disconnect();clearInterval(this.poll);this.version++}
  private clearReplyComposers(){for(const composer of this.replyComposers.values())composer.destroy();this.replyComposers.clear();this.replyForms.clear()}
  private resetDetail(){
    if(!this.detail?.open)return
    this.detail.close();this.detail.getAnimations().forEach(a=>a.cancel());this.detail.classList.remove('is-closing')
    document.documentElement.style.overflow=this.detailOverflow;this.detailId='';this.detailClosing=false
  }
  private async closeDetail(){
    if(!this.detail.open||this.detailClosing)return
    const version=this.version,closingId=this.detailId
    this.detailClosing=true;this.captureDrafts()
    await this.animateClose(this.detail)
    if(!this.detail.open||this.version!==version||this.detailId!==closingId)return
    const id=this.detailId;this.resetDetail()
    // Preserve decoded images, masonry positions and the original focus target.
    this.querySelector<HTMLButtonElement>(`[data-id="${id}"] .moment-cover`)?.focus({preventScroll:true})
  }
  private showDetail(post:Moment,opener?:HTMLElement){
    if(this.detailClosing)return
    this.detailId=post.id;this.detailOpener=opener
    this.detail.classList.toggle('has-photo',!!this.photoSource(post))
    this.el('#moment-detail-title').textContent=this.t(`“${post.author_name}”的这一刻`,`${post.author_name}’s moment`)
    const article=this.card(post,post,false,true),thread=element('section','moment-thread');thread.dataset.thread=post.id
    thread.hidden=!this.threads.get(post.id)?.open;(article.querySelector('.moment-detail-copy')||article).append(thread);this.el('[data-detail-content]').replaceChildren(article)
    if(!thread.hidden)this.renderThread(post)
    const cover=opener?.querySelector<HTMLImageElement>('img'),photo=article.querySelector<HTMLImageElement>('.moment-detail-photo img')
    if(cover?.naturalWidth&&cover.naturalHeight&&photo){photo.width=cover.naturalWidth;photo.height=cover.naturalHeight;article.style.setProperty('--moment-image-ratio',String(cover.naturalWidth/cover.naturalHeight))}
    if(!this.detail.open){
      this.detailOverflow=document.documentElement.style.overflow;document.documentElement.style.overflow='hidden';this.detail.showModal()
      this.el('[data-detail-content]').scrollTop=0
      this.animateOpen(this.detail)
    }
  }
  private bind(){
    this.el('[data-app]').hidden=false
    this.el('[data-login-close]').addEventListener('click',()=>{void this.closeLogin()})
    this.loginDialog.addEventListener('cancel',event=>{event.preventDefault();void this.closeLogin()})
    this.loginDialog.addEventListener('click',event=>{if(event.target===this.loginDialog){const r=this.loginDialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)void this.closeLogin()}})
    this.addEventListener('roy-auth-complete',()=>this.finishLogin())
    this.el('[data-compose-open]').addEventListener('click',()=>this.openPublish())
    this.el('[data-compose-close]').addEventListener('click',()=>{void this.closePublish()})
    this.publishDialog.addEventListener('cancel',event=>{event.preventDefault();void this.closePublish()})
    this.publishDialog.addEventListener('click',event=>{if(event.target===this.publishDialog){const r=this.publishDialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)void this.closePublish()}})
    this.el('[data-detail-close]').addEventListener('click',()=>{void this.closeDetail()})
    this.detail.addEventListener('cancel',event=>{event.preventDefault();void this.closeDetail()})
    this.detail.addEventListener('click',event=>{if(event.target===this.detail){const r=this.detail.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)void this.closeDetail()}})
    this.composer=createComposer(this.el<HTMLTextAreaElement>('#moment-body'),{en:this.en,limit:4000})
    this.el('[data-photo-choose]').addEventListener('click',()=>this.el<HTMLInputElement>('[data-photo-input]').click())
    this.el('[data-photo-remove]').addEventListener('click',()=>this.clearPhoto())
    this.el<HTMLInputElement>('[data-photo-input]').addEventListener('change',event=>{
      const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';if(file)void this.choosePhoto(file)
    })
    const footer=this.el('[data-compose] .roy-rich-footer')
    footer.before(this.el('.moment-options'))
    const photoTool=element('div','moment-photo-tool')
    photoTool.append(this.el('[data-photo-choose]'),this.el('[data-weather-toggle]'))
    footer.prepend(photoTool)
    const photoPicker=this.el('.moment-photo-picker')
    photoPicker.hidden=true
    this.el('[data-compose] .roy-rich-editor').after(photoPicker)
    for(const type of ['weather','color']){
      const toggle=this.el<HTMLButtonElement>(`[data-${type}-toggle]`),picker=this.el(`#moment-${type}-picker`)
      toggle.addEventListener('click',()=>{const opening=picker.hidden;for(const other of ['weather','color']){this.el(`#moment-${other}-picker`).hidden=true;this.el(`[data-${other}-toggle]`).setAttribute('aria-expanded','false')}picker.hidden=!opening;toggle.setAttribute('aria-expanded',String(opening))})
      picker.addEventListener('change',()=>{this.syncStyleChoices();picker.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.focus()})
    }
    this.el<HTMLFormElement>('[data-profile]').addEventListener('submit',event=>{event.preventDefault();void this.saveProfile()})
    this.el<HTMLFormElement>('[data-compose]').addEventListener('submit',event=>{event.preventDefault();void this.publish()})
    this.el('[data-logout]').addEventListener('click',()=>{void this.logout()})
    this.titleButton?.addEventListener('click',()=>{void this.loadPosts(true)})
    this.el('[data-more]').addEventListener('click',()=>{void this.loadPosts(false)})
    this.el('[data-manage]').addEventListener('click',()=>{
      if(!this.admin)return
      this.captureDrafts();this.manage=!this.manage
      this.el('[data-manage]').setAttribute('aria-pressed',String(this.manage))
      this.el('[data-manage]').textContent=this.manage?this.t('退出管理','Leave management mode'):this.t('管理记录','Manage entries')
      this.renderFeed()
    })
    this.el<HTMLTextAreaElement>('#moment-body').addEventListener('input',()=>{
      this.el('[data-length]').textContent=`${this.el<HTMLTextAreaElement>('#moment-body').value.length} / 4000`
    })
  }
  private syncStyleChoices(){
    const weather=momentWeathers.find(w=>w.value===this.querySelector<HTMLInputElement>('[name=moment-weather]:checked')?.value)
    const color=momentColors.find(c=>c.value===this.querySelector<HTMLInputElement>('[name=moment-color]:checked')?.value)||momentColors[0]
    this.el('[data-weather-selected]').textContent=weather?(this.en?weather.en:weather.zh):this.t('不标注','None')
    const weatherTool=this.el('[data-weather-toggle]'),weatherLabel=this.t('天气','Weather')+' · '+this.el('[data-weather-selected]').textContent
    weatherTool.title=weatherLabel;weatherTool.setAttribute('aria-label',weatherLabel);weatherTool.classList.toggle('has-weather',!!weather)
    weatherTool.querySelector('path')?.setAttribute('d',(weather||momentWeathers.find(w=>w.value==='cloudy'))!.path)
    this.el('[data-color-selected]').textContent=this.en?color.en:color.zh
    this.el('[data-color-selected-dot]').style.setProperty('--swatch',color.swatch)
  }
  private resetStyleChoices(){
    this.el<HTMLInputElement>('[name=moment-weather][value=""]').checked=true
    this.el<HTMLInputElement>('[name=moment-color][value=paper]').checked=true
    this.syncStyleChoices()
    for(const type of ['weather','color']){this.el(`#moment-${type}-picker`).hidden=true;this.el(`[data-${type}-toggle]`).setAttribute('aria-expanded','false')}
  }
  private async identity(user:User|null){
    if(this.demo){this.user=user;this.nickname='';this.canPublish=!!user;this.admin=false;this.identityReady=true;this.el('[data-compose-open]').hidden=false
      if(user&&this.api){const {data}=await this.api.from('roy_top_profiles').select('nickname').eq('user_id',user.id).maybeSingle();this.nickname=data?.nickname||''}
      this.el('[data-identity]').textContent=this.nickname||this.t('请先设置昵称','Set your nickname first');this.el('[data-profile]').hidden=!!this.nickname;this.el<HTMLFieldSetElement>('[data-compose] fieldset').disabled=!this.nickname;this.el('[data-manage]').hidden=true;this.finishLogin();await this.loadPosts(true);return
    }
    this.resetStyleChoices()
    this.identityReady=false;this.resetPublish();this.resetDetail();const version=++this.version;this.composer?.clear();this.clearReplyComposers();this.user=user;this.nickname='';this.admin=false;this.canPublish=false;this.el('[data-compose-open]').hidden=true;this.clearPhoto();this.manage=false;this.posts=[];this.threads.clear();this.feeding=false
    this.el('[data-feed]').replaceChildren();this.el('[data-app]').hidden=false
    if(this.titleButton){this.titleButton.disabled=true;this.titleButton.setAttribute('aria-busy','false')}
    this.el('[data-manage]').hidden=true;this.el('[data-manage]').setAttribute('aria-pressed','false');this.el('[data-manage]').textContent=this.t('管理记录','Manage entries')
    this.el<HTMLFieldSetElement>('[data-compose] fieldset').disabled=true
    const account=this.querySelector<HTMLElement>('roy-account-auth')
    if(account&&!account.hasAttribute('data-observed')){account.setAttribute('data-observed','true');this.authObserver=new MutationObserver(()=>this.finishLogin());this.authObserver.observe(account,{attributes:true,attributeFilter:['hidden']})}
    if(!user){this.identityReady=true;this.el<HTMLTextAreaElement>('#moment-body').value='';this.el('[data-length]').textContent='0 / 4000';await this.loadPosts(true);return}
    this.status(this.t('正在加载Moments…','Loading moments…'))
    try{
      const [profile,admin,permission]=await Promise.all([
        this.api!.from('roy_top_profiles').select('nickname').eq('user_id',user.id).maybeSingle(),
        this.api!.rpc('roy_site_is_admin'),
        this.api!.rpc('roy_moments_can_publish'),
      ])
      if(version!==this.version)return
      if(profile.error)throw profile.error;if(admin.error)throw admin.error
      this.nickname=profile.data?.nickname??'';this.admin=admin.data===true
      this.canPublish=!permission.error&&permission.data===true;this.el('[data-compose-open]').hidden=!this.canPublish
      this.el('[data-identity]').textContent=this.nickname||this.t('请先设置昵称','Set your nickname first')
      this.querySelector('[data-composer-website]')?.remove()
      const website=accountBlogWebsite(this.user?.id,this.en);website.dataset.composerWebsite='';website.className='moment-composer-website';website.title=this.t('点击修改博客网址','Click to edit your blog URL');website.addEventListener('click',event=>{event.preventDefault();const settings=this.querySelector<HTMLDetailsElement>('.moment-account-settings');if(settings)settings.open=true;this.querySelector<HTMLButtonElement>('roy-blog-settings [data-blog-edit]')?.click()});this.el('[data-identity]').after(website)
      this.el('[data-profile]').hidden=!!this.nickname
      this.el<HTMLFieldSetElement>('[data-compose] fieldset').disabled=!this.nickname||!this.canPublish
      const manage=this.el('[data-manage]');manage.hidden=!this.admin
      // Administrators without publishing permission still retain moderation access.
      if(this.admin&&!this.canPublish)this.el('[data-app] section').append(manage);else this.el('.moment-account-settings').append(manage)
      this.identityReady=true;this.el('[data-app]').hidden=false;await this.loadPosts(true);this.finishLogin()
    }catch(error){if(version===this.version)this.status(this.failure(error),true)}
  }
  private async saveProfile(){
    const form=this.el<HTMLFormElement>('[data-profile]');const button=form.querySelector<HTMLButtonElement>('button')!;button.disabled=true
    try{
      const nickname=this.el<HTMLInputElement>('[name=nickname]').value.trim()
      if(!nickname)return
      const {error}=await this.api!.from('roy_top_profiles').insert({user_id:this.user!.id,nickname});if(error)throw error
      await this.identity(this.user!);this.openPublish()
    }catch(error){this.status(this.failure(error),true)}finally{button.disabled=false}
  }
  private async logout(){
    const {error}=await this.api!.auth.signOut({scope:'local'});if(error){this.status(this.failure(error),true);return}
    await this.identity(null)
  }
  private clearPhoto(){
    this.photoJob++;this.photoBusy=false;this.photo=undefined
    if(this.photoPreviewURL)URL.revokeObjectURL(this.photoPreviewURL);this.photoPreviewURL=''
    this.el('[data-photo-draft]').hidden=true;this.el('[data-photo-choose]').hidden=false;this.el('.moment-photo-picker').hidden=true
    this.el<HTMLButtonElement>('[data-photo-choose]').disabled=false
    this.el('[data-photo-status]').hidden=true;this.el<HTMLImageElement>('[data-photo-preview]').removeAttribute('src')
  }
  private async choosePhoto(file:File){
    const job=++this.photoJob;this.photoBusy=true
    this.el('.moment-photo-picker').hidden=false
    const status=this.el('[data-photo-status]');status.hidden=false;status.textContent=this.t('正在压缩照片…','Compressing photograph…')
    this.el<HTMLButtonElement>('[data-photo-choose]').disabled=true
    try{
      const result=await compressMomentPhoto(file) as {blob:Blob;width:number;height:number;originalBytes:number}
      if(job!==this.photoJob)return
      if(this.photoPreviewURL)URL.revokeObjectURL(this.photoPreviewURL)
      this.photo=result;this.photoPreviewURL=URL.createObjectURL(result.blob)
      this.el<HTMLImageElement>('[data-photo-preview]').src=this.photoPreviewURL
      this.el('[data-photo-info]').textContent=`${photoSize(result.originalBytes)} → ${photoSize(result.blob.size)} · WebP · ${result.width} × ${result.height}`
      this.el('[data-photo-draft]').hidden=false;this.el('[data-photo-choose]').hidden=true
      status.textContent=this.t('压缩完成，发布时只上传处理后的照片。','Ready. Only the compressed photograph will be uploaded when you post.')
    }catch(error){
      if(job===this.photoJob){
        const reason=(error as Error)?.message
        const messages:Record<string,[string,string]>={
          'photo-file-size':['这张照片超过32MB，请先导出较小的版本。','This photo exceeds 32 MB. Export a smaller copy first.'],
          'photo-decode':['浏览器无法读取这张照片，请尝试导出为JPEG或PNG后再添加。','This browser cannot read the photo. Export it as JPEG or PNG and try again.'],
          'photo-dimensions':['这张照片的像素过大，请先缩小尺寸。','The photo has too many pixels. Resize it before adding it.'],
          'photo-webp':['照片压缩组件未能加载，请刷新页面后重试。','The photo compressor could not load. Refresh this page and try again.'],
          'photo-size':['照片暂时无法压缩到256KB以内，请缩小尺寸后重试。','The photo could not be compressed under 256 KB. Resize it and try again.'],
        }
        const message=messages[reason]||['无法读取这张图片，请选择JPEG、PNG、WebP或AVIF；HEIC需浏览器支持。','Choose a JPEG, PNG, WebP or AVIF image. HEIC requires browser support.']
        status.textContent=this.t(...message)
      }
    }
    finally{if(job===this.photoJob){this.photoBusy=false;this.el<HTMLButtonElement>('[data-photo-choose]').disabled=false}}
  }
  private async publish(){
    if(!this.canPublish||!this.user)return
    const input=this.el<HTMLTextAreaElement>('#moment-body'),body=input.value.trim()
    if(!body){this.status(this.t('请为这条记录填写一点文字。','Please add a few words to your entry.'),true);return}
    if(this.demo){if(!this.nickname)return;const id=crypto.randomUUID();if(this.photo)this.demoPhotos.set(id,URL.createObjectURL(this.photo.blob));this.demoRows.unshift({id,user_id:this.user.id,author_name:this.nickname,body:this.composer?.value()||body,parent_id:null,root_id:null,reply_to_name:null,pinned:false,created_at:new Date().toISOString(),like_count:0,liked:false,reply_count:0,weather:this.querySelector<HTMLInputElement>('[name=moment-weather]:checked')?.value||null});this.composer?.clear();input.value='';this.clearPhoto();await this.closePublish();await this.loadPosts(true);return}
    if(this.photoBusy||this.composer?.busy){this.status(this.t('照片正在处理，请稍等。','Please wait for image processing.'),true);return}
    const version=this.version,user=this.user,photo=this.photo
    const fieldset=this.el<HTMLFieldSetElement>('[data-compose] fieldset');fieldset.disabled=true
    let uploaded=''
    try{
      if(photo){
        this.status(this.t('正在上传压缩后的照片…','Uploading the compressed photograph…'))
        const path=`${user.id}/${crypto.randomUUID()}.webp`
        const {error}=await this.api!.storage.from(MOMENT_PHOTO_BUCKET).upload(path,photo.blob,{contentType:'image/webp',cacheControl:'31536000',upsert:false})
        if(error)throw error;uploaded=path
      }
      if(version!==this.version)return
      await this.rpc('roy_moment_publish_entry',{p_content:this.composer?this.composer.value():body,p_photo_path:uploaded||null,p_width:photo?.width??null,p_height:photo?.height??null,p_bytes:photo?.blob.size??null,p_weather:this.querySelector<HTMLInputElement>('[name=moment-weather]:checked')?.value||null})
      if(version!==this.version)return
      input.value='';this.composer?.clear();this.clearPhoto();this.resetStyleChoices();this.el('[data-length]').textContent='0 / 4000';await this.closePublish();await this.loadPosts(true)
    }catch(error){
      // Only clean up a confirmed database rejection; a lost success response may have committed.
      const code=(error as {code?:string})?.code
      if(uploaded&&code&&/^(22|23|42|P000|PGRST202)/.test(code))await this.api!.storage.from(MOMENT_PHOTO_BUCKET).remove([uploaded]).catch(()=>{})
      if(version===this.version)this.status(this.failure(error),true)
    }finally{if(version===this.version)fieldset.disabled=!this.nickname||!this.canPublish}
  }
  private photoSource(row:Moment){
    if(this.demo)return this.demoPhotos.get(row.id)||''
    return validMomentPhotoPath(row.photo_path)&&this.api?this.api.storage.from(MOMENT_PHOTO_BUCKET).getPublicUrl(row.photo_path!).data.publicUrl:''
  }
  private coverCard(row:Moment){
    const article=element('article','moment-card moment-photo-card');article.dataset.id=row.id
    const read=this.button('',()=>this.showDetail(row,read),'moment-cover')
    read.setAttribute('aria-haspopup','dialog');read.setAttribute('aria-label',this.t('展开这条图文记录','Open this journal entry'))
    const source=this.photoSource(row),body=element('div');body.innerHTML=bodyHTML(row.body)
    const text=(body.textContent||'').trim(),title=text.split(/\n/).find(line=>line.trim())||this.t('这一刻','A moment')
    if(source){
      const image=element('img','moment-cover-image');image.src=source;image.alt=title.slice(0,120);image.loading='lazy';image.decoding='async'
      if(row.photo_width&&row.photo_height){image.width=row.photo_width;image.height=row.photo_height}
      image.addEventListener('error',()=>{read.classList.add('photo-unavailable');image.hidden=true;read.prepend(element('span','moment-photo-unavailable',this.t('照片暂时无法显示','Photo temporarily unavailable')))},{once:true})
      read.append(image)
    }else{read.classList.add('moment-text-cover');read.append(element('span','moment-text-excerpt',this.t('文字记录','Text entry')))}
    article.append(read)
    if(row.pinned)article.append(element('span','moment-photo-pin',this.t('置顶','Pinned')))
    return article
  }
  private hasReplyDraft(){return [...this.replyForms].some(([id,form])=>form.contains(this.ownerDocument.activeElement)||!!this.replyComposers.get(id)?.busy||!!form.querySelector('textarea')?.value.trim())}
  private captureDrafts(){for(const [id,composer] of this.replyComposers){const state=this.threads.get(id);if(state)state.draft=composer.draft()}}
  private async loadPosts(reset:boolean,silent=false){
    if(this.demo){this.posts=this.demoRows.filter(r=>!r.parent_id);this.more=false;this.renderFeed();this.status();if(this.titleButton)this.titleButton.disabled=false;return}
    if(!this.api||this.feeding)return
    this.feeding=true;const version=this.version
    if(this.titleButton){this.titleButton.disabled=true;this.titleButton.setAttribute('aria-busy','true')}
    this.el<HTMLButtonElement>('[data-more]').disabled=true
    try{
      const rows=await this.rpc<Moment[]>('roy_moments_feed',{page_size:20,page_offset:reset?0:this.posts.length})
      if(version!==this.version)return
      if(!Array.isArray(rows))throw new Error('Invalid feed')
      this.captureDrafts();this.posts=reset?rows:[...this.posts,...rows.filter(r=>!this.posts.some(p=>p.id===r.id))];this.more=rows.length===20
      await Promise.all([loadAccountAvatars(this.api!,this.posts.map(row=>row.user_id)),loadAccountBlogs(this.api!,this.posts.map(row=>row.user_id))]);if(version!==this.version)return
      this.renderFeed();if(!silent)this.status()
    }catch(error){if(version===this.version&&!silent)this.status(!this.user&&(error as {code?:string})?.code==='42501'?this.t('游客浏览尚未启用，Moments数据服务需要更新。','Guest browsing is not enabled yet. The Moments data service needs an update.'):this.failure(error),true)}
    finally{if(version===this.version){this.feeding=false;if(this.titleButton){this.titleButton.disabled=false;this.titleButton.setAttribute('aria-busy','false')}this.el<HTMLButtonElement>('[data-more]').disabled=false}}
  }
  private metadata(row:Moment){
    const meta=element('div','moment-meta');const avatar=accountBlogAvatar(accountAvatar(row.user_id,row.author_name,'moment-avatar'),row.user_id,row.author_name,this.en)
    const names=element('div','min-w-0');const date=element('time','moment-date')
    date.dateTime=row.created_at;date.textContent=new Date(row.created_at).toLocaleString(this.en?'en-GB':'zh-CN',{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'})
    const name=element('h3','moment-author roy-blog-name',row.author_name);name.append(accountBlogBadge(row.user_id,this.en));names.append(name,date)
    const weather=momentWeathers.find(w=>w.value===row.weather)
    if(weather){const badge=element('span','moment-weather-badge');const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [k,v] of Object.entries({width:'14',height:'14',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.5','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',weather.path);svg.append(path);badge.title=this.en?weather.en:weather.zh;badge.setAttribute('aria-label',badge.title);badge.append(svg);date.after(badge)}
    const weatherBadge=names.querySelector('.moment-weather-badge');if(weatherBadge){const dateRow=element('span','moment-date-row');date.before(dateRow);dateRow.append(date,weatherBadge)}
    meta.append(avatar,names)
    if(row.pinned)meta.append(element('span','moment-pin',this.t('置顶','Pinned')))
    return meta
  }
  private card(row:Moment,root:Moment,isReply=false,detail=false){
    if(!isReply&&!detail)return this.coverCard(row)
    const article=element('article',isReply?'moment-reply':'moment-card');article.dataset.id=row.id
    const photo=this.photoSource(row)
    if(!isReply&&photo){
      article.classList.add('has-moment-photo');const figure=element('figure','moment-detail-photo'),image=element('img')
      image.src=photo;image.alt=this.t('这一刻的照片','A photograph from this moment');image.decoding='async'
      if(row.photo_width&&row.photo_height){image.width=row.photo_width;image.height=row.photo_height;article.style.setProperty('--moment-image-ratio',String(row.photo_width/row.photo_height))}
      image.addEventListener('load',()=>{if(image.naturalWidth&&image.naturalHeight)article.style.setProperty('--moment-image-ratio',String(image.naturalWidth/image.naturalHeight))},{once:true})
      figure.append(image);article.append(figure)
    }
    if(!isReply&&!detail)article.dataset.color=momentColors.some(c=>c.value===row.card_color)?row.card_color!:'paper'
    const content=!isReply&&photo?element('div','moment-detail-copy'):article
    if(content!==article)article.append(content)
    content.append(this.metadata(row))
    if(isReply&&row.parent_id!==row.root_id)content.append(element('p','moment-reply-label',this.t(`回复 @${row.reply_to_name??''}`,`Reply to @${row.reply_to_name??''}`)))
    const richBody=element('div','moment-body roy-rich-body');richBody.innerHTML=bodyHTML(row.body);installStyles();content.append(richBody)
    const actions=element('div','moment-actions')
    const like=this.button('',async()=>{
      if(!this.user){this.requestLogin();return}
      const version=this.version;like.disabled=true
      try{
        const value=await this.rpc<{count:number;liked:boolean}>('roy_moment_like',{target_id:row.id,value:!row.liked})
        if(version!==this.version)return
        row.like_count=value.count;row.liked=value.liked;drawLike()
      }catch(error){if(version===this.version)this.status(this.failure(error),true)}finally{like.disabled=false}
    })
    const drawLike=()=>{like.replaceChildren(icon('heart',row.liked),element('span','',String(row.like_count)));like.setAttribute('aria-pressed',String(row.liked));like.setAttribute('aria-label',this.t(`${row.liked?'取消点赞':'点赞'}，${row.like_count}`,`${row.liked?'Unlike':'Like'}, ${row.like_count}`))}
    drawLike()
    const reply=this.button('',()=>this.openThread(root,row));reply.append(icon('reply'),element('span','',isReply?this.t('回复','Reply'):this.t(`回复 ${row.reply_count}`,`Replies ${row.reply_count}`)))
    reply.dataset.replyCount=String(!isReply)
    actions.append(like,reply)
    if(!isReply&&this.admin&&this.manage)actions.append(this.button(row.pinned?this.t('取消置顶','Unpin'):this.t('置顶','Pin'),async()=>{
      try{await this.rpc('roy_moment_manage',{target_id:row.id,action:'pin',value:!row.pinned});await this.loadPosts(true)}catch(error){this.status(this.failure(error),true)}
    }))
    if(row.user_id===this.user?.id||(this.admin&&this.manage))actions.append(this.button(this.t('删除','Delete'),async()=>{
      if(!confirm(this.t('删除这条内容？','Delete this entry?')))return
      try{
        await this.rpc('roy_moment_manage',{target_id:row.id,action:'delete'})
        if(isReply){const state=this.threads.get(root.id)!;state.rows=state.rows.filter(r=>r.id!==row.id);if(state.target.id===row.id)state.target=root;root.reply_count=Math.max(0,root.reply_count-1);this.renderFeed()}
        else{this.threads.delete(row.id);await this.loadPosts(true)}
      }catch(error){this.status(this.failure(error),true)}
    }))
    if(!isReply&&!detail){
      const read=this.button('',()=>this.showDetail(row,read),'moment-read-more')
      read.setAttribute('aria-haspopup','dialog');read.setAttribute('aria-label',this.t(`查看 ${row.author_name} 的Moments详情`,`Read ${row.author_name}’s moment`))
      actions.append(read)
      richBody.addEventListener('click',event=>{if(!(event.target as HTMLElement).closest('a,button,input,video,audio'))this.showDetail(row,read)})
    }
    content.append(actions);return article
  }
  private renderFeed(){
    for(const [id,composer] of this.replyComposers){if(!this.posts.some(post=>post.id===id)){composer.destroy();this.replyComposers.delete(id);this.replyForms.delete(id)}}
    const feed=this.el('[data-feed]'),scrollLeft=feed.scrollLeft;feed.replaceChildren()
    for(const post of this.posts){
      const li=element('li');li.append(this.card(post,post));feed.append(li)
    }
    this.dispatchEvent(new Event('roy-moments-rendered',{bubbles:true}))
    feed.scrollLeft=scrollLeft
    if(this.detail.open){const active=this.posts.find(post=>post.id===this.detailId);if(active)this.showDetail(active,this.detailOpener);else this.resetDetail()}
    this.el('[data-empty]').hidden=!!this.posts.length;this.el('[data-more]').hidden=!this.more
  }
  private async openThread(root:Moment,target:Moment){
    if(!this.user){this.requestLogin({kind:'reply',root:root.id});return}
    if(this.detailId!==root.id||!this.detail.open)this.showDetail(root)
    if(this.detailClosing)return
    let state=this.threads.get(root.id)
    if(!state){state={rows:[],more:false,open:true,target,draft:'',loading:false};this.threads.set(root.id,state)}
    state.open=true;state.target=target
    this.renderThread(root)
    if(!state.rows.length)await this.loadReplies(root,true)
    if(this.nickname)this.replyComposers.get(root.id)?.focus()
  }
  private renderThread(root:Moment){
    const container=this.querySelector<HTMLElement>(`[data-thread="${root.id}"]`);const state=this.threads.get(root.id)
    if(!container||!state)return;container.hidden=!state.open;if(!state.open)return;container.replaceChildren()
    const header=element('div','moment-thread-heading')
    header.append(element('span','text-xs text-muted-foreground',this.t('回复 · 最新在前','Replies · newest first')),this.button(this.t('收起','Close'),()=>{state.open=false;this.renderThread(root)}))
    container.append(header)
    for(const row of state.rows)container.append(this.card(row,root,true))
    if(state.loading)container.append(element('p','moment-inline-status',this.t('正在加载…','Loading…')))
    if(state.more){const more=this.button(this.t('更多回复','More replies'),()=>this.loadReplies(root,false),'moment-button');more.disabled=state.loading;container.append(more)}
    const cached=this.replyForms.get(root.id)
    if(cached){
      cached.querySelector('[data-reply-label]')!.textContent=state.target.id===root.id?this.t('回复这一刻','Reply to this moment'):this.t(`回复 @${state.target.author_name}`,`Reply to @${state.target.author_name}`)
      const reset=cached.querySelector<HTMLButtonElement>('[data-reset-recipient]')!;reset.hidden=state.target.id===root.id
      container.append(cached);return
    }
    const form=element('form','moment-reply-form');form.dataset.root=root.id
    const fieldset=element('fieldset');fieldset.disabled=!this.nickname
    const label=element('div','moment-reply-heading',state.target.id===root.id?this.t('回复这一刻','Reply to this moment'):this.t(`回复 @${state.target.author_name}`,`Reply to @${state.target.author_name}`))
    const textarea=element('textarea','moment-input mt-2');textarea.required=true;textarea.maxLength=4000;textarea.rows=3;textarea.value=''
    textarea.placeholder=this.nickname?this.t('写下回复…','Write a reply…'):this.t('请先设置昵称','Set your nickname first')
    textarea.setAttribute('aria-label',this.t('回复内容','Reply content'))
    const labelText=element('span','',label.textContent||'');labelText.dataset.replyLabel='';label.replaceChildren(labelText);fieldset.append(label,textarea)
    const footer=element('div','mt-3 flex flex-wrap items-center justify-between gap-3')
    const cancel=this.button(this.t('取消回复对象','Reset recipient'),()=>{state.target=root;this.renderThread(root)})
    cancel.dataset.resetRecipient='';cancel.hidden=state.target.id===root.id;label.append(cancel)
    const submit=element('button','moment-button moment-primary',this.t('回复','Reply'));submit.type='submit';footer.append(submit);fieldset.append(footer);form.append(fieldset)
    const status=element('p','moment-inline-status');status.setAttribute('role','status');form.append(status)
    container.append(form)
    const composer=createComposer(textarea,{en:this.en,limit:4000});footer.hidden=true;this.replyComposers.set(root.id,composer);this.replyForms.set(root.id,form);if(state.draft)composer.setValue(state.draft)
    textarea.addEventListener('roy-rich-change',()=>{state.draft=composer.draft()})
    form.addEventListener('submit',event=>{
      event.preventDefault();const body=textarea.value.trim();if(!body||composer.busy)return;const version=this.version;fieldset.disabled=true
      void(async()=>{
        try{
          await this.rpc('roy_moment_publish',{content:composer.value(),parent:state.target.id})
          if(version!==this.version)return
          state.draft='';composer.clear();state.target=root;const currentRoot=this.posts.find(post=>post.id===root.id)||root;currentRoot.reply_count++;await this.loadReplies(currentRoot,true)
          for(const count of this.querySelectorAll<HTMLElement>(`article[data-id="${root.id}"] [data-reply-count="true"] span`))count.textContent=this.t(`回复 ${currentRoot.reply_count}`,`Replies ${currentRoot.reply_count}`)
        }catch(error){if(version===this.version)status.textContent=this.failure(error)}finally{if(version===this.version)fieldset.disabled=!this.nickname}
      })()
    })
  }
  private async loadReplies(root:Moment,reset:boolean){
    const state=this.threads.get(root.id)!;if(state.loading)return
    const version=this.version;state.loading=true;this.renderThread(root)
    try{
      const rows=await this.rpc<Moment[]>('roy_moments_replies',{post_id:root.id,page_size:50,page_offset:reset?0:state.rows.length})
      if(version!==this.version)return
      state.rows=reset?rows:[...state.rows,...rows.filter(r=>!state.rows.some(p=>p.id===r.id))];state.more=rows.length===50
      if(this.api&&!this.demo)await Promise.all([loadAccountAvatars(this.api!,rows.map(row=>row.user_id)),loadAccountBlogs(this.api!,rows.map(row=>row.user_id))])
    }catch(error){if(version===this.version)this.status(this.failure(error),true)}
    finally{state.loading=false;if(version===this.version)this.renderThread(root)}
  }
}
if(!customElements.get('roy-moments'))customElements.define('roy-moments',Moments)
