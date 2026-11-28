export const emptyPage = () => ({headline:'',headlineEn:'',portrait:'',about:'',interests:'',projectNote:'',aboutEn:'',interestsEn:'',projectNoteEn:'',links:[],cv:{label:'',url:''},publications:[],projects:[],websiteHistory:[]})
export function pageSchema(z) {
 const text=z.string().trim().max(12000).default('')
 const url=z.string().trim().max(2048).refine(v=>!v||/^https?:\/\/[^\s]+$/i.test(v)||/^mailto:[^\s<>@]+@[^\s<>@]+$/.test(v)||/^\/(?!\/)(?!.*(?:\\|\.\.))[^\s]*$/.test(v),'请使用 HTTP(S) 网址或站内绝对路径').default('')
 const link=z.object({label:z.string().trim().max(100),labelEn:z.string().trim().max(100).default(''),url}).strict().refine(v=>Boolean(v.label&&v.url),'链接名称和网址均需填写')
 const entry=z.object({title:z.string().trim().min(1,'请填写条目标题').max(200),year:z.string().trim().regex(/^(?:19|20|21)\d{2}$|^$/,'年份请填写四位数字').default(''),type:text,status:text,authors:text,contribution:text,venue:text,role:text,description:text,titleEn:text,typeEn:text,statusEn:text,authorsEn:text,contributionEn:text,venueEn:text,roleEn:text,descriptionEn:text,image:url,links:z.array(link).max(30).default([])}).strict()
 return z.object({headline:text,headlineEn:text,portrait:url,about:text,interests:text,projectNote:text,aboutEn:text,interestsEn:text,projectNoteEn:text,links:z.array(link).max(30).default([]),cv:z.object({label:z.string().trim().max(100).default(''),labelEn:z.string().trim().max(100).default(''),url}).strict().default({label:'',url:''}),publications:z.array(entry).max(200).default([]),projects:z.array(entry).max(200).default([]),websiteHistory:z.array(z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/,'日期请使用 YYYY-MM-DD').refine(v=>{const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v},'请输入有效日期'),description:z.string().trim().min(1).max(2000),descriptionEn:z.string().trim().max(2000).default('')}).strict()).max(200).default([])}).strict()
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const paragraphs=v=>String(v||'').split(/\n\s*\n/).filter(s=>s.trim()).map(s=>`<p>${esc(s).replace(/\n/g,'<br>')}</p>`).join('')
// History supports explicit Markdown HTTP(S) and root-relative internal links.
const historyInline = value => {
 const text=String(value??'');let html='',offset=0
 for(const match of text.matchAll(/\[([^\]\r\n]+)\]\(((?:https?:\/\/|\/(?!\/))[^\s<>()]*)\)/gi)){
  const [full,label,url]=match
  const internal=/^\/(?!\/)/.test(url)
  let safe=internal&&!/[\\\u0000-\u001f\u007f]/.test(url)
  if(!internal)try{const parsed=new URL(url);safe=['http:','https:'].includes(parsed.protocol)&&!parsed.username&&!parsed.password&&!url.includes('\\')}catch{}
  html+=esc(text.slice(offset,match.index))+(safe?`<a href="${esc(url)}"${internal?'':' target="_blank" rel="noopener noreferrer"'}>${esc(label)}</a>`:esc(full))
  offset=match.index+full.length
 }
 return html+esc(text.slice(offset))
}
const historyParagraphs=v=>String(v||'').split(/\n\s*\n/).filter(s=>s.trim()).map(s=>`<p>${historyInline(s).replace(/\n/g,'<br>')}</p>`).join('')
export function pagePresentation(data,kind='research',en=false,asset=v=>v,distribution='') {
 const localize=p=>({...p,...Object.fromEntries(['title','type','status','authors','contribution','venue','role','description'].map(k=>[k,p[k+'En']||p[k]])),links:p.links.map(l=>({...l,label:l.labelEn||l.label}))})
 if(kind==='research'&&en)data={...data,about:data.aboutEn||data.about,interests:data.interestsEn||data.interests,projectNote:data.projectNoteEn||data.projectNote,cv:{...data.cv,label:data.cv.labelEn||data.cv.label},links:data.links.map(l=>({...l,label:l.labelEn||l.label})),publications:data.publications.map(localize),projects:data.projects.map(localize)}
 if(kind==='about'&&en)data={...data,headline:data.headlineEn||data.headline,about:data.aboutEn||data.about,links:data.links.map(l=>({...l,label:l.labelEn||l.label}))}
 const headings=[];let html=''
 const section=(slug,title,body)=>{headings.push({depth:2,slug,text:title});html+=`<section class="profile-section${slug==='research-projects'?' inquiry-projects':''}"><h2 id="${slug}">${esc(title)}</h2>${body}</section>`}
 const links=items=>items?.length?`<div class="profile-links">${items.map(l=>`<a href="${esc(asset(l.url))}" target="_blank" rel="noopener noreferrer">${esc(l.label)} ↗</a>`).join('')}</div>`:''
 const card=(p,headingLevel=3,id='')=>`<div class="profile-record ${p.image?'with-image':''}">${p.image?`<img class="profile-image" src="${esc(asset(p.image))}" alt="${esc(p.title)}" loading="lazy">`:''}<div class="profile-record-body"><h${headingLevel}${id?` id="${id}"`:''}>${esc(p.title)}</h${headingLevel}>${p.type||p.status?`<div class="profile-badges">${[p.type,p.status].filter(Boolean).map(v=>`<span>${esc(v)}</span>`).join('')}</div>`:''}${p.authors?`<p class="profile-authors">${esc(p.authors)}</p>`:''}${p.contribution?`<p class="profile-subtle">${esc(p.contribution)}</p>`:''}${p.venue||p.year||p.role?`<p class="profile-subtle">${[p.venue,p.role,p.year].filter(Boolean).map(esc).join(' · ')}</p>`:''}${paragraphs(p.description)}${links(p.links)}</div></div>`
 if(kind==='about'){
  if(data.headline||data.about||data.portrait){
   const title=data.headline||(en?'About Me':'自我介绍');headings.push({depth:2,slug:'introduction',text:title})
   const portrait=data.portrait?esc(asset(data.portrait)):''
   html+=`<section class="profile-section about-introduction${portrait?' has-portrait':''}"><div class="about-introduction-copy"><h2 id="introduction">${esc(title)}${portrait?`<img class="about-portrait-inline" src="${portrait}" alt="" decoding="async">`:''}</h2>${paragraphs(data.about)}</div>${portrait?`<img class="about-portrait-desktop" src="${portrait}" alt="" decoding="async" width="768" height="768">`:''}</section>`
  }
  if(data.links?.length)section('contact',en?'Find me':'找到我',links(data.links))
  if(distribution){html+=distribution;headings.push({depth:2,slug:'distribution',text:en?'Distribution':'网页分发'})}
  const stats=[['today_visits',en?'Today':'今日'],['yesterday_visits',en?'Yesterday':'昨日'],['month_visits',en?'Last Month':'最近一月'],['year_visits',en?'Last Year':'最近一年']]
  const history=[...(data.websiteHistory||[])].sort((a,b)=>a.date.localeCompare(b.date))
  const timeline=history.length?`<ol class="about-history">${history.map(item=>`<li><time datetime="${esc(item.date)}">${esc(item.date)}</time>${historyParagraphs(en?item.descriptionEn||item.description:item.description)}</li>`).join('')}</ol>`:''
  section('about-blog',en?'About Blog':'关于本站',`<div class="about-blog" data-about-blog data-en="${en}"><p class="about-blog-label">${en?'Visit statistics:':'访问统计：'}</p><dl class="about-blog-stats not-prose" aria-live="polite">${stats.map(([key,label])=>`<div><dt>${esc(label)}</dt><dd data-about-stat="${key}">—</dd></div>`).join('')}</dl><p class="about-blog-label about-history-label">${en?'Website history:':'网站历史：'}</p>${timeline}</div>`)
 }else if(kind==='research'){
  if(data.about||data.cv.url)section('about-me',en?'About Me':'关于我',paragraphs(data.about)+(data.cv.url?links([{label:data.cv.label||(en?'Download CV':'下载简历'),url:data.cv.url}]):''))
  if(data.interests)section('research-interests',en?'Research Interests':'研究兴趣',paragraphs(data.interests))
  if(data.publications.length){let lastYear=null;let body='';for(const p of [...data.publications].sort((a,b)=>Number(b.year||0)-Number(a.year||0))){if(p.year&&p.year!==lastYear){body+=`<p class="profile-year">${esc(p.year)}</p>`;lastYear=p.year}body+=card(p)}section('publications',en?'Selected Publications':'论文成果',body)}
  if(data.projects.length||data.projectNote||data.links?.length)section('research-projects',en?'Projects':'项目',data.projects.map(p=>card(p)).join('')+`<div class="profile-project-note">${paragraphs(data.projectNote)}${links(data.links)}</div>`)
 }else{
  if(data.about)html+=`<div class="profile-intro">${paragraphs(data.about)}</div>`
  data.projects.forEach((p,i)=>{const slug=`project-${i+1}`;headings.push({depth:2,slug,text:p.title});html+=card(p,2,slug)})
 }
 return {headings,html:`<div class="editable-profile">${html}</div>`}
}
