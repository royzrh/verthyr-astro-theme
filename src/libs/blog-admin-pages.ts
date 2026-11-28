import originalAvatar from '@/assets/avatar.webp'
import {sitePublisherToken} from './blog-site-backend'

type Page = 'home' | 'links' | 'about'
type Values = Record<string, string>
type Draft = {revision: string; fields: Values; links: Values[]; websiteHistory: Values[]; avatarWebp: string; dirty: boolean}
type Field = {name: string; label: string; limit: number; multiline?: boolean; required?: boolean; type?: 'date'}

const homeFields: Field[] = [
  {name:'location', label:'地点', limit:100, required:true},
  {name:'locationEn', label:'英文地点', limit:100},
  {name:'about', label:'首页介绍', limit:12000, multiline:true},
  {name:'aboutEn', label:'英文首页介绍', limit:12000, multiline:true},
]
const aboutFields: Field[] = [
  {name:'headline', label:'介绍标题', limit:200},
  {name:'headlineEn', label:'英文介绍标题', limit:200},
  {name:'about', label:'介绍内容', limit:12000, multiline:true},
  {name:'aboutEn', label:'英文介绍内容', limit:12000, multiline:true},
]
const friendFields: Field[] = [
  {name:'name', label:'名称', limit:100, required:true},
  {name:'link', label:'网站地址', limit:2048, required:true},
  {name:'avatar', label:'头像地址', limit:2048},
  {name:'intro', label:'简介', limit:300},
  {name:'rss', label:'RSS地址', limit:2048},
]
const contactFields: Field[] = [
  {name:'label', label:'按钮标题', limit:100, required:true},
  {name:'labelEn', label:'英文按钮标题', limit:100},
  {name:'url', label:'按钮网址', limit:2048, required:true},
]
const historyFields: Field[] = [
  {name:'date', label:'日期', limit:10, required:true, type:'date'},
  {name:'description', label:'中文历史内容', limit:2000, multiline:true, required:true},
  {name:'descriptionEn', label:'英文历史内容（选填）', limit:2000, multiline:true},
]
const routes = {home:'/home-page.json', links:'/links.json', about:'/about-page.json'}

