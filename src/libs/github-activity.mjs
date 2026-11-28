import {parse} from 'node-html-parser'
import {validateActivity} from '../../public/shared/github-calendar.mjs'
export {validateActivity}
export function parseGitHubCalendar(html){
 const doc=parse(html);const tooltips=new Map(doc.querySelectorAll('tool-tip[for]').map(node=>[node.getAttribute('for'),node.textContent.trim()]))
 const contributions=doc.querySelectorAll('[data-date][data-level]').map(node=>{
  const text=tooltips.get(node.id)||'';const count=text.match(/^([\d,]+) contributions?\b/i)
  if(!count&&!/^No contributions\b/i.test(text))throw Error('GitHub contribution count missing')
  return {date:node.getAttribute('data-date'),count:count?Number(count[1].replaceAll(',','')):0,level:Number(node.getAttribute('data-level'))}
 }).sort((a,b)=>a.date.localeCompare(b.date)).slice(-365)
 return validateActivity({contributions})
}
export async function refreshActivity(username,previous,{fetchImpl=fetch,now=()=>new Date(),timeout=12000}={}){
 if(!/^[a-z\d][a-z\d-]{0,38}$/i.test(username))throw Error('Invalid GitHub username')
 let saved
 if(previous?.username===username&&Number.isFinite(Date.parse(previous.updatedAt))){
  try{saved={...previous,data:validateActivity(previous.data)}}catch{}
 }
 const updated=(data,source)=>{
  if(saved&&data.contributions.at(-1).date<saved.data.contributions.at(-1).date)throw Error('Stale activity response')
  return {snapshot:{username,updatedAt:now().toISOString(),source,data},updated:true}
 }
 let failure
 try{
  const response=await fetchImpl(`https://github.com/users/${encodeURIComponent(username)}/contributions`,{signal:AbortSignal.timeout(Math.max(timeout,20000)),headers:{Accept:'text/html','User-Agent':'RoyZhao-Website'}})
  if(!response.ok)throw Error(`GitHub HTTP ${response.status}`)
  return updated(parseGitHubCalendar(await response.text()),'github')
 }catch(error){failure=error}
 for(let attempt=0;attempt<2;attempt++){
  try{
   const response=await fetchImpl(`https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(username)}?y=last`,{signal:AbortSignal.timeout(timeout)})
   if(!response.ok)throw Error(`HTTP ${response.status}`)
   return updated(validateActivity(await response.json()),'contributions-api')
  }catch(error){failure=error}
 }
 return {snapshot:saved??null,updated:false,error:failure?.message}
}
