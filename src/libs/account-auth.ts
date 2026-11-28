import type {SupabaseClient,User} from '@supabase/supabase-js'
import {siteAuthClient} from './site-auth-client'
import {commentConfig} from './comment-config'
import {requestAccountCode,registerAccount,loginAccountPassword,setAccountPassword} from './account-auth-flow.mjs'

type Mode='code'|'password'|'register'|'setup'
class AccountAuth extends HTMLElement{
 private api?:SupabaseClient
 private user:User|null=null
 private mode:Mode='code'
 private pending=''
 private registration=false
 private reset=false
 private busy=false
 private until=0
 private timer?:ReturnType<typeof setInterval>
 private unsubscribe?:()=>void
 private get en(){return this.dataset.en==='true'}
 private t(zh:string,en:string){return this.en?en:zh}
 private el<T extends HTMLElement=HTMLElement>(selector:string){return this.querySelector<T>(selector)!}
 private skipped(){try{return sessionStorage.getItem('roy-password-later-'+this.user?.id)==='1'}catch{return false}}
 private status(text:string,error=false){const node=this.el('[data-auth-status]');node.textContent=text;node.hidden=!text;node.dataset.error=String(error)}
 private failure(error:unknown){
  const {code,message}=(error||{}) as {code?:string;message?:string}
  if(code==='blog_url_invalid')return this.t('请输入有效的博客网址，也可以暂时留空。','Enter a valid blog URL, or leave it blank for now.')
  if(code==='password_case')return this.t('密码需同时包含大写和小写字母。','Include both uppercase and lowercase letters.')
  if(code==='email_confirmation_required')return this.t('邮箱验证配置不符合要求，请联系站长。','Email confirmation must be enabled. Contact the site owner.')
  if(code==='invalid_credentials')return this.t('邮箱或密码不正确。未设置或忘记密码，可使用验证码登录。','Incorrect email or password. Use an email code if you have not set or have forgotten your password.')
  if(code==='otp_expired')return this.t('验证码无效或已过期，请重新获取。','Invalid or expired code. Request a new one.')
  if(code==='email_not_confirmed')return this.t('请先验证邮箱。','Please verify your email first.')
  if(code==='weak_password')return this.t('密码未通过邮箱服务的密码要求：','The authentication service rejected this password: ')+(message||'')
  if(code==='same_password')return this.t('这个密码与原密码相同，请换一个。','Choose a password different from your current password.')
  if(code==='reauthentication_needed'||code==='reauthentication_not_valid')return this.t('请重新使用邮箱验证码登录后设置密码。','Sign in again with an email code before setting your password.')
  if(code?.includes('rate_limit')||code==='over_request_rate_limit')return this.t('请求过于频繁，请稍后再试。','Too many requests. Please try again later.')
  return this.t('暂时无法完成操作，请稍后重试。','Could not complete the request. Please try again later.')
 }
 async connectedCallback(){
  if(this.dataset.bound)return;this.dataset.bound='true'
  const t=this.t.bind(this)
  this.innerHTML=`<form data-credentials class="roy-auth-fields">
   <label class="roy-auth-field"><span>${t('邮箱','Email')}</span><input name="auth-email" type="email" autocomplete="email" maxlength="254" required placeholder="${t('邮箱','Email')}" /></label>
   <label class="roy-auth-field" data-blog-field hidden><span>${t('博客网址（可选，绑定后公开）','Blog URL (optional, public when linked)')}</span><input name="auth-blog" type="url" inputmode="url" autocomplete="url" maxlength="2048" placeholder="https://" /></label>
   <label class="roy-auth-field" data-password-field hidden><span>${t('密码','Password')}</span><input name="auth-password" type="password" autocomplete="current-password" placeholder="${t('密码','Password')}" /></label>
   <button type="submit" class="roy-auth-primary" data-auth-submit>${t('获取验证码','Send code')}</button>
  </form>
  <form data-verify class="roy-auth-fields" hidden><p data-target-email class="roy-auth-target"></p><label class="roy-auth-field"><span>${t('邮箱验证码','Email code')}</span><input name="auth-token" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,8}" minlength="6" maxlength="8" required placeholder="${t('邮箱验证码','Email code')}" /></label><button type="submit" class="roy-auth-primary">${t('验证并登录','Verify & sign in')}</button></form>
  <form data-set-password hidden><p class="roy-auth-setup-title">${t('为账号设置密码','Set an account password')}</p><div class="roy-auth-fields"><label class="roy-auth-field"><span>${t('新密码','New password')}</span><input name="new-password" type="password" autocomplete="new-password" minlength="6" required placeholder="${t('新密码','New password')}" /></label><label class="roy-auth-field"><span>${t('确认密码','Confirm password')}</span><input name="confirm-password" type="password" autocomplete="new-password" minlength="6" required placeholder="${t('再次输入密码','Enter password again')}" /></label><button type="submit" class="roy-auth-primary">${t('保存密码','Save password')}</button></div><button type="button" data-skip class="roy-auth-link">${t('稍后设置','Set up later')}</button></form>
  <p data-password-hint class="roy-auth-hint" hidden>${t('密码需包含大小写字母；邮箱服务最低要求为 6 位。','Include uppercase and lowercase letters; the email service requires at least 6 characters.')}</p>
  <p data-auth-status class="roy-auth-status" role="status" aria-live="polite" hidden></p>
  <div class="roy-auth-links" data-auth-links><a href="${this.en?'/en':''}/terms/privacy-policy">${t('隐私说明','Privacy')}</a><button type="button" data-mode-switch>${t('使用密码','Use password')}</button><button type="button" data-enter-code hidden>${t('已有验证码','Enter existing code')}</button><button type="button" data-register>${t('注册账号','Create account')}</button><button type="button" data-forgot hidden>${t('忘记密码','Forgot password')}</button><button type="button" data-resend hidden></button><button type="button" data-change hidden>${t('更换邮箱','Change email')}</button></div>`
  this.el('[data-credentials]').addEventListener('submit',event=>{event.preventDefault();void this.submitCredentials()})
  this.el('[data-verify]').addEventListener('submit',event=>{event.preventDefault();void this.verify()})
  this.el('[data-set-password]').addEventListener('submit',event=>{event.preventDefault();void this.savePassword()})
  this.el('[data-mode-switch]').addEventListener('click',()=>this.switchMode(this.mode==='password'||this.mode==='register'?'code':'password'))
  this.el('[data-enter-code]').addEventListener('click',()=>{const email=this.el<HTMLInputElement>('[name=auth-email]');if(!email.reportValidity())return;this.pending=email.value.trim();this.registration=false;this.status('');this.paint();this.el<HTMLInputElement>('[name=auth-token]').focus()})
  this.el('[data-register]').addEventListener('click',()=>this.switchMode('register'))
  this.el('[data-forgot]').addEventListener('click',()=>{this.switchMode('code');this.reset=true;this.status(t('验证邮箱后可重新设置密码。','Verify your email to set a new password.'))})
  this.el('[data-resend]').addEventListener('click',()=>{void this.resend()})
  this.el('[data-change]').addEventListener('click',()=>this.switchMode(this.registration?'register':'code'))
  this.el('[data-skip]').addEventListener('click',()=>{if(this.busy)return;try{sessionStorage.setItem('roy-password-later-'+this.user?.id,'1')}catch{}this.el<HTMLInputElement>('[name=new-password]').value='';this.el<HTMLInputElement>('[name=confirm-password]').value='';this.reset=false;this.mode='code';this.paint();this.complete()})
  this.timer=setInterval(()=>this.tick(),1000)
  this.paint()
  if(!commentConfig.configured||location.protocol==='file:'){this.status(t('请通过网站地址打开后登录。','Open the website address to sign in.'));return}
  try{
   this.api=await siteAuthClient()
   const {data,error}=await this.api.auth.getSession();if(error)throw error
   this.user=data.session?.user||null
   const {data:listener}=this.api.auth.onAuthStateChange((_event,session)=>{
    if(!session?.user&&this.user){
     try{sessionStorage.removeItem('roy-password-later-'+this.user.id)}catch{}
     this.mode='code';this.pending='';this.registration=false;this.reset=false
     for(const field of this.querySelectorAll<HTMLInputElement>('input[type=password]'))field.value=''
     this.status('')
    }
    this.user=session?.user||null;this.paint()
   })
   this.unsubscribe=()=>listener.subscription.unsubscribe();this.paint()
  }catch(error){this.status(this.failure(error),true)}
 }
 disconnectedCallback(){clearInterval(this.timer);this.unsubscribe?.();delete this.dataset.bound}
 private complete(){this.dispatchEvent(new CustomEvent('roy-auth-complete',{bubbles:true,detail:{user:this.user}}))}
 private switchMode(mode:Mode){if(this.busy)return;this.mode=mode;this.pending='';this.registration=false;this.reset=false;this.el<HTMLInputElement>('[name=auth-password]').value='';this.el<HTMLInputElement>('[name=auth-token]').value='';this.status('');this.paint()}
 private paint(){
  if(!this.querySelector('[data-credentials]'))return
  const setup=!!this.user&&(this.reset||(!this.user.user_metadata?.password_enabled&&!this.skipped()&&this.mode!=='password'))
  this.hidden=!!this.user&&!setup
  this.dataset.mode=setup?'setup':this.mode
  this.el('[data-credentials]').hidden=!!this.user||!!this.pending
  this.el('[data-verify]').hidden=!!this.user||!this.pending
  this.el('[data-set-password]').hidden=!setup
  this.el('[data-auth-links]').hidden=!!this.user
  this.el('[data-blog-field]').hidden=this.mode!=='register'
  this.el('[data-password-field]').hidden=this.mode==='code'
  const password=this.el<HTMLInputElement>('[name=auth-password]');password.required=this.mode!=='code';password.autocomplete=this.mode==='register'?'new-password':'current-password';if(this.mode==='register')password.minLength=6;else password.removeAttribute('minlength')
  this.el('[data-password-hint]').hidden=!setup&&this.mode!=='register'
  this.el('[data-mode-switch]').textContent=this.mode==='code'?this.t('使用密码','Use password'):this.t('使用验证码','Use code')
  this.el('[data-enter-code]').hidden=!this.hasAttribute('data-existing-code')||this.mode!=='code'||!!this.pending
  this.el('[data-register]').hidden=this.mode==='register'||!!this.pending
  this.el('[data-forgot]').hidden=this.mode!=='password'||!!this.pending
  this.el('[data-mode-switch]').hidden=!!this.pending
  this.el('[data-change]').hidden=!this.pending
  this.el('[data-resend]').hidden=!this.pending
  this.el('[data-target-email]').textContent=this.pending
  for(const field of this.querySelectorAll<HTMLInputElement>('input'))field.disabled=this.busy
  for(const button of this.querySelectorAll<HTMLButtonElement>('button'))button.disabled=this.busy
  this.tick()
 }
 private tick(){
  if(!this.querySelector('[data-auth-submit]'))return
  const seconds=Math.max(0,Math.ceil((this.until-Date.now())/1000))
  const send=this.el<HTMLButtonElement>('[data-auth-submit]'),resend=this.el<HTMLButtonElement>('[data-resend]')
  send.textContent=this.mode==='password'?this.t('密码登录','Sign in'):this.mode==='register'?this.t('注册并获取验证码','Register & send code'):this.t('获取验证码','Send code')
  send.disabled=this.busy||(this.mode!=='password'&&seconds>0)
  resend.textContent=seconds?this.t(`${seconds} 秒后重发`,`Resend in ${seconds}s`):this.t('重新获取验证码','Resend code');resend.disabled=this.busy||seconds>0
 }
 private async run(action:()=>Promise<void>){if(this.busy||!this.api)return;this.busy=true;this.paint();try{await action()}catch(error){this.status(this.failure(error),true)}finally{this.busy=false;this.paint()}}
 private async submitCredentials(){
  const email=this.el<HTMLInputElement>('[name=auth-email]').value.trim(),password=this.el<HTMLInputElement>('[name=auth-password]').value
  if(this.mode!=='password'&&this.until>Date.now())return
  await this.run(async()=>{
   if(this.mode==='password'){
    const data=await loginAccountPassword(this.api!,email,password);this.user=data.user;this.el<HTMLInputElement>('[name=auth-password]').value='';this.complete();return
   }
   if(this.mode==='register'){
    const data=await registerAccount(this.api!,email,password,this.el<HTMLInputElement>('[name=auth-blog]').value);this.el<HTMLInputElement>('[name=auth-password]').value=''
    if(data.user?.identities?.length===0){this.switchAfterRequest('code');this.status(this.t('该邮箱可能已经注册，请使用验证码登录。','This email may already be registered. Sign in with an email code.'));return}
    if(data.session){await this.api!.auth.signOut({scope:'local'});throw {code:'email_confirmation_required'}}
    this.registration=true
   }else{
    try{await requestAccountCode(this.api!,email)}catch(error){
     if(['otp_disabled','user_not_found','signup_disabled'].includes((error as {code:string}).code)||/signups not allowed for otp/i.test((error as {message?:string}).message||'')){
      this.switchAfterRequest('register');this.status(this.t('新账号请先设置密码，再获取注册验证码。','Set a password before requesting your registration code.'));return
     }throw error
    }
    this.registration=false
   }
   this.pending=email;this.until=Date.now()+60000;this.status(this.t('验证码已发送，请查看邮箱。','Code sent. Please check your inbox.'))
   setTimeout(()=>this.el<HTMLInputElement>('[name=auth-token]').focus(),0)
  })
 }
 private switchAfterRequest(mode:Mode){this.mode=mode;this.pending='';this.el<HTMLInputElement>('[name=auth-password]').value=''}
 private async verify(){
  const token=this.el<HTMLInputElement>('[name=auth-token]').value.trim()
  await this.run(async()=>{
   const {data,error}=await this.api!.auth.verifyOtp({email:this.pending,token,type:'email'});if(error)throw error
   this.user=data.user;this.pending='';this.el<HTMLInputElement>('[name=auth-token]').value=''
   if(this.user&&(this.reset||(!this.user.user_metadata?.password_enabled&&!this.skipped()&&this.mode!=='password')))this.status(this.t('邮箱已验证，可以设置密码；也可以稍后设置。','Email verified. Set a password now or choose later.'))
   else{this.status('');this.complete()}
  })
 }
 private async resend(){if(this.until>Date.now())return;await this.run(async()=>{const result=this.registration?await this.api!.auth.resend({type:'signup',email:this.pending}):await this.api!.auth.signInWithOtp({email:this.pending,options:{shouldCreateUser:false}});if(result.error)throw result.error;this.until=Date.now()+60000;this.status(this.t('验证码已重新发送。','A new code has been sent.'))})}
 private async savePassword(){
  const password=this.el<HTMLInputElement>('[name=new-password]').value,confirmation=this.el<HTMLInputElement>('[name=confirm-password]').value
  if(password!==confirmation){this.status(this.t('两次输入的密码不一致。','Passwords do not match.'),true);return}
  await this.run(async()=>{const data=await setAccountPassword(this.api!,password);this.user=data.user;this.reset=false;this.el<HTMLInputElement>('[name=new-password]').value='';this.el<HTMLInputElement>('[name=confirm-password]').value='';this.status('');this.complete()})
 }
}
if(!customElements.get('roy-account-auth'))customElements.define('roy-account-auth',AccountAuth)
