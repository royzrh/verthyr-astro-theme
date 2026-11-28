import {commentConfig} from './comment-config'
import {siteAuthClient} from './site-auth-client'

type Day = {day:string; visits:number}
const widgets = [...document.querySelectorAll<HTMLElement>('[data-visit-calendar]')]
const aboutWidgets = [...document.querySelectorAll<HTMLElement>('[data-about-blog]')]
const live = import.meta.env.PUBLIC_ENABLE_VISITS==='true' && location.protocol === 'https:'
async function rpc(name:string,token?:string) {
  const response=await fetch(`${commentConfig.url}/rest/v1/rpc/${name}`, {
    method:'POST',headers:{apikey:commentConfig.key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:'{}',signal:AbortSignal.timeout(12000),cache:'no-store'
  })
  if(!response.ok) throw new Error('Visit statistics unavailable')
  return response.json()
}
// The database records visitors atomically and enforces daily IP and shared admin quotas.
async function visitToken() {
  let hasSession=false
  try {hasSession=Boolean(localStorage.getItem('hands-auth'))} catch {}
  if(!hasSession)return undefined
  const client=await siteAuthClient()
  const {data,error}=await client.auth.getSession()
  if(error)throw error
  return data.session?.access_token
}
async function recordVisit() {
  // Never count a signed-in visitor as anonymous merely because auth failed.
  try {return await rpc('roy_top_record_visit',await visitToken())}
  catch {return rpc('roy_top_get_visits')}
}
const windows:Record<string,{uv:string;accounts:string}> = {
  today_visits:{uv:'today_uv',accounts:'today_accounts'},
  yesterday_visits:{uv:'yesterday_uv',accounts:'yesterday_accounts'},
}
function localDay() {return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
function render(widget:HTMLElement, rows:Day[],total:number) {
  const en=widget.dataset.en==='true'
  const today=localDay()
  const end=new Date(`${today}T00:00:00Z`)
  const start=new Date(end); start.setUTCDate(start.getUTCDate()-364-start.getUTCDay())
  const data=new Map(rows.map(row=>[row.day,Number(row.visits)]))
  const days:HTMLElement[]=[]
  const months:HTMLElement[]=[]
  const max=Math.max(1,...rows.map(row=>Number(row.visits)))
  let month=-1
  for(let week=0;week<53;week++) {
    const first=new Date(start);first.setUTCDate(first.getUTCDate()+week*7)
    if(first.getUTCMonth()!==month) {
      month=first.getUTCMonth()
      const label=document.createElement('span');label.textContent=first.toLocaleString('en',{month:'short',timeZone:'UTC'})
      label.style.gridColumn=String(week+1);months.push(label)
    }
    for(let weekday=0;weekday<7;weekday++) {
      const date=new Date(first);date.setUTCDate(date.getUTCDate()+weekday)
      const key=date.toISOString().slice(0,10)
      const count=data.get(key)||0
      const cell=document.createElement('span');cell.className='visit-day'
      cell.style.gridColumn=String(week+1);cell.style.gridRow=String(weekday+1)
      cell.dataset.level=String(count===0?0:Math.min(4,Math.max(1,Math.ceil(count/max*4))))
      cell.title=en?`${key}: ${count.toLocaleString()} views`:`${key}：${count.toLocaleString()} 次访问`
      cell.setAttribute('aria-label',cell.title)
      if(key>today){cell.classList.add('visit-future');cell.removeAttribute('aria-label');cell.title=''}
      days.push(cell)
    }
  }
  widget.querySelector('[data-visit-days]')!.replaceChildren(...days)
  widget.querySelector('[data-visit-months]')!.replaceChildren(...months)
  widget.querySelector('[data-visit-total]')!.textContent=`${total.toLocaleString()} ${en?'views':'次访问'} · ${start.getUTCFullYear()}–${end.getUTCFullYear()}`
  const status=widget.querySelector<HTMLElement>('[data-visit-status]')!;status.hidden=true
  widget.querySelector<HTMLElement>('[data-visit-chart]')!.hidden=false
  const scroller=widget.querySelector<HTMLElement>('[data-visit-scroll]')!
  if(!widget.dataset.rendered){scroller.scrollLeft=scroller.scrollWidth;widget.dataset.rendered='true'}
}
let loading=false
async function refresh(record=false) {
  if(import.meta.env.PUBLIC_ENABLE_VISITS!=='true'||loading || !commentConfig.configured || location.protocol==='file:') return
  loading=true
  try {
    const counts=record?await recordVisit():await rpc('roy_top_get_visits')
    if(aboutWidgets.length) {
      try {
        const [[stats],uniqueRows]=await Promise.all([rpc('roy_top_about_blog_stats'),rpc('roy_top_unique_visit_totals').catch(()=>[])])
        const unique=uniqueRows?.[0]
        const trackingSince=unique?.tracking_since as string|undefined
        const today=localDay()
        const yesterday=new Date(today+'T00:00:00Z');yesterday.setUTCDate(yesterday.getUTCDate()-1)
        const yesterdayKey=yesterday.toISOString().slice(0,10)
        for(const widget of aboutWidgets)for(const field of widget.querySelectorAll<HTMLElement>('[data-about-stat]')) {
          const value=stats?.[field.dataset.aboutStat||''];if(value==null)continue
          const en=widget.dataset.en==='true';const count=Number(value);if(!Number.isFinite(count))continue
          const fmt=(n:number)=>n.toLocaleString(en?'en-US':'zh-CN')
          const key=field.dataset.aboutStat||''
          const period=windows[key]
          const pv=fmt(count)+(en?' visits':' 次')
          const observed=trackingSince && trackingSince<=(key==='yesterday_visits'?yesterdayKey:today)
          if(period&&observed&&unique?.[period.uv]!=null){
            const uv=Number(unique[period.uv])
            if(Number.isFinite(uv)){
              field.textContent=fmt(uv)+(en?(uv===1?' user · ':' users · '):' 位访客 · ')+pv
              continue
            }
          }
          field.textContent=pv
        }
      } catch { /* Leave unavailable statistics as dashes, never fake zero. */ }
    }
    if(widgets.length) {
      const rows=await rpc('roy_top_visit_calendar') as Day[]
      for(const widget of widgets)render(widget,rows,Number(counts[0]?.total_visits||0))
    }
  } catch {
    for(const widget of widgets) {
      const status=widget.querySelector<HTMLElement>('[data-visit-status]')!
      status.textContent=widget.dataset.en==='true'?'Statistics temporarily unavailable.':'访问统计暂时无法加载。'
      status.hidden=false
    }
  } finally {loading=false}
}
if(commentConfig.configured && location.protocol!=='file:') {
  // Count real page loads across the main website. Local previews only read counts.
  if(live || widgets.length || aboutWidgets.length)void refresh(live)
  if(widgets.length || aboutWidgets.length) {
    setInterval(()=>{if(!document.hidden)void refresh()},30000)
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh()})
    window.addEventListener('pageshow',event=>{if(event.persisted)void refresh()})
  }
} else for(const widget of widgets)widget.querySelector('[data-visit-status]')!.textContent=location.protocol==='file:'?'请通过网站地址查看访问统计。':'访问统计尚未配置。'
