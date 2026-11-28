import {blogAdminConfig, siteBlogAdminConfig, cleanBlogMetadata} from './blog-admin-config.mjs'
import {articleSourceLabel} from './blog-admin-source.mjs'
import {registerMarkdownWidget} from './blog-markdown-widget'
import {registerSiteBackend, sitePublisherToken} from './blog-site-backend'
import {siteAuthClient} from './site-auth-client'
import {commentConfig} from './comment-config'
import {setupAdminAccounts} from './blog-admin-accounts'
import {setupAdminPhotography} from './blog-admin-photography.mjs'
import {setupAdminPages} from './blog-admin-pages'
import './account-auth'

// Decap's standalone bundle owns React and Immutable; keep them out of the site bundle.
declare const window: Window & {CMS: any; h: any; createClass: any; repoFiles?: Record<string, any>}
const query = new URLSearchParams(location.search)
const githubLogin = query.get('login') === 'github'
let legacyGithubMode = false
let awaitingGithubLogin = false
document.body.dataset.loginMode = 'site'
const preview = document.body.dataset.demo === 'true' || document.body.dataset.dev === 'true' && (query.get('preview') === '1' || ['localhost', '127.0.0.1'].includes(location.hostname))
const authURL = document.body.dataset.authUrl || ''
const start = document.querySelector<HTMLButtonElement>('#admin-start')!
const welcome = document.querySelector<HTMLElement>('#admin-welcome')!
const root = document.querySelector<HTMLElement>('#cms-root')!
const tabs = document.querySelector<HTMLElement>('#admin-tabs')!
const notice = document.querySelector<HTMLElement>('#admin-notice')!
let noticeTimer: ReturnType<typeof setTimeout>
let launched = false
let cmsInitialized = false
let previewLoginClicked = false
let cmsWatchdog: ReturnType<typeof setTimeout> | undefined
const retry = document.querySelector<HTMLButtonElement>('#admin-retry')!
function deadline<T>(promise: Promise<T>, message: string, ms = 12000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    promise.then(value => {clearTimeout(timer);resolve(value)}, error => {clearTimeout(timer);reject(error)})
  })
}
let renderMarkdown: (body: string) => string
async function loadMarkdown() {
  const [{micromark},{gfm,gfmHtml},{math,mathHtml}] = await deadline(Promise.all([
    import('micromark'),import('micromark-extension-gfm'),import('micromark-extension-math'),
  ]), '文章预览组件加载超时，请重试。')
  renderMarkdown = body => micromark(body, {extensions:[gfm(),math()],htmlExtensions:[gfmHtml(),mathHtml({throwOnError:false,trust:false})]})
}
const account = document.querySelector<HTMLElement>('#admin-account')!
const accountStatus = document.querySelector<HTMLElement>('#admin-account-status')!
const workspaces = document.querySelector<HTMLElement>('#admin-workspaces')!
const manageAccounts = setupAdminAccounts(preview)
const managePages = setupAdminPages(preview, authURL)
const managePhotography = setupAdminPhotography(preview, authURL, (id:string) => {
  selectWorkspace('articles')
  const hash = '#/collections/blog/entries/travel-'+encodeURIComponent(id)
  if (preview) location.hash = hash
  else {history.replaceState(null,'',hash);location.reload()}
})
function selectWorkspace(workspace: string) {
  for (const button of workspaces.querySelectorAll<HTMLButtonElement>('[data-workspace]')) {
    button.setAttribute('aria-pressed', String(button.dataset.workspace === workspace))
  }
  root.hidden = workspace !== 'articles'
  if (workspace === 'accounts') manageAccounts.show()
  else manageAccounts.hide()
  if (workspace === 'photography') managePhotography.show()
  else managePhotography.hide()
  if (workspace === 'pages') managePages.show()
  else managePages.hide()
  updateView()
}
function resetWorkspaces() {
  workspaces.hidden = true
  manageAccounts.hide()
  managePages.reset()
  managePhotography.reset()
}
workspaces.addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-workspace]')
  if (button?.dataset.workspace) selectWorkspace(button.dataset.workspace)
})
function loginFailure(error: unknown) {
  clearTimeout(cmsWatchdog)
  cmsWatchdog = undefined
  retry.hidden = false
  launched = false
  resetWorkspaces()
  root.hidden = true
  welcome.hidden = false
  start.disabled = false
  if (!legacyGithubMode) {
    start.hidden = false
    start.textContent = '重试进入后台'
  }
  account.hidden = false
  accountStatus.textContent = error instanceof Error ? error.message : '无法进入后台，请重新登录。'
  document.querySelector<HTMLElement>('#admin-switch-account')!.hidden = false
}
const themedFrames = new WeakSet<HTMLIFrameElement>()
function syncPreviewTheme(frame: HTMLIFrameElement) {
  try {
    const dark = document.documentElement.classList.contains('dark')
    frame.contentDocument?.documentElement.classList.toggle('dark', dark)
    frame.contentDocument?.documentElement.classList.toggle('light', !dark)
  } catch { /* Isolated media picker. */ }
}
function inform(message: string) {
  clearTimeout(noticeTimer)
  notice.textContent = message
  notice.hidden = false
  noticeTimer = setTimeout(() => { notice.hidden = true }, 11000)
}
document.querySelector('#admin-theme')?.addEventListener('click', () => {
  const dark = document.documentElement.classList.toggle('dark')
  localStorage.setItem('theme', dark ? 'dark' : 'light')
  root.querySelectorAll('iframe').forEach(syncPreviewTheme)
})
function selectPane(pane: string) {
  document.body.dataset.pane = pane
  tabs.querySelectorAll<HTMLButtonElement>('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.pane === pane)))
  if (pane === 'preview' && !root.querySelector('iframe')) root.querySelector<HTMLButtonElement>('button[title="打开/关闭预览"]')?.click()
}
tabs.addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-pane]')
  if (button) selectPane(button.dataset.pane!)
})
selectPane('edit')
const articleSources = new Map<string, string>()
const draftSources = new Map<string, string>()
function rememberArticleSource(path: string, raw: unknown, draft = false) {
  const slug = path?.match(/^src\/content\/blogs\/([^/]+)\/index\.md$/)?.[1]
  if (!slug || typeof raw !== 'string') return
  const source = articleSourceLabel(raw)
  ;(draft ? draftSources : articleSources).set(slug, source)
}
function observeArticleSources(CMS: any, backendName: string) {
  const backend = CMS.getBackend(backendName)
  const init = backend.init
  // Observe existing reads; never alter returned data, entry titles, or publishing payloads.
  backend.init = (...args: any[]) => {
    const instance = init.apply(backend,args)
    for (const method of ['entriesByFolder','allEntriesByFolder','entriesByFiles','traverseCursor','getEntry','unpublishedEntryDataFile']) {
      const original = instance[method]
      if (typeof original !== 'function') continue
      instance[method] = async (...params: any[]) => {
        const result = await original.apply(instance,params)
        if (method === 'unpublishedEntryDataFile') rememberArticleSource(params[2],result,true)
        else {
          const entries = Array.isArray(result) ? result : Array.isArray(result?.entries) ? result.entries : [result]
          for (const entry of entries) if (entry?.file?.path) rememberArticleSource(entry.file.path,entry.data)
        }
        return result
      }
    }
    return instance
  }
}
function decorateArticleCards() {
  for (const heading of root.querySelectorAll<HTMLElement>('[class*="ListCardTitle"], [class*="CardHeading"], [class*="WorkflowCardContainer"] [class*="CardTitle"]')) {
    const href = heading.closest('a')?.getAttribute('href') || ''
    const slug = href.match(/\/collections\/blog\/entries\/([^/?#]+)/)?.[1]
    if (!slug) continue
    const isWorkflow = !!heading.closest('[class*="WorkflowCardContainer"]')
    const label = isWorkflow ? (draftSources.get(slug) ?? articleSources.get(slug)) : (articleSources.get(slug) ?? draftSources.get(slug))
    if (label) {
      heading.dataset.articleSource = label
      heading.dataset.articleSourceKind = label === '目的地同步' ? 'destination' : 'travel'
    } else {
      delete heading.dataset.articleSource
      delete heading.dataset.articleSourceKind
    }
  }
}
function updateView() {
  decorateArticleCards()
  // The local test backend has no credentials; skip its redundant second login.
  if (preview && !previewLoginClicked) {
    const button = root.querySelector<HTMLButtonElement>('[class*="LoginButton"]')
    if (button && !button.disabled) {previewLoginClicked = true;button.click()}
  }
  if (cmsWatchdog && root.querySelector('[class*="AppHeaderContent"], .e1nx103k5')) {
    clearTimeout(cmsWatchdog)
    cmsWatchdog = undefined
  }
  const create = root.querySelector<HTMLAnchorElement>('[class*="CollectionTopNewButton"]')
  if (create && create.textContent !== '发布') {create.textContent = '发布';create.setAttribute('aria-label', '发布文章')}
  const workflow = root.querySelector<HTMLElement>('[class*="WorkflowContainer"]')
  if (workflow && !workflow.querySelector('.admin-compose')) {
    const link = document.createElement('a');link.className = 'admin-compose';link.href = '#/collections/blog/new';link.textContent = '发布';link.setAttribute('aria-label', '发布文章');workflow.append(link)
  }
  const editing = !root.hidden && Boolean(root.querySelector('.e1nx103k5'))
  tabs.hidden = !editing
  document.body.classList.toggle('is-editing', editing)
  root.querySelectorAll<HTMLInputElement>('input[placeholder="查找所有..."]').forEach(input => {
    input.placeholder = '搜索文章，按回车'
    input.setAttribute('aria-label', '搜索文章')
  })
  root.querySelectorAll('iframe').forEach(frame => {
    if (!themedFrames.has(frame)) {
      themedFrames.add(frame)
      frame.addEventListener('load', () => syncPreviewTheme(frame))
      syncPreviewTheme(frame)
    }
  })
}
new MutationObserver(updateView).observe(root, {childList: true, subtree: true})
// The pinned dropdown renders div menuitems, so supply native keyboard activation.
root.addEventListener('keydown', event => {
  if (!['Enter', ' '].includes(event.key)) return
  const item = (event.target as HTMLElement).closest<HTMLElement>('[role="menuitem"]')
  if (!item || item.getAttribute('aria-disabled') === 'true') return
  event.preventDefault();event.stopPropagation();item.click()
}, true)

async function loadBundle() {
  localStorage.setItem('decap-cms.entries.viewStyle', 'VIEW_STYLE_LIST')
  if (window.CMS) return
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = '/admin/vendor/decap-cms.js'
    const timer = setTimeout(() => {script.remove();reject(new Error('后台资源加载超时，请刷新重试。'))}, 15000)
    script.onload = () => {clearTimeout(timer);resolve()}
    script.onerror = () => {clearTimeout(timer);script.remove();reject(new Error('后台资源加载失败，请刷新重试。'))}
    document.head.append(script)
  })
}

async function seedPreview() {
  window.repoFiles = {src: {content: {blogs: {}}}}
  // The test backend indexes folder lists by the collection's full folder name.
  window.repoFiles['src/content/blogs'] = window.repoFiles.src.content.blogs
  // Local QA uses only the website's public, read-only content feed.
  const response = await fetch('/api/content/blog.json', {signal:AbortSignal.timeout(12000)})
  if (!response.ok) throw new Error('无法读取本地公开文章列表。')
  const feed = await response.json()
  const entries = feed.items || []
  for (let offset = 0; offset < entries.length; offset += 8) {
    await Promise.all(entries.slice(offset,offset+8).map(async (entry: any) => {
    const detail = await fetch(`/api/content/blog/${encodeURIComponent(entry.id)}.json`, {signal:AbortSignal.timeout(12000)}).then(r => {if (!r.ok) throw new Error('读取文章失败。');return r.json()})
    const metadata = detail.editorMetadata || {title: detail.title, description: detail.description, publishDate: detail.publishDate, category: detail.category || 'daily', tags: detail.tags || [], draft: false, comment: true}
    window.repoFiles!.src.content.blogs[entry.id] = {'index.md': {path: `src/content/blogs/${entry.id}/index.md`, content: `---\n${JSON.stringify(metadata, null, 2)}\n---\n${detail.body || ''}`}}
    }))
  }
}

async function checkPublisherConnection() {
  const request = (path: string, token: string) => fetch(authURL.replace(/\/$/, '') + path, {
    headers: {Authorization: `Bearer ${token}`}, cache: 'no-store', signal: AbortSignal.timeout(12000),
  }).catch(() => { throw new Error('无法连接发布服务，请检查网络后重试。') })
  let token = await deadline(sitePublisherToken(), '登录会话读取超时，请重试。')
  let session = await request('/site/session', token)
  if (session.status === 401) {
    token = await deadline(sitePublisherToken(true), '登录会话刷新超时，请重新登录。')
    session = await request('/site/session', token)
  }
  if (!session.ok) throw new Error((await session.json().catch(() => ({}))).message || '无法校验主站账号。')
  const repository = await request('/site/github/repos/' + blogAdminConfig(authURL).backend.repo, token)
  const detail = await repository.json().catch(() => ({}))
  if (!repository.ok) {
    throw new Error(`仓库连接失败（${repository.status}）：${detail.message || '请稍后重试。'}`)
  }
  if (detail.permissions?.push !== true) throw new Error('发布服务的GitHub凭据缺少源码仓库写入权限。')
}

async function launch() {
  if (launched) return
  if (cmsInitialized) {location.reload();return}
  launched = true
  retry.hidden = true
  accountStatus.textContent = '正在校验登录状态…'
  start.disabled = true
  start.textContent = '正在打开写作室…'
  try {
    if (!preview && !legacyGithubMode) await checkPublisherConnection()
    if (preview) await deadline(seedPreview(), '读取本地文章超时，请重试。', 30000)
    accountStatus.textContent = '正在加载写作室…'
    await Promise.all([loadBundle(),loadMarkdown()])
    const {CMS, h} = window
    if (!preview && !legacyGithubMode) registerSiteBackend(CMS, h, window.createClass, loginFailure)
    registerMarkdownWidget(CMS, h, window.createClass)
    if (preview) {
      const Base = CMS.getBackend('test-repo').BackendClass
      class PreviewBackend extends Base {
        async getMedia(folder = 'public/content-assets/blog') {
          const assets: any[] = []
          const visited = new WeakSet<object>()
          const walk = (node: any) => {
            if (!node || typeof node !== 'object' || visited.has(node)) return
            visited.add(node)
            if (node.content?.fileObj && node.path?.startsWith(folder + '/')) assets.push(this.normalizeAsset(node.content))
            else for (const child of Object.values(node)) walk(child)
          }
          walk(window.repoFiles)
          return assets
        }
      }
      CMS.registerBackend('roy-preview', PreviewBackend)
    }
    CMS.registerPreviewStyle('/admin/preview.css')
    CMS.registerPreviewStyle('/shared/editorial-preview.css')
    CMS.registerPreviewStyle('/admin/vendor/katex.min.css')
    const Preview = ({entry, getAsset}: any) => {
      const data = entry.get('data').toJS()
      const hero = data.heroImage?.src
      const body = renderMarkdown(data.body || '')
      const formatDate = (value: string) => {
        const date = new Date(value)
        return value && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'short',day:'numeric',timeZone:'Asia/Shanghai'}).format(date) : ''
      }
      const category = ({daily:'文字',research:'学术',tech:'技术',travel:'旅行'} as Record<string,string>)[data.category] || '博客'
      const meta = (key:string,label:string,value:any) => value && h('div',{key,className:'preview-meta-item'},[h('dt',null,label),h('dd',null,value)])
      const pdf=typeof data.pdfUrl==='string' && /^(?:https?:\/\/|\/(?!\/))/.test(data.pdfUrl.trim())
      // Resolve local article images via Decap's asset proxy, including unsaved uploads.
      const template = document.createElement('template')
      template.innerHTML = body
      template.content.querySelectorAll<HTMLImageElement>('img').forEach(image => {
        const src = image.getAttribute('src') || ''
        if (src && !/^(?:https?:|data:|blob:)/i.test(src)) {
          try { image.src = String(getAsset(src)) } catch { /* Keep text/alt when an asset is unavailable. */ }
        }
      })
      return h('article', {className: 'blog-preview editorial-preview'}, [
        h('header',{key:'header',className:'preview-heading'},[
          h('h1', {key:'title'}, data.title || '文章标题'),
          pdf && h('span',{key:'pdf',className:'preview-pdf'},'Read as PDF'),
        ]),
        hero && h('figure',{key:'cover',className:'preview-cover'},h('img',{src:String(getAsset(hero)),alt:data.heroImage?.alt||''})),
        h('dl',{key:'metadata',className:'preview-meta'},[
          meta('date','发布时间',formatDate(data.publishDate)),
          meta('category','分类',category),
          meta('updated','更新时间',formatDate(data.updatedDate)),
          meta('tags','关键词',data.tags?.length?h('span',{className:'preview-tags'},data.tags.map((tag:string)=>h('span',{key:tag},tag))):null),
        ]),
        data.description && h('p',{key:'description',className:'preview-description'},data.description),
        h('div', {key:'body',className:'preview-body',dangerouslySetInnerHTML:{__html:template.innerHTML}}),
      ])
    }
    CMS.registerPreviewTemplate('blog', Preview)
    CMS.registerEventListener({name: 'preSave', handler: ({entry}: any) => {
      const data = cleanBlogMetadata(entry.get('data').toJS())
      if (!preview && /^(?:https?:|\/)/i.test(data.heroImage?.src || '')) throw new Error('封面请上传到当前文章的图片目录，再保存。')
      return entry.get('data').clear().merge(data)
    }})
    CMS.registerEventListener({name: 'prePublish', handler: ({entry}: any) => {
      if (entry.getIn(['data', 'draft'])) throw new Error('请先关闭“暂不公开”，保存后再发布。')
      if (new Date(entry.getIn(['data', 'publishDate'])).getTime() > Date.now()) throw new Error('文章日期还未到，请调整日期后再发布。')
    }})
    CMS.registerEventListener({name: 'postSave', handler: () => inform(preview ? '本地体验：修改仅保留在当前页面，不会写入GitHub。' : '草稿已保存到GitHub，网站尚未更新。')})
    for (const name of ['postPublish', 'postUnpublish']) CMS.registerEventListener({name, handler: () => inform(preview ? '本地体验：未修改正式网站。' : '已提交网站更新，请点右上角“发布进度”确认上线结果。')})
    // Always leave the preview pane mounted for the mobile edit/preview tabs.
    localStorage.setItem('cms.right-pane', 'preview')
    welcome.hidden = true
    root.hidden = false
    if (preview) inform('本地体验模式：所有操作只影响当前页面。')
    const backendName = preview ? 'roy-preview' : legacyGithubMode ? 'github' : 'roy-site'
    if (localStorage.getItem('roy-admin-backend') !== backendName) localStorage.removeItem('decap-cms-user')
    localStorage.setItem('roy-admin-backend', backendName)
    cmsInitialized = true
    observeArticleSources(CMS, backendName)
    CMS.init({config: preview ? blogAdminConfig(authURL, true) : legacyGithubMode ? blogAdminConfig(authURL) : siteBlogAdminConfig(authURL)})
    if (!legacyGithubMode) {
      cmsWatchdog = setTimeout(() => loginFailure(new Error('后台初始化超时，请重新加载后台。')), 25000)
      updateView()
    }
    if (preview || !legacyGithubMode) {
      workspaces.hidden = false
      selectWorkspace('articles')
    }
  } catch (error) {
    launched = false
    root.hidden = true
    welcome.hidden = false
    start.disabled = false
    start.textContent = '重新打开写作室 ↗'
    if (!preview) loginFailure(error)
    else {accountStatus.textContent = error instanceof Error ? error.message : '打开失败，请重试。';retry.hidden = false;inform(accountStatus.textContent)}
  }
}
start.addEventListener('click', () => {
  if (awaitingGithubLogin) void signInWithGithub()
  else void launch()
})
if (!authURL && !preview) {
  start.disabled = true
  document.querySelector<HTMLElement>('#admin-setup')!.hidden = false
}
if (preview) {
  start.hidden = false
  start.disabled = false
  accountStatus.textContent = '本地预览模式，不会修改线上数据。'
  start.textContent = '打开本地体验 ↗'
}
if (preview && (location.hash.startsWith('#/collections/') || location.hash.startsWith('#/workflow'))) void launch()
function showGithubLogin() {
  const switchLogin = document.querySelector<HTMLAnchorElement>('#admin-login-method')!
  switchLogin.href = '/admin/'
  switchLogin.title = '切换到主站账号登录'
  switchLogin.setAttribute('aria-label', switchLogin.title)
  account.hidden = true
  document.querySelector<HTMLElement>('#login-title')!.textContent = 'GitHub登录'
  document.querySelector<HTMLElement>('#admin-account-login')!.hidden = false
  document.querySelector<HTMLElement>('#admin-github-login')!.hidden = true
  start.hidden = false
  start.textContent = '使用GitHub登录 ↗'
}

