// Site sessions authorize a narrowly scoped GitHub proxy. Repository credentials
// stay on the Worker; blog content stays in Git, not in the account database.
import {sitePage} from './site-pages.mjs'
import {sitePhotography} from './site-photography.mjs'

class Failure extends Error {constructor(status,message){super(message);this.status=status}}
const reject=(status,message)=>{throw new Failure(status,message)}
const shaPattern=/^[a-f0-9]{40}$/
const cmsBranch=/^cms\/blog\/[a-zA-Z0-9_-]+(?:\/index)?$/
const metadataPath=path=>path==='README.md'||/^blog\/[a-zA-Z0-9_-]+(?:\/index)?\.json$/.test(path)
export function blogPath(path){
 if(typeof path!=='string'||path.includes('..')||/[\\\x00-\x1f]/.test(path))return false
 return /^src\/content\/blogs\/[a-zA-Z0-9_-]+\/index\.md$/.test(path)||/^(?:src\/content\/blogs\/[a-zA-Z0-9_-]+\/images|public\/content-assets\/blog)\/[\w .()\u0080-\uffff-]+\.(?:png|jpe?g|webp|gif|avif)$/i.test(path)
}
function rewrite(value,base){
 if(typeof value==='string')return value.replaceAll('https://api.github.com/',base+'/')
 if(Array.isArray(value))return value.map(v=>rewrite(v,base))
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,rewrite(v,base)]))
 return value
}
export async function sitePublisher(request,env){
 const origin=env.CMS_ORIGIN?new URL(env.CMS_ORIGIN).origin:'https://example.com'
 const requestOrigin=request.headers.get('Origin')
 const allowedOrigins=new Set([origin,...String(env.CMS_ALLOWED_ORIGINS||'').split(',').map(value=>value.trim()).filter(Boolean)])
 const cors={'Access-Control-Allow-Origin':allowedOrigins.has(requestOrigin)?requestOrigin:origin,'Access-Control-Allow-Methods':'GET,POST,PATCH,PUT,DELETE,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,Accept,If-None-Match','Access-Control-Expose-Headers':'Link,ETag','Vary':'Origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
 const reply=(data,status=200,extra={})=>new Response(data===null?null:JSON.stringify(data),{status,headers:{...cors,...extra,...(data===null?{}:{'Content-Type':'application/json'})}})
 try{
  if(requestOrigin&&!allowedOrigins.has(requestOrigin))reject(403,'不允许的来源。')
  if(request.method==='OPTIONS')return reply(null,204)
  if(!env.CMS_ORIGIN||!env.SUPABASE_URL||!env.SUPABASE_PUBLISHABLE_KEY||!env.BLOG_GITHUB_TOKEN||!env.SOURCE_REPO||!env.ALLOWED_GITHUB_LOGIN)reject(503,'发布服务尚未配置完成。')
  const token=request.headers.get('Authorization')?.match(/^(?:Bearer|token) ([A-Za-z0-9._-]+)$/i)?.[1]
  if(!token)reject(401,'请先登录主站。')
  const accountHeaders={apikey:env.SUPABASE_PUBLISHABLE_KEY,Authorization:`Bearer ${token}`,'Content-Type':'application/json'}
  // This existing database function is the authority for the same four Moments
  // publishers, including verified email and revocation. Never trust client roles.
  const allowed=await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/roy_moments_can_publish`,{method:'POST',headers:accountHeaders,body:'{}',signal:AbortSignal.timeout(15000)})
  if(!allowed.ok)reject(allowed.status===401?401:403,'登录已过期或没有发布权限。')
  if(await allowed.json()!==true)reject(403,'此账号没有发布权限。')
  const url=new URL(request.url)
  if(url.pathname==='/site/session'&&request.method==='GET')return reply({allowed:true})
  const prefix=`/repos/${env.SOURCE_REPO}`
  const githubHeaders={Authorization:`Bearer ${env.BLOG_GITHUB_TOKEN}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'royzhao-site-publisher'}
  // Workers supports manual/follow only. Reject redirects explicitly so the
  // repository credential can never follow a redirect to another destination.
  const gh=async(path,init={})=>{
   const response=await fetch('https://api.github.com'+prefix+path,{...init,headers:{...githubHeaders,...init.headers},redirect:'manual',signal:AbortSignal.timeout(20000)})
   if(response.status>=300&&response.status<400&&response.status!==304)reject(502,'仓库地址发生变化，请联系管理员。')
   return response
  }
  if(url.pathname==='/site/photography')return await sitePhotography(request,gh,reply)
  const page=url.pathname.match(/^\/site\/pages\/([a-z]+)$/)?.[1]
  if(page)return await sitePage(request,page,gh,reply)
  if(!url.pathname.startsWith('/site/github/'))reject(404,'Not found')
  const endpoint=decodeURIComponent(url.pathname.slice('/site/github'.length))
  if(endpoint.split('/').some(segment=>segment==='..'||segment==='.')||endpoint.includes('\\')||/[\x00-\x1f]/.test(endpoint))reject(400,'无效路径。')
  if(request.method==='GET'&&(endpoint==='/user'||endpoint===`/users/${env.ALLOWED_GITHUB_LOGIN}`))return reply({id:1,login:env.ALLOWED_GITHUB_LOGIN,name:'网站管理员',email:'blog-publisher@users.noreply.github.com',avatar_url:'https://example.com/favicon/roy-favicon.png'})
  if(endpoint!==prefix&&!endpoint.startsWith(prefix+'/'))reject(403,'只能访问博客源码仓库。')
  const path=endpoint.slice(prefix.length)
  const read=async path=>{const r=await gh(path);if(!r.ok)reject(r.status===404?404:502,'无法核对仓库状态，请刷新后重试。');return r.json()}
  // The merged album owns destination IDs; the CMS may edit their Markdown,
  // but may not remove or reassign the association from a blog-only commit.
  const verifyTravelLinks=async(files,mainSha,headSha)=>{
   const pattern=/^src\/content\/blogs\/travel-([a-z0-9]+(?:-[a-z0-9]+)*)\/index\.md$/
   const candidates=files.filter(f=>pattern.test(f.filename)||pattern.test(f.previous_filename||''))
   if(!candidates.length)return
   const manifestResponse=await gh('/contents/src/data/photography.json?ref='+mainSha)
   if(manifestResponse.status===404)return // legacy separate album, unchanged authorization
   if(!manifestResponse.ok)reject(502,'无法核对相册关联，请稍后重试。')
   const decode=file=>{if(file.encoding!=='base64'||typeof file.content!=='string')reject(502,'无法读取相册关联源文件。');return new TextDecoder().decode(Uint8Array.from(atob(file.content.replace(/\s/g,'')),c=>c.charCodeAt(0)))}
   let manifest
   try{manifest=JSON.parse(decode(await manifestResponse.json()))}catch{reject(502,'相册关联数据无法读取。')}
   if(!Array.isArray(manifest.destinations))reject(502,'相册关联数据格式错误。')
   const ids=new Set(manifest.destinations.map(d=>d.id))
   for(const file of candidates){
    const previous=pattern.exec(file.previous_filename||file.filename),current=pattern.exec(file.filename)
    if(previous&&ids.has(previous[1])&&(file.status==='removed'||file.previous_filename&&file.previous_filename!==file.filename))reject(409,'此游记仍关联相册，请使用相册编辑器撤回目的地，不能直接删除或移动。')
    if(!current||!ids.has(current[1]))continue
    const source=await read('/contents/'+file.filename+'?ref='+headSha)
    const content=decode(source)
    const front=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content)
    const identities=front?[...front[1].matchAll(/^albumDestination\s*:\s*(?:"([a-z0-9-]+)"|'([a-z0-9-]+)'|([a-z0-9-]+))\s*$/gm)]:[]
    if(identities.length!==1||(identities[0][1]||identities[0][2]||identities[0][3])!==current[1])reject(409,'游记的相册关联标识不能修改。')
   }
  }
  const safeCommit=async sha=>{
   if(!shaPattern.test(sha||''))reject(400,'无效提交。')
   const main=await read('/git/ref/heads/main')
   if(main.object.sha===sha)return {status:'identical'}
   const comparison=await read(`/compare/${main.object.sha}...${sha}`)
   if(!['ahead','diverged'].includes(comparison.status)||!Array.isArray(comparison.files)||comparison.files.length>=300)reject(403,'提交范围无法安全核对。')
   if(comparison.files.some(file=>!blogPath(file.filename)||(file.previous_filename&&!blogPath(file.previous_filename))))reject(403,'只能修改博客文章和配图。')
   await verifyTravelLinks(comparison.files,main.object.sha,sha)
   return comparison
  }
  const safeMetadata=async sha=>{
   if(!shaPattern.test(sha||''))reject(400,'无效提交。')
   const commit=await read(`/git/commits/${sha}`)
   const tree=await read(`/git/trees/${commit.tree.sha}?recursive=1`)
   if(tree.truncated||!Array.isArray(tree.tree)||tree.tree.some(item=>item.type==='blob'?!metadataPath(item.path):item.type!=='tree'||!/^blog(?:\/[a-zA-Z0-9_-]+)?$/.test(item.path)))reject(403,'无效的编辑状态数据。')
  }
  const safeRef=async(ref,sha,force=false,create=false)=>{
   if(ref==='refs/meta/_decap_cms'){await safeMetadata(sha);return}
   if(ref==='refs/heads/main'){
    if(create||force)reject(403,'不能创建、删除或强制覆盖正式分支。')
    if((await safeCommit(sha)).status==='diverged')reject(409,'网站已有更新，请重新保存。')
    return
   }
   if(!ref.startsWith('refs/heads/')||!cmsBranch.test(ref.slice('refs/heads/'.length)))reject(403,'只能修改博客编辑分支。')
   await safeCommit(sha)
  }
  const safePull=async number=>{
   const pr=await read(`/pulls/${number}`)
   if(pr.base?.ref!=='main'||pr.head?.repo?.full_name!==env.SOURCE_REPO||!cmsBranch.test(pr.head?.ref||''))reject(403,'只能管理博客发布请求。')
   await safeCommit(pr.head.sha);return pr
  }
  const safeIssue=async number=>{
   const issue=await read(`/issues/${number}`)
   if(issue.pull_request){await safePull(number);return issue}
   if(!issue.labels?.some(label=>label.name==='decap-cms-notes')||!issue.labels?.some(label=>label.name==='collection:blog'))reject(403,'只能管理博客备注。')
   return issue
  }
  let data
  if(!['GET','DELETE'].includes(request.method)){
   if(Number(request.headers.get('Content-Length'))>20*1024*1024)reject(413,'文件过大，请先压缩。')
   const raw=await request.text();if(raw.length>20*1024*1024)reject(413,'文件过大，请先压缩。')
   try{data=JSON.parse(raw)}catch{reject(400,'无效请求。')}
   if(!data||Array.isArray(data)||typeof data!=='object')reject(400,'无效请求。')
  }
  if(request.method==='GET'){
   // No account, collaborator, workflow, secret, deployment or repository-setting APIs.
   if(path&&!/^\/(?:git\/(?:refs?|matching-refs|trees|blobs|commits)(?:\/|$)|contents(?:\/|$)|branches(?:\/|$)|commits(?:\/|$)|compare\/|pulls(?:\/|$)|issues(?:\/|$)|labels(?:\/|$))/.test(path))reject(403,'不支持此操作。')
  }else if(request.method==='POST'&&path==='/git/blobs'){
   if(!['base64','utf-8','utf8'].includes(data.encoding)||typeof data.content!=='string')reject(400,'无效文件。')
  }else if(request.method==='POST'&&path==='/git/trees'){
   if(!Array.isArray(data.tree)||!data.tree.length||data.tree.length>250||data.tree.some(item=>!['100644','100755'].includes(item.mode)||item.type!=='blob'||(!blogPath(item.path)&&!metadataPath(item.path))||(item.sha!==null&&!shaPattern.test(item.sha||''))))reject(403,'只能修改博客文章、配图和编辑状态。')
  }else if(request.method==='POST'&&path==='/git/commits'){
   if(!shaPattern.test(data.tree||'')||!Array.isArray(data.parents)||data.parents.length>2||data.parents.some(sha=>!shaPattern.test(sha)))reject(400,'无效提交。')
   // Do not forward caller-supplied identities or unverified email addresses.
   delete data.author;delete data.committer;delete data.signature
  }else if(request.method==='POST'&&path==='/git/refs'){
   await safeRef(data.ref,data.sha,false,true)
  }else if(request.method==='PATCH'&&path.startsWith('/git/refs/')){
   await safeRef('refs/'+path.slice('/git/refs/'.length),data.sha,Boolean(data.force));
  }else if(request.method==='DELETE'&&path.startsWith('/git/refs/heads/')){
   if(!cmsBranch.test(path.slice('/git/refs/heads/'.length)))reject(403,'只能删除博客编辑分支。')
  }else if(request.method==='POST'&&path==='/pulls'){
   const owner=env.SOURCE_REPO.split('/')[0]
   if(typeof data.head==='string'&&data.head.startsWith(owner+':'))data.head=data.head.slice(owner.length+1)
   if(data.base!=='main'||!cmsBranch.test(data.head||''))reject(403,'无效的博客发布分支。')
   const head=await read('/git/ref/heads/'+data.head);await safeCommit(head.object.sha)
   data={title:String(data.title||'博客更新'),body:String(data.body||''),head:data.head,base:'main',draft:Boolean(data.draft)}
  }else if(request.method==='PUT'&&/^\/pulls\/\d+\/merge$/.test(path)){
   const pr=await safePull(path.split('/')[2]);if(data.sha&&data.sha!==pr.head.sha)reject(409,'草稿已有更新，请重新发布。')
   data={sha:pr.head.sha,merge_method:'squash',commit_title:'Publish blog update',commit_message:String(data.commit_message||'')}
  }else if(request.method==='PATCH'&&/^\/pulls\/\d+$/.test(path)){
   await safePull(path.split('/')[2]);data=Object.fromEntries(Object.entries(data).filter(([key])=>['state','title','body'].includes(key)))
  }else if(request.method==='POST'&&path==='/issues'){
   if(!String(data.title||'').startsWith('Notes: ')||!data.labels?.includes('decap-cms-notes')||!data.labels?.includes('collection:blog'))reject(403,'只能创建博客备注。')
   data={title:data.title,body:String(data.body||''),labels:['decap-cms-notes','collection:blog']}
  }else if(/^\/issues\/\d+(?:\/labels(?:\/[^/]+)?|\/comments)?$/.test(path)&&['POST','PATCH','PUT','DELETE'].includes(request.method)){
   await safeIssue(path.split('/')[2])
   if(path.includes('/labels')){const labels=Array.isArray(data)?data:data?.labels;if(labels&&labels.some(label=>!/^decap-cms(?:\/|$|-notes$)|^collection:blog$/.test(label)))reject(403,'只能设置博客编辑状态。')}
   else if(request.method==='PATCH')data=Object.fromEntries(Object.entries(data).filter(([key])=>['state','title','body'].includes(key)))
  }else if(/^\/issues\/comments\/\d+$/.test(path)&&['PATCH','DELETE'].includes(request.method)){
   const comment=await read(path);const issueNumber=new URL(comment.issue_url).pathname.split('/').pop();await safeIssue(issueNumber)
   if(data)data={body:String(data.body||'')}
  }else reject(403,'不支持此操作。')
  const forwardedHeaders={'Content-Type':'application/json',Accept:request.headers.get('Accept')||'application/vnd.github+json'}
  if(request.method==='GET'&&request.headers.has('If-None-Match'))forwardedHeaders['If-None-Match']=request.headers.get('If-None-Match')
  const response=await gh(path+url.search,{method:request.method,...(data?{body:JSON.stringify(data)}:{}),headers:forwardedHeaders})
  const extra={};const link=response.headers.get('Link');const apiBase=url.origin+'/site/github'
  if(link)extra.Link=link.replaceAll('https://api.github.com',apiBase)
  if(response.headers.has('ETag'))extra.ETag=response.headers.get('ETag')
  if([204,304].includes(response.status))return reply(null,response.status,extra)
  if(!response.headers.get('Content-Type')?.includes('json'))return new Response(response.body,{status:response.status,headers:{...cors,...extra,'Content-Type':response.headers.get('Content-Type')||'application/octet-stream'}})
  const text=await response.text()
  try{return reply(rewrite(JSON.parse(text),apiBase),response.status,extra)}catch{return new Response(text,{status:response.status,headers:{...cors,'Content-Type':response.headers.get('Content-Type')||'application/octet-stream'}})}
 }catch(error){return reply({message:error instanceof Failure?error.message:'发布服务暂时无法连接，请稍后重试。'},error instanceof Failure?error.status:502)}
}