async function prepareAvatar(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/avif'].includes(file.type) || file.size > 15_000_000) {
    throw new Error('请选择小于15MB的PNG、JPEG、WebP或AVIF图片。')
  }
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const size = Math.min(image.naturalWidth, image.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const context = canvas.getContext('2d')
    if (!context || !size) throw new Error('无法处理这张图片。')
    context.drawImage(image, (image.naturalWidth - size) / 2, (image.naturalHeight - size) / 2, size, size, 0, 0, 512, 512)
    const encoded = canvas.toDataURL('image/webp', .82)
    if (!encoded.startsWith('data:image/webp;base64,') || encoded.length > 350000) throw new Error('头像转码失败或文件过大。')
    return encoded.split(',')[1]
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function setupAdminPages(preview: boolean, authURL: string) {
  const panel = document.querySelector<HTMLElement>('#admin-pages-panel')!
  const form = panel.querySelector<HTMLFormElement>('form')!
  const fields = form.querySelector<HTMLFieldSetElement>('fieldset')!
  const status = panel.querySelector<HTMLElement>('#admin-pages-status')!
  const publish = panel.querySelector<HTMLButtonElement>('.admin-page-publish')!
  const actions = panel.querySelector<HTMLElement>('.admin-page-actions')!
  const actionStatus = panel.querySelector<HTMLElement>('.admin-page-action-status')!
  const reload = panel.querySelector<HTMLButtonElement>('#admin-pages-reload')!
  const tabs = [...panel.querySelectorAll<HTMLButtonElement>('[data-edit-page]')]
  const drafts = new Map<Page, Draft>()
  let active: Page = 'home'
  let pending: AbortController | undefined
  let busy = false

  function refreshControls() {
    const dirty = drafts.get(active)?.dirty ?? false
    tabs.forEach(tab => {
      tab.disabled = busy
      tab.setAttribute('aria-pressed', String(tab.dataset.editPage === active))
    })
    publish.disabled = busy || !dirty
    publish.hidden = form.hidden
    actions.hidden = form.hidden && reload.hidden
    actionStatus.dataset.dirty = String(dirty)
    actionStatus.textContent = busy ? '正在处理…' : dirty ? '有未保存的修改' : form.hidden ? '' : '所有修改已保存'
    publish.textContent = preview ? '保存本地预览' : '发布页面更新'
    fields.disabled = busy
    reload.disabled = busy
    reload.textContent = dirty ? '放弃修改并重新读取' : '重新读取'
  }

  function field(spec: Field, values: Values, draft: Draft) {
    const label = document.createElement('label')
    label.textContent = spec.label
    const input = document.createElement(spec.multiline ? 'textarea' : 'input')
    if (input instanceof HTMLTextAreaElement) input.rows = 5
    if (input instanceof HTMLInputElement && spec.type) input.type = spec.type
    input.value = values[spec.name] || ''
    input.maxLength = spec.limit
    input.required = !!spec.required
    input.addEventListener('input', () => {
      values[spec.name] = input.value
      draft.dirty = true
      refreshControls()
    })
    label.append(input)
    return label
  }

  function button(label: string, handler: () => void) {
    const control = document.createElement('button')
    control.type = 'button'
    control.textContent = label
    control.addEventListener('click', handler)
    return control
  }

  function renderAvatar(draft: Draft) {
    const container = document.createElement('div')
    container.className = 'admin-page-avatar'
    const image = document.createElement('img')
    image.alt = '首页头像预览'
    image.src = draft.avatarWebp ? 'data:image/webp;base64,' + draft.avatarWebp
      : typeof originalAvatar === 'string' ? originalAvatar : originalAvatar.src
    const label = document.createElement('label')
    label.textContent = '首页头像（上传后居中裁成正方形）'
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/webp,image/avif'
    input.addEventListener('change', async () => {
      const file = input.files?.[0]
      if (!file) return
      busy = true
      refreshControls()
      try {
        const prepared = await prepareAvatar(file)
        if (drafts.get('home') !== draft) return
        draft.avatarWebp = prepared
        draft.dirty = true
        status.textContent = ''
        render(draft)
      } catch (error) {
        if (drafts.get('home') === draft) status.textContent = error instanceof Error ? error.message : '头像处理失败。'
      } finally {
        busy = false
        refreshControls()
      }
    })
    label.append(input)
    container.append(image, label)
    if (draft.avatarWebp) container.append(button('恢复原头像', () => {
      draft.avatarWebp = ''
      draft.dirty = true
      render(draft)
    }))
    return container
  }

  function render(draft: Draft) {
    fields.replaceChildren()
    if (active === 'home') fields.append(renderAvatar(draft))
    if (active !== 'links') {
      const grid = document.createElement('div')
      grid.className = 'admin-page-grid'
      grid.append(...(active === 'home' ? homeFields : aboutFields).map(spec => field(spec, draft.fields, draft)))
      fields.append(grid)
    }
    if (active !== 'home') {
      const heading = document.createElement('h2')
      heading.textContent = active === 'links' ? '友链列表' : '找到我'
      const choice = active === 'links' ? friendFields : contactFields
      const add = button(active === 'links' ? '新增友链' : '新增按钮', () => {
        draft.links.push({})
        draft.dirty = true
        render(draft)
        fields.querySelector<HTMLElement>('.admin-page-entry:last-of-type input')?.focus()
      })
      add.disabled = draft.links.length >= (active === 'links' ? 200 : 30)
      fields.append(heading)
      for (const [index, item] of draft.links.entries()) {
        const entry = document.createElement('div')
        entry.className = 'admin-page-entry admin-page-grid'
        const remove = button('删除', () => {
          draft.links.splice(index, 1)
          draft.dirty = true
          render(draft)
        })
        remove.setAttribute('aria-label', '删除 ' + (item.name || item.label || `第 ${index + 1} 项`))
        entry.append(...choice.map(spec => field(spec, item, draft)), remove)
        fields.append(entry)
      }
      fields.append(add)
    }
    if (active === 'about') {
      const heading = document.createElement('h2')
      heading.textContent = '关于本站 · 网站历史'
      const hint = document.createElement('p')
      hint.textContent = '可留空；发布后按日期从早到晚显示，英文内容未填写时沿用中文。链接格式：[文字](https://网址) 或 [文字](/站内路径/)。'
      fields.append(heading, hint)
      for (const [index, item] of draft.websiteHistory.entries()) {
        const entry = document.createElement('div')
        entry.className = 'admin-page-entry admin-page-grid'
        const remove = button('删除历史', () => {
          draft.websiteHistory.splice(index, 1)
          draft.dirty = true
          render(draft)
        })
        remove.setAttribute('aria-label', '删除历史 ' + (item.date || (index + 1)))
        entry.append(...historyFields.map(spec => field(spec, item, draft)), remove)
        fields.append(entry)
      }
      const add = button('新增网站历史', () => {
        draft.websiteHistory.push({date:'',description:'',descriptionEn:''})
        draft.dirty = true
        render(draft)
        fields.querySelectorAll<HTMLInputElement>('input[type=date]')[draft.websiteHistory.length-1]?.focus()
      })
      add.disabled = draft.websiteHistory.length >= 200
      fields.append(add)
    }
    form.hidden = false
    reload.hidden = false
    refreshControls()
  }

  async function request(page: Page, signal: AbortSignal, draft?: Draft) {
    if (preview) {
      if (draft) return {revision:draft.revision, changed:true}
      const response = await fetch(routes[page], {signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])})
      if (!response.ok) throw new Error('未能读取本地页面数据。')
      return {revision:'preview', data:await response.json()}
    }
    const token = await sitePublisherToken()
    const response = await fetch(authURL.replace(/\/$/, '') + '/site/pages/' + page, {
      method:draft ? 'PUT' : 'GET', signal:AbortSignal.any([signal,AbortSignal.timeout(30000)]), cache:'no-store',
      headers:{Authorization:`Bearer ${token}`, ...(draft ? {'Content-Type':'application/json'} : {})},
      ...(draft ? {body:JSON.stringify({
        revision:draft.revision,
        data:{...draft.fields, avatarWebp:draft.avatarWebp, links:draft.links.map(item =>
          Object.fromEntries((page === 'links' ? friendFields : contactFields).map(spec => [spec.name, item[spec.name] || ''])) ),
          ...(page === 'about' ? {websiteHistory:draft.websiteHistory.map(item => Object.fromEntries(historyFields.map(spec => [spec.name, item[spec.name] || ''])))} : {})},
      })} : {}),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.message || '未能连接页面发布服务。')
    return result
  }

  async function select(page: Page, fresh = false) {
    if (busy) return
    pending?.abort()
    active = page
    status.textContent = ''
    const existing = drafts.get(page)
    if (existing && !fresh) { render(existing); return }
    form.hidden = reload.hidden = true
    refreshControls()
    const controller = new AbortController()
    pending = controller
    status.textContent = '正在读取页面…'
    try {
      const {revision, data} = await request(page, controller.signal)
      if (controller.signal.aborted) return
      const specs = page === 'home' ? homeFields : page === 'about' ? aboutFields : []
      const links = page === 'links' ? data.friends[0].link_list.map((item: Values) => ({...item, rss:item.rss || item.feed || ''})) : data.links || []
      const draft = {revision, fields:Object.fromEntries(specs.map(spec => [spec.name, data[spec.name] || ''])), avatarWebp:data.avatarWebp || '', links, websiteHistory:page === 'about' && Array.isArray(data.websiteHistory) ? data.websiteHistory.map((item: Values) => ({...item})) : [], dirty:false}
      drafts.set(page, draft)
      status.textContent = ''
      render(draft)
    } catch (error) {
      if (controller.signal.aborted) return
      status.textContent = error instanceof Error ? error.message : '无法读取页面。'
      reload.hidden = false
      refreshControls()
    }
  }

  tabs.forEach(tab => tab.addEventListener('click', () => { void select(tab.dataset.editPage as Page) }))
  reload.addEventListener('click', () => {
    if (drafts.get(active)?.dirty && !window.confirm('放弃当前页面未保存的修改并重新读取？')) return
    void select(active, true)
  })
  form.addEventListener('submit', async event => {
    event.preventDefault()
    const draft = drafts.get(active)
    if (busy || !draft?.dirty) return
    const controller = new AbortController()
    pending = controller
    busy = true
    refreshControls()
    status.textContent = preview ? '正在保存预览…' : '正在提交发布…'
    try {
      const result = await request(active, controller.signal, draft)
      if (controller.signal.aborted) return
      draft.revision = result.revision
      draft.dirty = false
      status.textContent = preview ? '预览已保存在本页，未提交到GitHub。' : result.changed ? '更新已提交，请在「发布进度」查看部署。' : '内容没有变动。'
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error instanceof Error ? error.message : '发布失败，请重试。'
    } finally {
      busy = false
      refreshControls()
    }
  })

  return {
    show() { panel.hidden = false; void select(active) },
    hide() { panel.hidden = true },
    reset() {
      pending?.abort()
      panel.hidden = form.hidden = reload.hidden = actions.hidden = true
      drafts.clear()
      fields.replaceChildren()
      status.textContent = ''
      active = 'home'
    },
  }
}
