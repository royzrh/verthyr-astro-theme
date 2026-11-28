import path from 'node:path'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {slugValid, readAlbum, declarations, hash, safeJSON} from './photo-editor/model.mjs'
import {destinationPage, markdownHTML} from './photo-editor/render.mjs'
import {markdownImageReferences, safeTarget, splitTravelPost, travelSlug} from './travel-sync.mjs'

async function readOptional(file) {
  try { return await readFile(file) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
}

const photoPath = value => /^images\/[\p{L}\p{N}._()/ -]+\.(?:jpe?g|png|webp|avif)$/iu.test(value)
  && !value.split('/').some(part => !part || part === '.' || part === '..')
const encodePath = value => value.split('/').map(encodeURIComponent).join('/')
const isTravelImage = url => /^(?:\/zz\/images\/|\/content-assets\/(?:travel\/images|blog)\/|(?:\.\/)?images\/)/.test(url)

async function albumImage(url, source, album, dist) {
  const decoded = decodeURIComponent(url.split(/[?#]/, 1)[0])
  let relative, original, staged
  if (decoded.startsWith('/zz/')) {
    relative = decoded.slice(4)
    if (!photoPath(relative)) throw new Error('无效的相册图片路径。')
    staged = await readOptional(await safeTarget(album, relative))
    if (!staged) throw new Error(`找不到相册游记图片：${relative}`)
    return relative
  }
  if (decoded.startsWith('/content-assets/')) {
    relative = decoded.startsWith('/content-assets/travel/images/')
      ? decoded.slice('/content-assets/travel/'.length)
      : 'images/' + decoded.slice('/content-assets/blog/'.length)
    if (!photoPath(relative)) throw new Error('无效的博客图片路径。')
    original = await readOptional(await safeTarget(dist, decoded.slice(1)))
    if (decoded.startsWith('/content-assets/travel/images/')) {
      staged = await readOptional(await safeTarget(album, relative))
      if (staged && (!original || original.equals(staged))) return relative
    }
  } else {
    relative = decoded.replace(/^\.\//, '')
    if (!photoPath(relative)) throw new Error('无效的游记图片路径。')
    original = await readOptional(await safeTarget(source, relative))
  }
  if (!original) throw new Error(`找不到博客游记图片：${relative}`)
  const existing = await readOptional(await safeTarget(album, relative))
  if (existing?.equals(original)) return relative
  const name = path.basename(relative).replace(/[^\p{L}\p{N}._-]+/gu, '-')
  const copied = `images/travel-blog/${hash(original).slice(0, 20)}-${name}`
  const file = await safeTarget(album, copied)
  await mkdir(path.dirname(file), {recursive:true})
  await writeFile(file, original)
  return copied
}

async function albumBody(body, source, album, dist) {
  let result = body
  for (const ref of markdownImageReferences(body, isTravelImage).sort((a, b) => b.start - a.start)) {
    const image = await albumImage(ref.url, source, album, dist)
    result = result.slice(0, ref.start) + '/zz/' + encodePath(image) + result.slice(ref.end)
  }
  return result.trim()
}

async function patchTravelEntries(html, changed) {
  const model = readAlbum(html)
  const block = declarations(html).destinations
  const destinations = await Promise.all(block.value.map(async item => {
    const update = changed.get(item.id)
    if (!update) return item
    const {nameZh, nameEn, cover, markdown, markdownEn} = update
    return {...item, nameZh, nameEn, cover, contentZh:await markdownHTML(markdown), contentEn:await markdownHTML(markdownEn)}
  }))
  const source = Object.fromEntries(model.destinations.map(item => {
    const {markdown, markdownEn, comments} = changed.get(item.id) || item
    return [item.id, {markdown, markdownEn, comments}]
  }))
  const updated = html.slice(0, block.start) + safeJSON(destinations) + html.slice(block.end)
  const stored = `<script id="photo-editor-content" type="application/json">${safeJSON(source)}</script>`
  return updated.replace(/<script id="photo-editor-content" type="application\/json">[\s\S]*?<\/script>/g, '')
    .replace('</body>', () => stored + '</body>')
}

// Apply the public version of linked blogs to the staged album. Unpublished
// drafts and independent travel articles can never replace an album journal.
export async function publishLinkedTravelPosts(project, album, dist) {
  const albumIndex = path.join(album, 'index.html')
  const baseline = await readFile(albumIndex, 'utf8')
  const model = readAlbum(baseline)
  const changed = new Map()
  for (const destination of model.destinations) {
    if (!slugValid(destination.id)) throw new Error('目的地 ID 无效。')
    const slug = travelSlug(destination.id)
    const publicEntry = await readOptional(path.join(dist, 'api/content/blog', slug + '.json'))
    if (!publicEntry) continue
    const entry = JSON.parse(publicEntry.toString('utf8'))
    if (entry.editorMetadata?.albumDestination !== destination.id || entry.format !== 'markdown') continue
    const source = path.join(project, 'src/content/blogs', slug)
    const original = {...destination}
    const zh = splitTravelPost(await readFile(path.join(source, 'index.md'), 'utf8'))
    const body = await albumBody(entry.body, source, album, dist)
    if (body) destination.markdown = body
    destination.nameZh = entry.title
    destination.comments = entry.editorMetadata.comment !== false
    const cover = zh.metadata.heroImage?.src
    if (typeof cover === 'string' && isTravelImage(cover)) {
      const bytes = /^(?:\.\/)?images\//.test(cover)
        ? await readOptional(await safeTarget(source, decodeURIComponent(cover.split(/[?#]/, 1)[0]))) : undefined
      const oldCover = await readOptional(await safeTarget(album, destination.cover))
      if (!bytes || !oldCover || !oldCover.equals(bytes)) {
        destination.cover = await albumImage(cover, source, album, dist)
      }
    }
    const english = await readOptional(path.join(source, 'index-en.md'))
    if (english) {
      const en = splitTravelPost(english.toString('utf8'))
      const date = new Date(en.metadata.publishDate).getTime()
      if (en.metadata.albumDestination === destination.id && en.metadata.draft === false && date <= Date.now()) {
        const translation = await albumBody(en.body, source, album, dist)
        if (translation) destination.markdownEn = translation
        destination.nameEn = en.metadata.title
      }
    }
    if (JSON.stringify(destination) !== JSON.stringify(original)) changed.set(destination.id, destination)
  }
  if (!changed.size) return 0

  // Reuse the album's renderers so its navigation, gallery and comments keep
  // their own presentation and the existing shared destination identity.
  const files = new Map()
  for (const filename of ['index.html', 'web se.html']) {
    const file = path.join(album, filename)
    const html = await readOptional(file)
    if (!html) continue
    files.set(file, await patchTravelEntries(html.toString('utf8'), changed))
  }
  for (const [id, destination] of changed) {
    const file = await safeTarget(album, `destinations/${id}/index.html`)
    files.set(file, await destinationPage(model, destination))
  }
  for (const [file, contents] of files) {
    await mkdir(path.dirname(file), {recursive:true})
    await writeFile(file, contents)
  }
  return changed.size
}
