import type {SupabaseClient, User} from '@supabase/supabase-js'
import {siteAuthClient} from './site-auth-client'
import {commentConfig} from './comment-config'
import {accountAvatar,loadAccountAvatars} from './account-avatar'

class HeaderAccount extends HTMLElement {
  private api?: SupabaseClient
  private user: User|null = null
  private version = 0
  private stop?: () => void
  private controller?: AbortController
  private dialog!: HTMLDialogElement
  private button!: HTMLButtonElement
  private nickname = ''
  private dialogReady = false
  private previousOverflow = ''
  private previousPaddingRight = ''
  private closing = false
  private get en() { return this.dataset.en === 'true' }
  private t(zh:string,en:string) { return this.en ? en : zh }
  private el<T extends HTMLElement=HTMLElement>(selector:string) { return this.querySelector<T>(selector)! }
  private status(message='') { const node=this.el('[data-account-status]');node.textContent=message;node.hidden=!message }

  connectedCallback() {
    if(this.controller)return
    this.controller=new AbortController()
    const {signal}=this.controller
    this.dialog=this.el<HTMLDialogElement>('dialog')
    this.button=this.el<HTMLButtonElement>('#header-account-button')
    this.button.addEventListener('click',()=>void this.open(),{signal})
    this.el('[data-account-close]').addEventListener('click',()=>void this.close(),{signal})
    this.dialog.addEventListener('cancel',event=>{event.preventDefault();void this.close()},{signal})
    this.dialog.addEventListener('close',()=>{
      document.documentElement.style.overflow=this.previousOverflow
      document.documentElement.style.paddingRight=this.previousPaddingRight
      this.button.setAttribute('aria-expanded','false')
      this.dialog.classList.remove('is-closing')
      this.closing=false
      this.button.focus({preventScroll:true})
    },{signal})
    this.dialog.addEventListener('click',event=>{if(event.target===this.dialog)void this.close()},{signal})
    this.el('[data-account-logout]').addEventListener('click',()=>void this.logout(),{signal})
    this.addEventListener('roy-auth-complete',()=>{this.status();this.paint()},{signal})
    window.addEventListener('roy-avatar-changed',()=>{if(this.user)this.paintAvatar()},{signal})
    void this.connect()
  }
  disconnectedCallback() {
    if(this.dialog?.open)this.dialog.close()
    this.controller?.abort();this.controller=undefined;this.stop?.();this.version++
  }
  private async connect() {
    if(!commentConfig.configured)return
    try {
      this.api=await siteAuthClient()
      if(!this.isConnected)return
      const {data:listener}=this.api.auth.onAuthStateChange((_event,session)=>{
        setTimeout(()=>{if(this.isConnected)void this.identity(session?.user??null)},0)
      })
      this.stop=()=>listener.subscription.unsubscribe()
      const {data,error}=await this.api.auth.getSession()
      if(error)throw error
      if(this.isConnected)await this.identity(data.session?.user??null)
    }catch { if(this.dialog.open)this.status(this.t('暂时无法连接账号，请稍后重试。','Unable to connect. Please try again later.')) }
  }
  private async identity(user:User|null) {
    const version=++this.version
    this.user=user;this.nickname='';this.paint()
    if(!user||!this.api)return
    try {
      const {data}=await this.api.from('roy_top_profiles').select('nickname').eq('user_id',user.id).abortSignal(AbortSignal.timeout(10000)).maybeSingle()
      if(version!==this.version||!this.isConnected)return
      this.nickname=data?.nickname||'';this.paint()
      await loadAccountAvatars(this.api,[user.id])
    }catch { /* Keep the initial when profile loading is unavailable. */ }
  }
  private paintAvatar() {
    if(!this.user)return
    this.el('[data-header-avatar]').replaceChildren(accountAvatar(this.user.id,this.nickname||this.user.email||'R'))
  }
  private paint() {
    this.el('[data-account-user]').hidden=!this.user
    this.el('[data-account-name]').textContent=this.nickname||this.t('我的账号','My account')
    this.el('[data-account-email]').textContent=this.user?.email||''
    this.button.setAttribute('aria-label',this.user?this.t('打开账号设置','Open account settings'):this.t('登录','Sign in'))
    if(this.user)this.paintAvatar()
    else this.el('[data-header-avatar]').innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="9" r="3"/><path d="M5.5 19a6.5 6.5 0 0 1 13 0"/></svg>'
  }
  private async open() {
    if(this.dialog.open)return
    const root=document.documentElement
    this.previousOverflow=root.style.overflow
    this.previousPaddingRight=root.style.paddingRight
    const contentWidth=document.body.getBoundingClientRect().width
    const paddingRight=parseFloat(getComputedStyle(root).paddingRight)||0
    this.dialog.showModal()
    root.style.overflow='hidden'
    // Measure the actual change, preserving fractional widths at browser zoom levels.
    const scrollbarWidth=Math.max(0,document.body.getBoundingClientRect().width-contentWidth)
    if(scrollbarWidth)root.style.paddingRight=`${paddingRight+scrollbarWidth}px`
    this.button.setAttribute('aria-expanded','true')
    try {
      if(!this.dialogReady) {
        for(const href of ['/shared/account-auth.css','/shared/account-avatar.css?v=20261024-blog']) {
          if(!Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')).some(link=>link.getAttribute('href')===href)) {
            const link=document.createElement('link');link.rel='stylesheet';link.href=href;document.head.append(link)
          }
        }
        await import('./account-auth')
        if(!this.isConnected)return
        const auth=document.createElement('roy-account-auth');auth.dataset.en=String(this.en)
        this.el('[data-account-login]').append(auth)
        const settings=document.createElement('roy-avatar-settings');settings.dataset.en=String(this.en)
        this.el('[data-account-settings]').append(settings)
        if(import.meta.env.PUBLIC_ENABLE_NEWSLETTER==='true'){await import('./newsletter-settings');const newsletter=document.createElement('roy-newsletter-settings');newsletter.dataset.en=String(this.en);this.el('[data-newsletter-settings]').append(newsletter)}
        this.dialogReady=true
      }
      this.paint()
      if(!commentConfig.configured)this.status(this.t('登录功能暂时不可用，请稍后重试。','Sign in is temporarily unavailable.'))
    }catch {this.status(this.t('暂时无法加载登录，请稍后重试。','Unable to load sign in. Please try again later.'))}
  }
  private async close() {
    if(!this.dialog.open||this.closing)return
    this.closing=true
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.dialog.classList.add('is-closing')
      await new Promise<void>(resolve=>{
        const timer=setTimeout(resolve,220)
        Promise.allSettled(this.dialog.getAnimations().map(animation=>animation.finished)).then(()=>{clearTimeout(timer);resolve()})
      })
    }
    if(this.dialog.open)this.dialog.close()
  }
  private async logout() {
    if(!this.api)return
    const button=this.el<HTMLButtonElement>('[data-account-logout]');button.disabled=true;this.status()
    try {const {error}=await this.api.auth.signOut({scope:'local'});if(error)throw error;await this.identity(null)}
    catch {this.status(this.t('退出失败，请重试。','Unable to sign out. Please try again.'))}
    finally {button.disabled=false}
  }
}
if(!customElements.get('roy-header-account'))customElements.define('roy-header-account',HeaderAccount)
