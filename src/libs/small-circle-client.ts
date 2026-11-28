import {collectFeeds,feedSources,webURL} from './friend-feed.mjs'
import type {CirclePost,CircleSnapshot,CircleSource} from './friend-feed-types'
const PAGE_SIZE=8
class SmallCircle extends HTMLElement{
  private en=false
  private data:CircleSnapshot={schemaVersion:1,checkedAt:null,sources:[],posts:[]}
  private count=PAGE_SIZE
  private busy=false
  private activeAuthor=''
  private randomURL=''
  private dialog!:HTMLDialogElement
  private closing=false
  private opener?:HTMLButtonElement
  private oldOverflow=''
  private observer?:IntersectionObserver
  private el<T extends HTMLElement=HTMLElement>(selector:string){return this.querySelector<T>(selector)!}
  private text(zh:string,en:string){return this.en?en:zh}
  private date(value:string,time=false){
    return new Intl.DateTimeFormat(this.en?'en-GB':'zh-CN',{year:'numeric',month:'short',day:'numeric',...(time?{hour:'2-digit',minute:'2-digit',hour12:false} as const:{}),timeZone:'Asia/Shanghai'}).format(new Date(value))
  }
  private sanitize(raw:CircleSnapshot,sources:CircleSource[]):CircleSnapshot{
    const safeSources=sources.filter(source=>webURL(source.home)).map(source=>({...source,avatar:webURL(source.avatar,location.origin),feed:webURL(source.feed)}))
    return {schemaVersion:1,checkedAt:Number.isFinite(Date.parse(raw.checkedAt??''))?raw.checkedAt:null,sources:safeSources,posts:(Array.isArray(raw.posts)?raw.posts:[]).filter(post=>safeSources.some(source=>source.id===post.sourceId)&&webURL(post.url)&&typeof post.title==='string'&&Number.isFinite(Date.parse(post.publishedAt))&&Date.parse(post.publishedAt)<=Date.now()).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,1200)}
  }
  connectedCallback(){
    if(this.dataset.ready)return
    this.dataset.ready='true';this.en=this.dataset.en==='true';this.dialog=this.el<HTMLDialogElement>('dialog')
    try{const initial=JSON.parse(this.el('[data-circle-data]').textContent||'{}');this.data=this.sanitize(initial,initial.sources??[])}catch{}
    const cacheKey='roy-small-circle-v1'
    try{
      const cached=JSON.parse(localStorage.getItem(cacheKey)||'null')
      const fingerprint=this.data.sources.map(source=>source.id).join('|')
      if(cached?.fingerprint===fingerprint&&Array.isArray(cached.data?.posts)&&Date.now()-cached.savedAt<15*60*1000){
        this.data=this.sanitize(cached.data,this.data.sources.map(source=>({...cached.data.sources?.find((s:CircleSource)=>s.id===source.id),...source})))
      }
    }catch{}
    this.render()
    this.el('[data-more]').addEventListener('click',()=>{this.count+=PAGE_SIZE;this.renderPosts()})
    this.el('[data-refresh]').addEventListener('click',()=>void this.refresh())
    this.el('[data-random]').addEventListener('click',()=>this.random())
    this.el('[data-random-again]').addEventListener('click',()=>this.random())
    this.el('[data-posts]').addEventListener('click',event=>{
      const button=(event.target as Element).closest<HTMLButtonElement>('[data-author]')
      if(button)this.openAuthor(button.dataset.author!,button)
    })
    this.el('[data-close]').addEventListener('click',()=>void this.closeAuthor())
    this.dialog.addEventListener('cancel',event=>{event.preventDefault();void this.closeAuthor()})
    this.dialog.addEventListener('click',event=>{
      if(event.target!==this.dialog)return
      const box=this.dialog.getBoundingClientRect()
      if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)void this.closeAuthor()
    })
    this.observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){this.observer?.disconnect();void this.refresh()}
    },{rootMargin:'100px'})
    this.observer.observe(this)
  }
  disconnectedCallback(){this.observer?.disconnect();if(this.dialog?.open){this.dialog.close();document.documentElement.style.overflow=this.oldOverflow}}
  private articleLink(post:CirclePost){
    const link=document.createElement('a');link.className='circle-post-title';link.textContent=post.title;link.href=webURL(post.url);link.target='_blank';link.rel='noopener noreferrer';return link
  }
  private articleDate(post:CirclePost){const time=document.createElement('time');time.dateTime=post.publishedAt;time.textContent=this.date(post.publishedAt);return time}
  private renderPosts(){
    const fragment=document.createDocumentFragment()
    for(const post of this.data.posts.slice(0,this.count)){
      const source=this.data.sources.find(source=>source.id===post.sourceId)!
      const row=document.createElement('li');row.className='circle-row'
      const author=document.createElement('button');author.type='button';author.className='circle-author';author.dataset.author=source.id;author.setAttribute('aria-label',this.text(`查看 ${source.name} 的近期文章`,`Recent posts by ${source.name}`))
      const avatar=document.createElement('img');avatar.src=source.avatar;avatar.alt='';avatar.width=36;avatar.height=36;avatar.loading='lazy';avatar.addEventListener('error',()=>{avatar.style.visibility='hidden'},{once:true})
      const name=document.createElement('span');name.textContent=source.name;author.append(avatar,name)
      row.append(author,this.articleLink(post),this.articleDate(post));fragment.append(row)
    }
    this.el('[data-posts]').replaceChildren(fragment)
    this.el('[data-empty]').hidden=this.data.posts.length>0
    this.el('[data-more]').hidden=this.count>=this.data.posts.length
    this.el<HTMLButtonElement>('[data-random]').disabled=this.data.posts.length===0
  }
  private render(){
    this.renderPosts()
    if(this.randomURL&&!this.data.posts.some(post=>post.url===this.randomURL)){this.randomURL='';this.el('[data-random-panel]').hidden=true}
    this.el('[data-summary]').textContent=this.text(`${this.data.sources.length} 位朋友 - ${this.data.posts.length} 篇文章`,`${this.data.sources.length} friends - ${this.data.posts.length} posts`)
    const checked=this.data.sources.map(source=>source.checkedAt).filter(Boolean).sort().at(-1)
    this.el('[data-status]').textContent=checked?this.text(`更新于 ${this.date(checked,true)}`,`Updated ${this.date(checked,true)}`):''
    if(this.activeAuthor&&this.dialog.open)this.renderAuthor(this.activeAuthor)
  }
  private async refresh(){
    if(this.busy)return
    this.busy=true;const button=this.el<HTMLButtonElement>('[data-refresh]');button.disabled=true
    this.el('[data-status]').textContent=this.text('正在检查更新…','Checking for updates…')
    try{
      // Derive the sources from the current blogroll, including additions and removals.
      const friends=await fetch(new URL('links.json',new URL(this.dataset.snapshot!,location.href)),{cache:'no-cache',signal:AbortSignal.timeout(8000)}).then(response=>{if(!response.ok)throw Error();return response.json()}).catch(()=>null)
      const sources:CircleSource[]=friends?feedSources(friends):this.data.sources
      const published=await fetch(this.dataset.snapshot!,{cache:'no-cache',signal:AbortSignal.timeout(8000)}).then(response=>{if(!response.ok)throw Error();return response.json()}).catch(()=>this.data)
      const seed=(Date.parse(published.checkedAt??'')>Date.parse(this.data.checkedAt??''))?this.sanitize(published,sources.map(source=>({...published.sources?.find((s:CircleSource)=>s.id===source.id),...source}))):this.sanitize(this.data,sources.map(source=>({...this.data.sources.find(s=>s.id===source.id),...source,feed:source.feed||this.data.sources.find(s=>s.id===source.id)?.feed||''})))
      const latest=await collectFeeds(sources,seed)
      if(!this.isConnected)return
      this.data=this.sanitize(latest,latest.sources);this.render()
      const failures=this.data.sources.filter(source=>source.status!=='ok').length
      if(failures)this.el('[data-status]').textContent=this.text('部分订阅暂不可用，保留已收录文章。','Some feeds are unavailable; saved posts are shown.')
      try{localStorage.setItem('roy-small-circle-v1',JSON.stringify({fingerprint:sources.map(source=>source.id).join('|'),savedAt:Date.now(),data:this.data}))}catch{}
    }catch{if(this.isConnected)this.el('[data-status]').textContent=this.text('暂时无法更新，已保留现有文章。','Could not refresh; saved posts are shown.')}
    finally{this.busy=false;if(this.isConnected)button.disabled=false}
  }
  private random(){
    const pool=this.data.posts.filter(post=>post.url!==this.randomURL)
    const post=pool[Math.floor(Math.random()*pool.length)]??this.data.posts[0]
    if(!post)return
    this.randomURL=post.url;const source=this.data.sources.find(source=>source.id===post.sourceId)!
    const link=this.el<HTMLAnchorElement>('[data-random-link]');link.textContent=post.title;link.href=webURL(post.url)
    this.el('[data-random-meta]').textContent=`${source.name} - ${this.date(post.publishedAt)}`
    this.el('[data-random-panel]').hidden=false
  }
  private renderAuthor(id:string){
    const source=this.data.sources.find(source=>source.id===id)
    if(!source){void this.closeAuthor();return}
    this.el('#circle-author-title').textContent=source.name
    this.el<HTMLImageElement>('[data-author-avatar]').src=source.avatar
    this.el<HTMLAnchorElement>('[data-author-home]').href=source.home
    const posts=this.data.posts.filter(post=>post.sourceId===id),fragment=document.createDocumentFragment()
    for(const post of posts){const row=document.createElement('li');row.append(this.articleLink(post),this.articleDate(post));fragment.append(row)}
    this.el('[data-author-posts]').replaceChildren(fragment);this.el('[data-author-empty]').hidden=posts.length>0
  }
  private openAuthor(id:string,opener:HTMLButtonElement){
    if(this.dialog.open||this.closing)return
    this.opener=opener;this.activeAuthor=id;this.renderAuthor(id);this.oldOverflow=document.documentElement.style.overflow;document.documentElement.style.overflow='hidden';this.dialog.showModal()
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){this.dialog.animate([{opacity:0,transform:'translateY(12px) scale(.975)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:260,easing:'cubic-bezier(.2,.8,.2,1)'})}
  }
  private async closeAuthor(){
    if(!this.dialog.open||this.closing)return
    this.closing=true
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      this.dialog.classList.add('is-closing')
      await this.dialog.animate([{opacity:1,transform:'translateY(0) scale(1)'},{opacity:0,transform:'translateY(8px) scale(.98)'}],{duration:180,easing:'ease-in',fill:'forwards'}).finished.catch(()=>{})
    }
    const previousAuthor=this.activeAuthor
    this.dialog.close();this.dialog.getAnimations().forEach(animation=>animation.cancel());this.dialog.classList.remove('is-closing');document.documentElement.style.overflow=this.oldOverflow;this.activeAuthor='';this.closing=false
    const opener=this.opener?.isConnected?this.opener:[...this.querySelectorAll<HTMLButtonElement>('[data-author]')].find(button=>button.dataset.author===previousAuthor)
    opener?.focus({preventScroll:true});this.opener=undefined
  }
}
if(!customElements.get('roy-small-circle'))customElements.define('roy-small-circle',SmallCircle)
