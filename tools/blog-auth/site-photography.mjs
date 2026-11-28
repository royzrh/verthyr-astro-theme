import {loadPhotography,planPhotography} from '../../src/libs/photography-online.mjs'
const sha=/^[a-f0-9]{40}$/
const decode=b64=>new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(b64.replace(/\s/g,'')),c=>c.charCodeAt(0)))
export async function sitePhotography(request,gh,reply){
 if(!['GET','PUT'].includes(request.method))return reply({message:'不支持此操作。'},405)
 const read=async(path,init)=>{const r=await gh(path,init);if(!r.ok)throw Error('仓库读取或提交失败（'+r.status+'）。');return r.json()}
 try{
  const main=await read('/git/ref/heads/main'),revision=main.object.sha
  if(!sha.test(revision))throw Error('源稿版本无效。')
  const commit=await read('/git/commits/'+revision)
  const tree=await read('/git/trees/'+commit.tree.sha+'?recursive=1')
  if(tree.truncated||!Array.isArray(tree.tree))throw Error('仓库文件索引不完整。')
  const files=new Map(tree.tree.filter(x=>x.type==='blob').map(x=>[x.path,x.sha]))
  const readFile=async path=>{const id=files.get(path);if(!id)return null;const blob=await read('/git/blobs/'+id);if(blob.encoding!=='base64')throw Error('无法读取源稿。');return decode(blob.content)}
  const before=await loadPhotography(readFile)
  if(request.method==='GET')return reply({model:before.model,revision})
  if(Number(request.headers.get('Content-Length'))>18*1024*1024)return reply({message:'上传总量过大，请分批保存。'},413)
  const body=await request.text()
  if(body.length>18*1024*1024)return reply({message:'上传总量过大，请分批保存。'},413)
  let input
  try{input=JSON.parse(body)}catch{return reply({message:'请求格式无效。'},400)}
  if(input?.revision!==revision)return reply({message:'网站源稿已更新，请重新读取后再保存。'},409)
  let plan
  try{plan=await planPhotography(before,input,path=>files.get(path),path=>files.has(path))}catch(e){return reply({message:e.message},400)}
  if(!plan.writes.size)return reply({changed:false,revision,model:before.model})
  if(plan.writes.size>100)return reply({message:'本次变更过多，请分批保存。'},400)
  const post=(path,data)=>read(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  const blobs=new Map(),entries=[]
  for(const [path,value] of plan.writes){
   let id=value.sha
   if(value.base64){if(!blobs.has(value.base64)){const b=await post('/git/blobs',{content:value.base64,encoding:'base64'});blobs.set(value.base64,b.sha)}id=blobs.get(value.base64)}
   if(value.text!==undefined){entries.push({path,mode:'100644',type:'blob',content:value.text});continue}
   if(!sha.test(id||''))throw Error('图片源文件不存在。')
   entries.push({path,mode:'100644',type:'blob',sha:id})
  }
  const newTree=await post('/git/trees',{base_tree:commit.tree.sha,tree:entries})
  const saved=await post('/git/commits',{message:'site: update photography and travel journals',tree:newTree.sha,parents:[revision]})
  const update=await gh('/git/refs/heads/main',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({sha:saved.sha,force:false})})
  if([409,422].includes(update.status))return reply({message:'网站已有其他更新，未覆盖原有内容，请重新读取。'},409)
  if(!update.ok)throw Error('提交未能更新正式分支。')
  return reply({changed:true,revision:saved.sha,model:plan.model})
 }catch(e){return reply({message:e.message||'相册发布服务暂时不可用。'},502)}
}
