// Files remain the source of truth. No content database or storage service.
export const DEFAULT_BLOG_AUTH_URL = ''

export function siteBlogAdminConfig(authBaseURL) {
  const config = blogAdminConfig(authBaseURL)
  config.backend.name = 'roy-site'
  config.backend.api_root = authBaseURL.replace(/\/$/, '') + '/site/github'
  return config
}

export function blogAdminConfig(authBaseURL, preview = false) {
  return {
    backend: preview ? {name: 'roy-preview'} : {
      name: 'github', repo: import.meta.env?.PUBLIC_SOURCE_REPO || 'your-account/your-site', branch: 'main',
      base_url: authBaseURL, auth_endpoint: 'auth', squash_merges: true,
      commit_messages: {create: 'blog: create {{slug}}', update: 'blog: update {{slug}}', delete: 'blog: delete {{slug}}', uploadMedia: 'blog: upload {{path}}', deleteMedia: 'blog: delete {{path}}'},
    },
    load_config_file: false,
    locale: 'zh_Hans', site_url: import.meta.env?.SITE || 'https://example.com', display_url: import.meta.env?.SITE || 'https://example.com',
    logo_url: '/images/avatar.svg', show_preview_links: false,
    publish_mode: 'editorial_workflow',
    media_folder: 'public/content-assets/blog', public_folder: '/content-assets/blog',
    slug: {encoding: 'ascii', clean_accents: true, sanitize_replacement: '-'},
    collections: [{
      name: 'blog', label: '博客', label_singular: '文章',
      folder: 'src/content/blogs', path: '{{slug}}/index', extension: 'md', format: 'frontmatter',
      create: true, delete: true, slug: 'post-{{year}}-{{month}}-{{day}}-{{hour}}-{{minute}}-{{second}}',
      media_folder: 'images', public_folder: './images',
      preview_path: 'blog/{{slug}}', summary: '{{title}}',
      sortable_fields: ['publishDate', 'title', 'category'],
      view_filters: [{label: '文字', field: 'category', pattern: 'daily'}, {label: '学术', field: 'category', pattern: 'research'}, {label: '技术', field: 'category', pattern: 'tech'}, {label: '旅行', field: 'category', pattern: 'travel'}],
      editor: {preview: true},
      fields: [
        {name: 'title', label: '标题', widget: 'string', pattern: ['^.{1,60}$', '标题请控制在60字以内']},
        {name: 'description', label: '摘要', widget: 'text', pattern: ['^[\\s\\S]{1,160}$', '摘要请控制在160字以内']},
        {name: 'publishDate', label: '文章日期', widget: 'datetime', default: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19), format: 'YYYY-MM-DDTHH:mm:ssZ', picker_utc: false},
        {name: 'category', label: '分类', widget: 'roy-select', default: 'daily', options: [{label: '文字', value: 'daily'}, {label: '学术', value: 'research'}, {label: '技术', value: 'tech'}, {label: '旅行', value: 'travel'}]},
        {name: 'tags', label: '关键词', widget: 'list', required: false, default: []},
        {name: 'heroImage', label: '封面', widget: 'object', required: false, collapsed: true, hint: '阅读页以 16:9 居中裁切填充；列表页根据网格使用宽幅或方形封面。', fields: [
          {name: 'src', label: '图片', widget: 'image', required: false, choose_url: false, media_library: {config: {multiple: false}}},
          {name: 'alt', label: '图片说明', widget: 'string', required: false},
          {name: 'color', widget: 'hidden', required: false},
          {name: 'width', widget: 'hidden', required: false},
          {name: 'height', widget: 'hidden', required: false},
          {name: 'inferSize', widget: 'hidden', required: false},
        ]},
        {name: 'pdfUrl', label: 'PDF 阅读链接', widget: 'string', required: false, hint: '填写 HTTP(S) 链接或以 / 开头的站内 PDF 路径；留空隐藏 Read as PDF 按钮。'},
        {name: 'body', label: '正文', widget: 'roy-markdown'},
        {name: 'comment', label: '允许评论', widget: 'boolean', default: true},
        {name: 'draft', label: '暂不公开', widget: 'boolean', default: false, hint: '发布前请关闭。草稿使用上方“保存”按钮。'},
        {name: 'updatedDate', label: '更新日期', widget: 'datetime', required: false, format: 'YYYY-MM-DDTHH:mm:ssZ', picker_utc: false},
        {name: 'language', widget: 'hidden', required: false},
        {name: 'pixivLink', widget: 'hidden', required: false},
        {name: 'albumDestination', widget: 'hidden', required: false},
        {name: 'notificationRequestId', label: '更新邮件通知', widget: 'roy-update-notice', required: false},
      ],
    }],
  }
}

// CMS date-time inputs are local wall-clock values. Normalize any legacy
// timezone-less value before saving so CI builds read the same instant.
function normalizeEditorDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(value)) return value
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : value
}

export function cleanBlogMetadata(data) {
  const next = {...data}
  for (const field of ['updatedDate', 'language', 'pixivLink', 'pdfUrl']) if (!next[field]) delete next[field]
  next.publishDate = normalizeEditorDate(next.publishDate)
  if (next.updatedDate) next.updatedDate = normalizeEditorDate(next.updatedDate)
  if (!next.notificationRequestId) delete next.notificationRequestId
  if (next.pdfUrl) {
    next.pdfUrl=String(next.pdfUrl).trim()
    if (!next.pdfUrl) delete next.pdfUrl
    else if (!/^https?:\/\//i.test(next.pdfUrl) && !/^\/(?!\/)[^\s\\]*$/.test(next.pdfUrl)) throw new Error('PDF 阅读链接必须是 HTTP(S) 链接或站内绝对路径。')
    else if (/^https?:\/\//i.test(next.pdfUrl)) {
      try { new URL(next.pdfUrl) } catch { throw new Error('PDF 阅读链接格式无效。') }
    }
  }
  next.title = String(next.title || '').trim()
  next.description = String(next.description || '').trim()
  next.tags = [...new Set((next.tags || []).map(tag => String(tag).trim().toLowerCase() === 'travel' ? 'Travel' : String(tag).trim().toLowerCase()).filter(Boolean))]
  if (next.category === 'travel' || next.albumDestination) next.tags = ['Travel', ...next.tags.filter(tag => tag !== 'Travel')]
  if (next.albumDestination) next.category = 'travel'
  if (!next.heroImage?.src) delete next.heroImage
  else {
    next.heroImage = {...next.heroImage}
    for (const [key, value] of Object.entries(next.heroImage)) if (value === '' || value === null || value === undefined) delete next.heroImage[key]
  }
  if (next.updatedDate && new Date(next.updatedDate) < new Date(next.publishDate)) throw new Error('更新日期不能早于文章日期。')
  return next
}
