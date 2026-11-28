#!/usr/bin/env node
import {readFile,writeFile,mkdir,readdir,stat} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {realpathSync} from 'node:fs'
import {contentSchemas} from '../src/libs/content-schema.mjs'
const scriptRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const root=process.env.CONTENT_ROOT?path.resolve(process.env.CONTENT_ROOT):scriptRoot
const require=createRequire(realpathSync(path.join(scriptRoot,'node_modules/astro/package.json')))
const {parse}=require('yaml'),{z}=require('zod')
const schemas=contentSchemas(z,()=>z.string().min(1))
const reserved=new Set(['all','daily','research','tech','travel','journal','index','page','tags','archives'])
const exists=async file=>{try{await stat(file);return true}catch{return false}}
function validSlug(slug){return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)&&!reserved.has(slug)}
const [command,kind,slug,...options]=process.argv.slice(2)
const fail=message=>{console.error(message);process.exitCode=1}
const option=name=>{const i=options.indexOf(name);return i>=0?options[i+1]:undefined}
async function files(dir){if(!await exists(dir))return [];const out=[];for(const item of await readdir(dir,{withFileTypes:true})){const file=path.join(dir,item.name);if(item.isDirectory())out.push(...await files(file));else if(/^index(?:-en)?\.(md|mdx)$/.test(item.name))out.push(file)}return out}
function frontmatter(source,file){const match=source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);if(!match)throw Error(`${file}: missing YAML frontmatter`);return {data:parse(match[1]),body:source.slice(match[0].length)}}
async function check(){
 let count=0;const failures=[],linked=[]
 for(const kind of ['blog','research']) {
  const base=path.join(root,'src/content',kind==='blog'?'blogs':'research'),seen=new Set()
  for(const file of await files(base))try {
   const rel=path.relative(base,file).split(path.sep).join('/'),id=rel.replace(/\/index(?:-en)?\.(md|mdx)$/,''),en=/\/index-en\./.test(rel)
   if(!id.split('/').every(validSlug))throw Error('folder must use lowercase kebab-case and avoid reserved route names')
   const key=id+(en?':en':':zh');if(seen.has(key))throw Error('both .md and .mdx exist for the same ID/language');seen.add(key)
   const {data,body}=frontmatter(await readFile(file,'utf8'),rel),result=schemas[kind].safeParse(data)
   if(!result.success)throw Error(result.error.issues.map(issue=>`${issue.path.join('.')}: ${issue.message}`).join('; '))
   if(!body.trim())throw Error('article body is empty')
   if(en&&!await exists(path.join(path.dirname(file),'index.md'))&&!await exists(path.join(path.dirname(file),'index.mdx')))throw Error('English translation needs a Chinese index.md or index.mdx in the same folder')
   if(data.heroImage?.src) {
    const src=data.heroImage.src
    if(/^https?:/.test(src))throw Error('heroImage.src must be a local image; put it next to the Markdown file')
    const image=path.resolve(path.dirname(file),src)
    if(!image.startsWith(root+path.sep)||!await exists(image))throw Error(`cover image missing: ${src}`)
   }
   for(const link of result.data.attachments||[])if(link.url.startsWith('/')) {
    const pathname=decodeURIComponent(link.url.split(/[?#]/)[0]);const resource=path.resolve(root,'public','.'+pathname)
    if(!resource.startsWith(path.join(root,'public')+path.sep)||!await exists(resource))throw Error(`attachment missing: public${pathname}`)
   }
   for(const match of body.matchAll(/!?\[[^\]]*\]\(([^\s)]+)(?:\s+[^)]*)?\)/g)) {
    const raw=match[1].replace(/^<|>$/g,'');if(/^(?:https?:|mailto:|tel:|#|\/)/.test(raw))continue
    const target=path.resolve(path.dirname(file),decodeURIComponent(raw.split(/[?#]/)[0]))
    if(!target.startsWith(root+path.sep)||!await exists(target))throw Error(`relative image/file missing: ${raw}`)
   }
   if(kind==='blog'&&data.albumDestination)linked.push({id,lang:en?'en':'zh',destination:data.albumDestination,draft:data.draft===true,file})
   count++
  }catch(error){failures.push(`${path.relative(root,file)}: ${error.message}`)}
 }
 const manifest=path.join(root,'src/data/photography.json')
 if(await exists(manifest))try{
  const album=JSON.parse(await readFile(manifest,'utf8'))
  const ids=new Set(album.destinations.map(d=>d.id))
  if(ids.size!==album.destinations.length)throw Error('Duplicate album destination ID.')
  for(const id of ids){
   const matches=linked.filter(p=>p.destination===id&&p.lang==='zh')
   if(matches.length!==1||matches[0].id!=='travel-'+id)throw Error('Missing or ambiguous canonical journal: '+id)
  }
  for(const p of linked){
   if(p.id!=='travel-'+p.destination)throw Error('Invalid linked article identity: '+p.id)
   if(!ids.has(p.destination)&&!p.draft)throw Error('Withdrawn destination cannot be published independently: '+p.id)
  }
 }catch(error){failures.push('Photography: '+error.message)}
 if(failures.length){for(const error of failures)console.error(error);process.exitCode=1}else console.log(`Content check passed: ${count} files. Full Markdown/MDX rendering and public-route checks are enforced by the site build.`)
}
if(command==='new') {
 if(!['blog','research'].includes(kind)||!slug||!validSlug(slug))fail('Usage: node scripts/content.mjs new blog|research lowercase-slug [--title "Title"] [--category daily|research|tech|travel] [--en]')
 else {
  const en=options.includes('--en'),extension=options.includes('--mdx')?'mdx':'md'
  const dir=path.join(root,'src/content',kind==='blog'?'blogs':'research',slug),target=path.join(dir,`index${en?'-en':''}.${extension}`)
  if(await exists(target)||await exists(target.replace(/\.(md|mdx)$/,(m)=>m==='.md'?'.mdx':'.md')))fail('That content file already exists; nothing was overwritten.')
  else if(en&&!await exists(path.join(dir,'index.md'))&&!await exists(path.join(dir,'index.mdx')))fail('Create the Chinese article first, then add --en.')
  else if(option('--category')&&!['daily','research','tech','travel'].includes(option('--category')))fail('Category must be daily, research, tech, or travel.')
  else {
   let template=await readFile(path.join(root,'templates',kind,`index${en?'-en':''}.md`),'utf8')
   template=template.replace(/^publishDate:.*$/m,`publishDate: ${new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date())}`)
   if(option('--title'))template=template.replace(/^title:.*$/m,`title: ${JSON.stringify(option('--title'))}`)
   if(kind==='blog'&&option('--category'))template=template.replace(/^category:.*$/m,`category: ${option('--category')}`)
   if(kind==='blog'&&option('--category')==='travel')template=template.replace(/^tags:.*$/m,'tags: [Travel]')
   await mkdir(dir,{recursive:true});await writeFile(target,template,{flag:'wx'});console.log(`Created draft: ${target}`)
  }
 }
}else if(command==='check')await check()
else console.log('Create: node scripts/content.mjs new blog|research my-slug [--title "Title"] [--category tech] [--en] [--mdx]\nCheck: node scripts/content.mjs check')