async function signInWithGithub() {
  start.disabled = true
  accountStatus.textContent = '正在打开 GitHub 授权…'
  try {
    const api = await deadline(siteAuthClient(), '登录服务加载超时，请重试。')
    const {data, error} = await deadline(api.auth.signInWithOAuth({
      provider: 'github',
      options: {redirectTo: new URL('/admin/?login=github', location.origin).href, skipBrowserRedirect: true},
    }), 'GitHub 授权加载超时，请重试。')
    if (error || !data.url) throw new Error('无法打开 GitHub 授权。')
    location.assign(data.url)
  } catch {
    accountStatus.textContent = '无法打开 GitHub 授权，请重试或使用主站账号登录。'
    start.disabled = false
  }
}

async function initializeGithubLogin() {
  showGithubLogin()
  start.disabled = true
  const code = query.get('code')
  if (code || query.has('error') || query.has('error_code')) {
    history.replaceState(history.state, '', '/admin/' + location.hash)
    if (code) {
      const exchanged = await deadline(siteAuthClient()
        .then(api => api.auth.exchangeCodeForSession(code)), 'GitHub 授权校验超时。')
        .catch(() => null)
      if (exchanged?.data.session && !exchanged.error) {
        await initializeSiteLogin()
        return
      }
    }
    awaitingGithubLogin = true
    accountStatus.textContent = 'GitHub 授权未完成。请重试，或使用主站账号登录。'
    start.disabled = false
    return
  }
  const settings = await fetch(commentConfig.url + '/auth/v1/settings', {
    headers: {apikey: commentConfig.key}, cache: 'no-store', signal: AbortSignal.timeout(8000),
  })
  if (!settings.ok) throw new Error('无法检查 GitHub 登录设置，请刷新重试或使用主站账号登录。')
  const {external} = await settings.json()
  if (external?.github === true) {
    awaitingGithubLogin = true
    accountStatus.textContent = ''
    start.disabled = false
    return
  }
  // Preserve the existing article login while the site's GitHub provider is not enabled.
  legacyGithubMode = true
  document.body.dataset.loginMode = 'github'
  void launch()
}

