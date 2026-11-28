import type { SupabaseClient, User } from '@supabase/supabase-js'
import {createComposer,renderBody} from './comment-rich.mjs'
import {createReplyComposer} from './reply-composer.mjs'
import { commentConfig } from './comment-config'

type Row = {reply_to_id?:string|null;reply_to_name?:string|null;parent_id: string | null; id: string; user_id: string; author_name: string; body: string; created_at: string; status: 'pending' | 'approved' | 'hidden'}
import {siteAuthClient as client} from './site-auth-client'
import './account-auth'
import {accountBlogAvatar,accountBlogBadge,loadAccountBlogs} from './account-blog'
import {accountAvatar,loadAccountAvatars} from './account-avatar'

class Comments extends HTMLElement {
  private api?: SupabaseClient
  private user: User | null = null
  private nickname: string | null = null
  private composer?: ReturnType<typeof createComposer>
  private profileRequest = 0
  private rows: Row[] = []
  private replyTarget: Row | null = null
  private replyComposer?: ReturnType<typeof createReplyComposer>
  private posting = false
  private previewObserver?: ResizeObserver
  private previewFrame = 0
  private detailRootId: string | null = null
  private detailOverflow = ''
  private detailClosing = false
  private get detail() {return this.el<HTMLDialogElement>('[data-comment-dialog]')}
  private activeList() {return this.detail.open ? this.el('[data-detail-list]') : this.el('[data-list]')}
  private openDetail(row: Row) {
    if (this.detailClosing) return
    const rootId = row.parent_id ?? row.id
    this.detailRootId = rootId
    if (!this.detail.open) {
      this.detailOverflow = document.documentElement.style.overflow
      document.documentElement.style.overflow = 'hidden'
      this.detail.showModal()
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.detail.animate([{opacity:0,transform:'translateY(12px) scale(.975)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:260,easing:'cubic-bezier(.2,.8,.2,1)'})
    }
    this.render()
  }
  private async closeDetail() {
    if (!this.detail.open || this.detailClosing) return
    if (this.posting || this.composer?.busy) {this.status(this.t('请等待当前操作完成。', 'Please wait for the current action to finish.')); return}
    this.detailClosing = true
    const rootId = this.detailRootId
    this.setReply(null)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.detail.classList.add('is-closing')
      await this.detail.animate([{opacity:1,transform:'translateY(0) scale(1)'},{opacity:0,transform:'translateY(8px) scale(.98)'}],{duration:180,easing:'ease-in',fill:'forwards'}).finished.catch(()=>{})
    }
    this.detail.close()
    this.detail.getAnimations().forEach(animation => animation.cancel())
    this.detail.classList.remove('is-closing')
    document.documentElement.style.overflow = this.detailOverflow
    this.detailRootId = null
    this.detailClosing = false
    this.el('[data-detail-status]').textContent = ''
    const card = Array.from(this.el('[data-list]').children).find(item => (item as HTMLElement).dataset.commentId === rootId)
    const arrow = card?.querySelector<HTMLButtonElement>('[data-comment-open]')
    const trigger = arrow?.getClientRects().length ? arrow : card?.querySelector<HTMLButtonElement>('[data-reply-button]')
    trigger?.focus({preventScroll:true})
  }
  private replies = new Map<string, {rows: Row[]; more: boolean; loading: boolean}>()
  private offset = 0
  private request = 0
  private unsubscribe?: () => void
  private get en() {return this.dataset.en === 'true'}
  private t(zh: string, en: string) {return this.en ? en : zh}
  private el<T extends HTMLElement>(selector: string) {return this.querySelector<T>(selector)!}
  private status(message: string, error = false) {
    this.el('[data-status]').textContent = message
    this.el('[data-status]').classList.toggle('text-red-600', error)
    const detailStatus = this.el('[data-detail-status]')
    detailStatus.textContent = this.detail.open ? message : ''
    detailStatus.classList.toggle('text-red-600', error)
    const inline = this.el('[data-post-status]')
    inline.textContent = this.replyTarget ? message : ''
    inline.classList.toggle('text-red-600', error)
  }
  private failure(error: unknown) {
    const code = (error as {code?: string})?.code
    if (code === 'otp_expired') return this.t('验证码无效或已过期，请重新获取。', 'The code is invalid or expired. Request a new one.')
    if (code === '23514') return this.t('回复目标已不可用，请刷新留言后重试。', 'The reply target is unavailable. Refresh messages and try again.')
    if (code === '23505') return this.t('账号昵称已经设置，请刷新页面。', 'Your nickname is already set. Refresh the page.')
    if (code === 'PGRST205') return this.t('留言暂未开放，请稍后再来。', 'Messages are not available yet. Please check back later.')
    if (code === 'P0001' || code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') return this.t('操作过于频繁，请稍后再试。', 'Too many requests. Please try again later.')
    return this.t('暂时无法完成请求，请稍后重试。', 'The request could not be completed. Please try again later.')
  }
  async connectedCallback() {
    if (this.dataset.ready) return
    this.dataset.ready = 'true'
    if (!commentConfig.configured) return
    if (location.protocol === 'file:') {this.status(this.t('请通过网站地址打开页面后使用留言。', 'Open the website address to leave a message.')); return}
    try {
      this.api = await client()
      const {data, error} = await this.api.auth.getSession()
      if (error) throw error
      this.user = data.session?.user ?? null
      const {data: listener} = this.api.auth.onAuthStateChange((_event, session) => {
        if (this.user?.id !== session?.user.id) {this.nickname = null;this.replyComposer?.clearAll();this.composer?.clear()}
        this.user = session?.user ?? null
        this.identity()
        this.render()
        // Defer database calls until Supabase's auth callback has returned.
        setTimeout(() => {if (this.isConnected) {void this.loadProfile(); void this.load(true)}}, 0)
      })
      this.unsubscribe = () => listener.subscription.unsubscribe()
      this.bind()
      this.identity()
      this.el('[data-reload]').hidden = false
      await this.loadProfile()
      await this.load(true)
    } catch (error) {this.status(this.failure(error), true)}
  }
  disconnectedCallback() {this.unsubscribe?.();this.composer?.destroy();this.previewObserver?.disconnect();cancelAnimationFrame(this.previewFrame);if (this.detail.open) {this.detail.close();document.documentElement.style.overflow=this.detailOverflow}}
  private identity() {
    this.el<HTMLFieldSetElement>('fieldset').disabled = !this.user || !this.nickname
    this.el('[data-profile]').hidden = !this.user || this.nickname !== ''
    this.el('[data-guest-name]').hidden = Boolean(this.user)
    this.el('[data-guest-body-label]').hidden = Boolean(this.user)
    if (!this.user) this.setReply(null)
  }
  private async loadProfile() {
    const request = ++this.profileRequest
    const userId = this.user?.id
    if (!userId) {this.nickname = null; this.identity(); return}
    try {
      const {data, error} = await this.api!.from('roy_top_profiles').select('nickname').eq('user_id', userId).abortSignal(AbortSignal.timeout(15000)).maybeSingle()
      if (request !== this.profileRequest || this.user?.id !== userId) return
      if (error) throw error
      this.nickname = data?.nickname || ''
      this.identity()
    } catch (error) {if (request === this.profileRequest) this.status(this.failure(error), true)}
  }
  private setReply(row: Row | null, focus = false) {
    if (this.posting) return
    if (row && !this.detail.open) this.openDetail(row)
    if (!this.replyComposer?.select(row, this.activeList(), {focus})) return
    this.replyTarget = this.replyComposer.target
  }
  private schedulePreview() {
    cancelAnimationFrame(this.previewFrame)
    this.previewFrame = requestAnimationFrame(() => this.updatePreviews())
  }
  private updatePreviews() {
    for (const card of Array.from(this.el('[data-list]').children) as HTMLElement[]) {
      const content = card.querySelector<HTMLElement>('.comment-preview-content')!
      const body = content.querySelector<HTMLElement>('.comment-body')!
      const footer = content.querySelector<HTMLElement>('.comment-expand-row')!
      const thread = this.replies.get(card.dataset.commentId!)
      const replyBody = card.querySelector<HTMLElement>('.comment-preview-reply > .comment-body')
      const clipped = [body, replyBody].some(node => node && (
        node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1 ||
        Array.from(node.querySelectorAll<HTMLElement>('pre,table')).some(child => child.scrollWidth > child.clientWidth + 1)
      ))
      footer.hidden = !clipped && !thread?.more && (thread?.rows.length ?? 0) <= 1
      footer.classList.remove('is-inline')
      if (footer.hidden) continue
      const bounds = body.getBoundingClientRect()
      const rects: DOMRect[] = []
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT)
      let node: Node | null
      while ((node = walker.nextNode())) {
        if (!node.textContent?.trim()) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        rects.push(...Array.from(range.getClientRects()))
      }
      rects.push(...Array.from(body.querySelectorAll('img')).map(image => image.getBoundingClientRect()))
      const visible = rects.filter(rect => rect.height > 0 && rect.top < bounds.bottom - 1 && rect.bottom <= bounds.bottom + 1)
      const lastBottom = Math.max(bounds.top, ...visible.map(rect => rect.bottom))
      const lastRight = Math.max(bounds.left, ...visible.filter(rect => rect.bottom >= lastBottom - 3).map(rect => rect.right))
      const buttonWidth = footer.querySelector('button')!.getBoundingClientRect().width
      footer.classList.toggle('is-inline', visible.length > 0 && bounds.right - lastRight >= buttonWidth + 8)
    }
  }
  private bind() {
    let previewWidth = 0
    this.previewObserver = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width ?? 0
      if (width !== previewWidth) {previewWidth = width;this.schedulePreview()}
    })
    this.previewObserver.observe(this.el('[data-list]'))
    this.el('[data-list]').addEventListener('load', () => this.schedulePreview(), true)
    void document.fonts.ready.then(() => {if (this.isConnected) this.schedulePreview()})
    this.el('[data-comment-close]').addEventListener('click', () => {void this.closeDetail()})
    this.detail.addEventListener('cancel', event => {event.preventDefault();void this.closeDetail()})
    this.detail.addEventListener('click', event => {
      if (event.target !== this.detail) return
      const rect = this.detail.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) void this.closeDetail()
    })
    this.composer=createComposer(this.el<HTMLTextAreaElement>('[name="body"]'),{en:this.en,limit:2000})
    this.replyComposer=createReplyComposer({form:this.el('[data-post]'),composer:this.composer,t:(zh:string,en:string)=>this.t(zh,en)})
    this.el('[data-cancel-reply]').addEventListener('click', () => {
      const id=this.replyTarget?.id
      this.setReply(null)
      const item=[...this.activeList().querySelectorAll<HTMLElement>('[data-comment-id]')].find(item=>item.dataset.commentId===id)
      item?.querySelector<HTMLButtonElement>('[data-reply-button]')?.focus({preventScroll:true})
    })
    this.el<HTMLFormElement>('[data-profile]').addEventListener('submit', async event => {
      event.preventDefault()
      if (!this.user || this.nickname) return
      const userId = this.user.id
      const nickname = this.el<HTMLInputElement>('[name="profile-name"]').value.trim()
      if (!nickname || nickname.length > 40) return
      const button = this.el<HTMLButtonElement>('[data-profile] button')
      if (button.disabled) return
      button.disabled = true
      try {
        const {error} = await this.api!.from('roy_top_profiles').insert({user_id: userId, nickname})
        if (error) throw error
        await this.loadProfile()
        this.status(this.t('昵称已保存，可以发表留言了。', 'Nickname saved. You can now leave a message.'))
      } catch (error) {this.status(this.failure(error), true)}
      finally {button.disabled = false}
    })
    this.el<HTMLFormElement>('[data-post]').addEventListener('submit', async event => {
      event.preventDefault()
      if (!this.user || !this.nickname) return
      const button = this.el<HTMLButtonElement>('[data-post] button[type="submit"]')
      if (button.disabled) return
      const name = this.nickname
      const body = this.el<HTMLTextAreaElement>('[name="body"]').value.trim()
      if (!name || (!body&&!this.composer?.hasSticker) || this.composer?.busy || name.length > 40 || body.length > 2000) return
      button.disabled = true
      this.posting = true
      const parentId = this.replyTarget?.id ?? null
      const rootId = this.replyTarget?.parent_id ?? parentId
      try {
        const {error} = await this.api!.from('roy_top_comments').insert({page_path: this.dataset.page, user_id: this.user.id, author_name: name, body:this.composer!.value(), parent_id: parentId})
        if (error) throw error
        this.posting = false
        this.el<HTMLTextAreaElement>('[name="body"]').value = ''
        this.replyComposer?.clearCurrent()
        this.setReply(null)
        if (rootId) await this.loadReplies(rootId, true)
        else await this.load(true)
        this.status(parentId ? this.t('回复已发布。', 'Reply published.') : this.t('留言已发布。', 'Message published.'))
      } catch (error) {this.status(this.failure(error), true)}
      finally {this.posting = false;button.disabled = false}
    })
    this.el('[data-reload]').addEventListener('click', () => {void this.load(true)})
    this.el('[data-more]').addEventListener('click', () => {void this.load(false)})
  }
  private async load(reset: boolean) {
    const request = ++this.request
    const offset = reset ? 0 : this.offset
    const more = this.el<HTMLButtonElement>('[data-more]')
    more.disabled = true
    try {
      const {data, error} = await this.api!.from('roy_top_comments').select('id,user_id,author_name,body,created_at,status,parent_id,reply_to_id,reply_to_name').eq('page_path', this.dataset.page!).is('parent_id', null).order('created_at', {ascending: false}).order('id', {ascending: false}).range(offset, offset + 19).abortSignal(AbortSignal.timeout(15000))
      if (request !== this.request) return
      if (error) throw error
      const rows = (data || []) as Row[]
      this.rows = reset ? rows : [...this.rows, ...rows.filter(row => !this.rows.some(old => old.id === row.id))]
      this.offset = offset + rows.length
      more.hidden = rows.length < 20
      if (reset) this.replies.clear()
      await Promise.all(rows.map(row => this.loadReplies(row.id, true, false)))
      if (request !== this.request) return
      await Promise.all([loadAccountAvatars(this.api!,[...this.rows,...[...this.replies.values()].flatMap(value=>value.rows)].map(row=>row.user_id)),loadAccountBlogs(this.api!,[...this.rows,...[...this.replies.values()].flatMap(value=>value.rows)].map(row=>row.user_id))])
      if(request!==this.request)return
      this.render()
      this.status('')
    } catch (error) {if (request === this.request) this.status(this.failure(error), true)}
    finally {if (request === this.request) more.disabled = false}
  }
  private render() {
    const list = this.el<HTMLUListElement>('[data-list]')
    const editorState=this.replyComposer?.beforeRender()
    list.replaceChildren()
    for (const row of this.rows.filter(row => row.status === 'approved')) list.append(this.commentItem(row))
    if (this.detail.open) {
      const root = this.rows.find(row => row.id === this.detailRootId && row.status === 'approved')
      const detailList = this.el('[data-detail-list]')
      detailList.replaceChildren()
      if (root) detailList.append(this.commentItem(root, true))
      else void this.closeDetail()
    }
    if(editorState){this.replyComposer?.afterRender(this.activeList(),editorState);this.replyTarget=this.replyComposer?.target??null}
    this.schedulePreview()
  }
  private commentItem(row: Row, full = false): HTMLLIElement {
      const item = document.createElement('li')
      item.className = 'comment-card rounded-xl border bg-card p-4'
      if (!full && !row.parent_id) item.classList.add('comment-card-preview')
      item.dataset.commentId = row.id
      const header = document.createElement('div')
      header.className = 'comment-header flex flex-wrap items-center gap-3 text-sm'
      const name = document.createElement('strong')
      name.textContent = row.author_name
      const time = document.createElement('time')
      time.dateTime = row.created_at
      time.className = 'text-xs text-muted-foreground'
      time.textContent = new Date(row.created_at).toLocaleString(this.en ? 'en' : 'zh-CN', {dateStyle: 'medium', timeStyle: 'short'})
      const body = document.createElement('div')
      body.className = 'comment-body mt-3 whitespace-pre-wrap break-words text-sm'
      renderBody(body,row.body)
      const nameGroup=document.createElement('span');nameGroup.className='roy-blog-name';nameGroup.append(name,accountBlogBadge(row.user_id,this.en))
      header.append(accountBlogAvatar(accountAvatar(row.user_id,row.author_name,'roy-comment-avatar'),row.user_id,row.author_name,this.en),nameGroup,time)
      const actions=document.createElement('span');actions.className='ml-auto inline-flex shrink-0 items-center gap-3 whitespace-nowrap'
      {
        const reply = document.createElement('button')
        reply.type = 'button'
        reply.dataset.replyButton = ''
        reply.className = 'comment-action text-xs'
        reply.textContent = this.t('回复', 'Reply')
        reply.addEventListener('click', () => {
          if (!this.user || !this.nickname) {
            if (this.detail.open) void this.closeDetail()
            this.status(this.t('请先登录并设置账号昵称，再回复。', 'Sign in and set your nickname to reply.'))
            const input = this.el<HTMLInputElement>(this.user ? '[name="profile-name"]' : '[name="auth-email"]')
            if (this.detailClosing) this.detail.addEventListener('close',()=>input.focus(),{once:true})
            else input.focus()
            return
          }
          this.setReply(row, true)
        })
        actions.append(reply)
      }
      if (this.user?.id === row.user_id) {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'comment-action text-xs'
        button.textContent = this.t('删除', 'Delete')
        button.addEventListener('click', async () => {
          if (!this.user || !confirm(this.t('确定删除这条留言吗？已有回复会保留为独立留言。', 'Delete this message? Existing replies will remain as separate messages.'))) return
          button.disabled = true
          try {
            const {error} = await this.api!.from('roy_top_comments').delete().eq('id', row.id).eq('user_id', this.user.id)
            if (error) throw error
            if (this.replyTarget?.id === row.id) this.setReply(null)
            if (row.parent_id) await this.loadReplies(row.parent_id, true)
            else await this.load(true)
          } catch (error) {button.disabled = false; this.status(this.failure(error), true)}
        })
        actions.append(button)
      }
      header.append(actions)
      item.append(header)
      if(row.parent_id&&row.reply_to_name&&row.reply_to_id!==row.parent_id){const recipient=document.createElement('p');recipient.className='mt-2 text-xs text-muted-foreground';recipient.textContent=this.t(`回复 @${row.reply_to_name}`,`Reply to @${row.reply_to_name}`);item.append(recipient)}
      if (!full && !row.parent_id) {
        const content = document.createElement('div')
        content.className = 'comment-preview-content'
        content.append(body)
        item.append(content)
      } else item.append(body)
      const replySlot=document.createElement('div')
      replySlot.dataset.replySlot=''
      item.append(replySlot)
      if (!row.parent_id) {
        const thread = this.replies.get(row.id)
        if (thread?.rows.length) {
          const children = document.createElement('ul')
          children.className = full ? 'mt-4 space-y-3 border-l-2 pl-3 sm:pl-5' : 'comment-preview-replies mt-4 space-y-3 border-l-2 pl-3 sm:pl-5'
          children.setAttribute('aria-label', this.t('回复列表', 'Replies'))
          for (const child of full ? [...thread.rows].reverse() : thread.rows.slice(0, 1)) {
            const reply = this.commentItem(child, full)
            if (!full) reply.classList.add('comment-preview-reply')
            children.append(reply)
          }
          item.append(children)
        }
        if (full && thread?.more) {
          const more = document.createElement('button')
          more.type = 'button'
          more.className = 'mt-3 rounded-lg border px-3 py-2 text-xs disabled:opacity-50'
          more.textContent = this.t('加载更多回复', 'Load more replies')
          more.disabled = thread.loading
          more.addEventListener('click', () => {void this.loadReplies(row.id, false)})
          item.append(more)
        }
      }
      if (!full && !row.parent_id) {
        const footer = document.createElement('div')
        footer.className = 'comment-expand-row'
        footer.hidden = true
        const expand = document.createElement('button')
        expand.type = 'button'
        expand.className = 'comment-expand'
        expand.dataset.commentOpen = row.id
        expand.setAttribute('aria-haspopup', 'dialog')
        expand.setAttribute('aria-label', this.t(`查看 ${row.author_name} 的完整留言和回复`, `Read ${row.author_name}’s full message and replies`))
        expand.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 18 18 6M6 6h12v12"/></svg>'
        expand.addEventListener('click', () => this.openDetail(row))
        footer.append(expand)
        item.querySelector('.comment-preview-content')!.append(footer)
      }
      return item
  }
  private async loadReplies(parentId: string, reset: boolean, render = true) {
    const previous = this.replies.get(parentId)
    if (previous?.loading && !reset) return
    const thread = {rows: reset ? [] : previous?.rows ?? [], more: false, loading: true}
    this.replies.set(parentId, thread)
    if (render) this.render()
    try {
      const {data, error} = await this.api!.from('roy_top_comments').select('id,user_id,author_name,body,created_at,status,parent_id,reply_to_id,reply_to_name').eq('page_path', this.dataset.page!).eq('parent_id', parentId).order('created_at', {ascending: false}).order('id', {ascending: false}).range(thread.rows.length, thread.rows.length + 19).abortSignal(AbortSignal.timeout(15000))
      if (this.replies.get(parentId) !== thread) return
      if (error) throw error
      const rows = (data || []) as Row[]
      thread.rows.push(...rows.filter(row => !thread.rows.some(old => old.id === row.id)))
      thread.more = rows.length === 20
      if(render)await Promise.all([loadAccountAvatars(this.api!,rows.map(row=>row.user_id)),loadAccountBlogs(this.api!,rows.map(row=>row.user_id))])
    } catch (error) {
      if (this.replies.get(parentId) === thread) {
        thread.rows = previous?.rows ?? []
        thread.more = true
        this.status(this.failure(error), true)
      }
    } finally {
      thread.loading = false
      if (render && this.replies.get(parentId) === thread) this.render()
    }
  }
}
if (!customElements.get('roy-comments')) customElements.define('roy-comments', Comments)
