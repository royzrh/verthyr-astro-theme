import {readFile,writeFile,readdir} from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import sharp from 'sharp'
import {parse} from 'node-html-parser'

// Generate mobile previews from the built images, retaining the full image for zoom.
export async function prepareArticleImages(root) {
  const cache=new Map()
  let pages=0
  async function walk(dir) {
    for(const entry of await readdir(dir,{withFileTypes:true})) {
      const file=path.join(dir,entry.name)
      if(entry.isDirectory())await walk(file)
      else if(entry.name.endsWith('.html'))await processPage(file)
    }
  }
  async function previews(src) {
    if(cache.has(src))return cache.get(src)
    const job=(async()=>{
      const file=path.resolve(root,'.'+src)
      if(!file.startsWith(path.join(root,'assets')+path.sep))return null
      const input=await readFile(file),meta=await sharp(input).metadata()
      if(!meta.width||!meta.height||meta.pages>1||meta.width<=480)return null
      const hash=createHash('sha256').update(input).digest('hex').slice(0,12)
      const variants=[]
      for(const width of [...new Set([Math.min(480,meta.width),Math.min(800,meta.width)])]) {
        const output=await sharp(input).resize({width,withoutEnlargement:true}).webp({quality:82,smartSubsample:true,effort:5}).toBuffer()
        // Never make the browser download a larger preview than the original.
        if(output.length>=input.length)continue
        const name=`article-mobile-${hash}-${width}.webp`
        await writeFile(path.join(root,'assets',name),output)
        variants.push(`/assets/${name} ${width}w`)
      }
      return variants.length?variants.join(', '):null
    })()
    cache.set(src,job)
    return job
  }
  async function processPage(file) {
    const source=await readFile(file,'utf8')
    if(!source.includes('data-article-images'))return
    const doc=parse(source),content=doc.querySelector('#content')
    if(!content)return
    let index=0
    for(const image of content.querySelectorAll('img')) {
      const src=image.getAttribute('src')
      if(!src?.startsWith('/assets/')||image.closest('picture'))continue
      image.setAttribute('data-article-image','')
      if(index++<2)image.setAttribute('loading','eager')
      const srcset=await previews(src)
      if(!srcset)continue
      image.setAttribute('data-zoom-src',src)
      const picture=parse('<picture data-article-picture></picture>').firstChild
      picture.appendChild(parse(`<source media="(max-width: 767px)" srcset="${srcset}" sizes="calc(100vw - 32px)">`).firstChild)
      image.replaceWith(picture)
      picture.appendChild(image)
    }
    await writeFile(file,doc.toString())
    pages++
  }
  // Walking assets first is harmless; only article HTML is transformed.
  await walk(root)
  console.log(`Prepared mobile image previews for ${pages} article pages.`)
}