async function initializeSiteLogin() {
  awaitingGithubLogin = false
  document.querySelector<HTMLElement>('#login-title')!.textContent = '登录主站账号'
  document.querySelector<HTMLElement>('#admin-github-login')!.hidden = false
  document.querySelector<HTMLElement>('#admin-account-login')!.hidden = true
  start.hidden = true
  account.hidden = false
  document.querySelector('#admin-switch-account')?.addEventListener('click', async () => {
    const api = await siteAuthClient()
    await api.auth.signOut({scope: 'local'})
    accountStatus.textContent = ''
    document.querySelector<HTMLElement>('#admin-switch-account')!.hidden = true
  })
  account.addEventListener('roy-auth-complete', () => { void launch() })
  const api = await deadline(siteAuthClient(), '登录服务加载超时，请重新加载。')
  const {data,error} = await deadline(api.auth.getSession(), '登录会话读取超时，请重新加载。')
  if (error) throw error
  if (!launched) accountStatus.textContent = ''
  if (data.session) void launch()
  api.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' && session && !launched) setTimeout(() => { void launch() }, 0)
    if (event === 'SIGNED_OUT') {
      launched = false
      resetWorkspaces()
      root.hidden = true
      welcome.hidden = false
      account.hidden = false
      start.hidden = true
      updateView()
    }
  })
}

document.body.dataset.adminReady = 'true'
if (!preview) {
  if (githubLogin) void initializeGithubLogin().catch(error => {
    accountStatus.textContent = error instanceof Error ? error.message : '无法完成 GitHub 登录。'
    retry.hidden = false
    start.disabled = false
  })
  else void initializeSiteLogin().catch(loginFailure)
}
