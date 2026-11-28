import type {SupabaseClient,User} from '@supabase/supabase-js'
import {siteAuthClient} from './site-auth-client'

class NewsletterSettings extends HTMLElement {
  private api?:SupabaseClient
  private user:User|null=null
  private version=0
  private enabled=false
  private ready=false
  private busy=false
  private stop?:()=>void
  private controller?:AbortController
  private get en(){return this.dataset.en==='true'}
  private t(zh:string,en:string){return this.en?en:zh}
  private el<T extends HTMLElement=HTMLElement>(selector:string){return this.querySelector<T>(selector)!}
  private status(message=''){this.el('[data-newsletter-status]').textContent=message}
  connectedCallback(){
    if(this.controller)return
    this.controller=new AbortController();this.hidden=true
    this.innerHTML=`<div class="header-subscription-row"><div><span id="article-subscription-label">${this.t('推送订阅邮件','Email subscriptions')}</span><p>${this.t('发布新内容后将收到邮件提醒，可随时关闭喔。','Get an email when new content is published. Turn off anytime.')}</p></div><button type="button" role="switch" aria-checked="false" aria-labelledby="article-subscription-label" data-subscription-toggle disabled><span aria-hidden="true"></span></button></div><p class="header-subscription-status" data-newsletter-status role="status" aria-live="polite"></p>`
    this.el('[data-subscription-toggle]').addEventListener('click',()=>void this.save(),{signal:this.controller.signal})
    void this.connect()
  }
  disconnectedCallback(){this.stop?.();this.controller?.abort();this.controller=undefined;this.version++}
  private paint(){
    const button=this.el<HTMLButtonElement>('[data-subscription-toggle]')
    button.setAttribute('aria-checked',String(this.enabled));button.disabled=this.busy||!this.user||(!this.ready&&!this.enabled)
    button.setAttribute('aria-busy',String(this.busy))
  }
  private async connect(){
    try{
      this.api=await siteAuthClient();if(!this.isConnected)return
      const {data:listener}=this.api.auth.onAuthStateChange((_event,session)=>setTimeout(()=>{if(this.isConnected&&session?.user.id!==this.user?.id)void this.identity(session?.user??null)},0))
      this.stop=()=>listener.subscription.unsubscribe()
      const {data,error}=await this.api.auth.getUser();if(error)throw error
      if(this.isConnected)await this.identity(data.user)
    }catch{if(this.isConnected){this.hidden=false;this.status(this.t('暂时无法读取订阅状态，请稍后重新打开账号面板。','Unable to load subscription settings. Please reopen your account later.'))}}
  }
  private async identity(user:User|null){
    const version=++this.version;this.user=user;this.enabled=false;this.ready=false;this.busy=false;this.hidden=!user;this.status();this.paint()
    if(!user||!this.api)return
    if(!user.email_confirmed_at){this.status(this.t('验证登录邮箱后即可订阅。','Verify your email before subscribing.'));return}
    try{
      const [subscription,service]=await Promise.all([
        this.api.from('roy_article_subscriptions').select('enabled').eq('user_id',user.id).maybeSingle(),
        this.api.rpc('roy_newsletter_ready')
      ])
      if(version!==this.version||!this.isConnected)return
      if(subscription.error||service.error)throw subscription.error||service.error
      this.enabled=subscription.data?.enabled===true
      // An existing subscription can always be disabled, even if sending is paused.
      this.ready=service.data===true
      if(service.data!==true)this.status(this.t('邮件通知暂未开放，请稍后再试。','Email notifications are not available yet.'))
      this.paint()
    }catch{if(version===this.version){this.status(this.t('暂时无法读取订阅状态，请稍后重试。','Unable to load subscription settings. Please try again.'));this.paint()}}
  }
  private async save(){
    const user=this.user;if(!user||!this.api||this.busy||(!this.ready&&!this.enabled))return
    const version=this.version;const enabled=!this.enabled;this.busy=true;this.status();this.paint()
    try{
      const {data,error}=await this.api.rpc('roy_set_article_subscription',{p_enabled:enabled,p_locale:this.en?'en':'zh'})
      if(error)throw error
      if(version!==this.version||!this.isConnected)return
      this.enabled=data===true
      this.status(this.enabled?this.t('已订阅，将发送至你的登录邮箱。','Subscribed. New articles will be sent to your account email.'):this.t('已关闭推送订阅邮件。','New article emails are turned off.'))
    }catch{if(version===this.version)this.status(this.t('保存失败，订阅状态未改变，请重试。','Could not save. Your subscription is unchanged. Please try again.'))}
    finally{if(version===this.version){this.busy=false;this.paint()}}
  }
}
if(!customElements.get('roy-newsletter-settings'))customElements.define('roy-newsletter-settings',NewsletterSettings)
