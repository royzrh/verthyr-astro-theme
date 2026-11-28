const files = {
  home: {path:'public/home-page.json', title:'首页'},
  links: {path:'public/links.json', title:'友链'},
  about: {path:'public/about-page.json', title:'关于页'},
}
const utf8 = new TextEncoder()
const decode = new TextDecoder('utf-8', {fatal:true})
const toBase64 = text => btoa(Array.from(utf8.encode(text), byte => String.fromCharCode(byte)).join(''))
const fromBase64 = text => decode.decode(Uint8Array.from(atob(text), char => char.charCodeAt(0)))

function text(value, max, label, required = false) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim()) || value.includes('\0')) {
    throw new Error(`${label}格式不正确或超过长度限制。`)
  }
  return value.trim()
}

function link(value, label, {optional=false, internal=false, mail=false}={}) {
  const url = text(value, 2048, label, !optional)
  if ((!url && optional) || (internal && /^\/(?!\/)[^\s\\\u0000-\u001f]*$/.test(url))
    || (mail && /^mailto:[^\s<>@]+@[^\s<>@]+$/.test(url))) return url
  try {
    const parsed = new URL(url)
    if (/^https?:\/\//i.test(url) && !/[\s\\]/.test(url) && !parsed.username && !parsed.password) return url
  } catch { /* Invalid URL. */ }
  throw new Error(`${label}不是有效网址。`)
}

function avatar(value) {
  if (value === '') return ''
  if (typeof value !== 'string' || value.length > 350000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error('头像文件无效或过大。')
  }
  const bytes = Uint8Array.from(atob(value), char => char.charCodeAt(0))
  const tag = (offset, length) => String.fromCharCode(...bytes.subarray(offset, offset + length))
  const view = new DataView(bytes.buffer)
  let width, height
  if (bytes.length >= 30 && tag(0, 4) === 'RIFF' && tag(8, 4) === 'WEBP' && view.getUint32(4, true) + 8 === bytes.length) {
    if (tag(12, 4) === 'VP8 ' && bytes[23] === 157 && bytes[24] === 1 && bytes[25] === 42) {
      width = view.getUint16(26, true) & 0x3fff
      height = view.getUint16(28, true) & 0x3fff
    } else if (tag(12, 4) === 'VP8L' && bytes[20] === 0x2f) {
      const size = view.getUint32(21, true)
      width = (size & 0x3fff) + 1
      height = ((size >>> 14) & 0x3fff) + 1
    } else if (tag(12, 4) === 'VP8X' && !(bytes[20] & 2)) {
      width = (view.getUint32(23, true) & 0xffffff) + 1
      height = (bytes[27] | bytes[28] << 8 | bytes[29] << 16) + 1
    }
  }
  if (width !== 512 || height !== 512) throw new Error('头像须为512像素的静态WebP。')
  return value
}

function items(value, max) {
  if (!Array.isArray(value) || value.length > max || value.some(item => !item || typeof item !== 'object' || Array.isArray(item))) {
    throw new Error('链接列表格式不正确或条目过多。')
  }
  return value
}

function websiteHistory(value) {
  if (!Array.isArray(value) || value.length > 200) throw new Error('网站历史格式不正确或条目过多。')
  return value.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('网站历史条目格式不正确。')
    const date = text(item.date, 10, '历史日期', true)
    const parsed = new Date(date + 'T00:00:00Z')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10) !== date) throw new Error('请输入有效的历史日期。')
    return {date, description:text(item.description, 2000, '中文历史内容', true), descriptionEn:text(item.descriptionEn ?? '', 2000, '英文历史内容')}
  }).sort((a,b)=>a.date.localeCompare(b.date))
}

export function editPage(page, current, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('内容格式不正确。')
  if (page === 'home') {
    return {
      ...current,
      location:text(input.location, 100, '地点', true),
      locationEn:text(input.locationEn, 100, '英文地点'),
      about:text(input.about, 12000, '首页简介'),
      aboutEn:text(input.aboutEn, 12000, '英文首页简介'),
      avatarWebp:avatar(input.avatarWebp),
    }
  }
  if (page === 'about') {
    return {
      ...current,
      ...(Object.hasOwn(input, 'websiteHistory') ? {websiteHistory:websiteHistory(input.websiteHistory)} : {}),
      headline:text(input.headline, 200, '介绍标题'),
      headlineEn:text(input.headlineEn, 200, '英文介绍标题'),
      about:text(input.about, 12000, '介绍内容'),
      aboutEn:text(input.aboutEn, 12000, '英文介绍内容'),
      links:items(input.links, 30).map(item => ({
        label:text(item.label, 100, '按钮标题', true),
        labelEn:text(item.labelEn, 100, '英文按钮标题'),
        url:link(item.url, '按钮网址', {internal:true,mail:true}),
      })),
    }
  }
  if (page !== 'links' || !current.friends?.length) throw new Error('找不到要更新的友链分组。')
  const [group, ...otherGroups] = current.friends
  const link_list = items(input.links, 200).map(item => ({
    name:text(item.name, 100, '友链名称', true),
    link:link(item.link, '友链网址'),
    avatar:link(item.avatar, '友链头像', {internal:true,optional:true}) || '/favicon/roy-favicon.png',
    intro:text(item.intro, 300, '友链简介'),
    ...(item.rss ? {rss:link(item.rss, 'RSS网址')} : {}),
  }))
  return {...current, friends:[{...group, link_list}, ...otherGroups]}
}

export async function sitePage(request, page, gh, reply) {
  if (!Object.hasOwn(files, page)) return reply({message:'未找到可编辑的页面。'}, 404)
  if (!['GET', 'PUT'].includes(request.method)) return reply({message:'不支持此操作。'}, 405)
  const {path, title} = files[page]
  const endpoint = '/contents/' + path
  const response = await gh(endpoint + '?ref=main')
  if (!response.ok) return reply({message:'无法读取页面源稿，请检查发布服务或稍后重试。'}, 502)
  const current = await response.json()
  const data = JSON.parse(fromBase64(current.content))
  if (request.method === 'GET') return reply({data, revision:current.sha})

  if (Number(request.headers.get('Content-Length')) > 512000) return reply({message:'页面数据过大。'}, 413)
  const body = await request.text()
  if (utf8.encode(body).length > 512000) return reply({message:'页面数据过大。'}, 413)
  let input
  try { input = JSON.parse(body) }
  catch { return reply({message:'请求格式无效。'}, 400) }
  if (!input || input.revision !== current.sha) return reply({message:'页面已在别处更新，请重新载入源稿。'}, 409)
  let updated
  try { updated = editPage(page, data, input.data) }
  catch (error) { return reply({message:error.message}, 400) }
  if (JSON.stringify(data) === JSON.stringify(updated)) return reply({changed:false, revision:current.sha})

  // Contents checks the current blob SHA again atomically. Page editing cannot
  // write any paths through the blog proxy or force-update the branch.
  const saved = await gh(endpoint, {
    method:'PUT',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      branch:'main', sha:current.sha, message:`site: update ${title}`,
      content:toBase64(JSON.stringify(updated, null, 2) + '\n'),
    }),
  })
  if ([409, 422].includes(saved.status)) return reply({message:'页面保存冲突，请重新载入源稿。'}, 409)
  if (!saved.ok) return reply({message:'更新未提交。请检查发布账号的仓库权限后重试。'}, 502)
  const result = await saved.json()
  return reply({changed:true, revision:result.content.sha, commit:result.commit.sha})
}
