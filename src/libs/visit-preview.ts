type Day={day:string;visits:number}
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

const end=new Date(localDay()+'T00:00:00Z');const rows:Day[]=[]
for(let i=364;i>=0;i--){const d=new Date(end);d.setUTCDate(d.getUTCDate()-i);rows.push({day:d.toISOString().slice(0,10),visits:(i*19+7)%37})}
const total=rows.reduce((a,b)=>a+b.visits,0)
for(const widget of document.querySelectorAll<HTMLElement>('[data-visit-calendar]')){render(widget,rows,total);widget.querySelector('[data-visit-total]')?.append(widget.dataset.en==='true'?' · Demo':' · 示例')}
const counts:Record<string,number>={today_visits:rows.at(-1)!.visits,yesterday_visits:rows.at(-2)!.visits,month_visits:rows.slice(-30).reduce((a,b)=>a+b.visits,0),year_visits:total}
for(const item of document.querySelectorAll<HTMLElement>('[data-about-stat]'))item.textContent=(counts[item.dataset.aboutStat||'']||0).toLocaleString()+(item.closest('[data-en="true"]')?' · Demo':' · 示例')
