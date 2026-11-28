const safeJSON=value=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const image=src=>'/zz/'+src
export function renderAlbum(template,model){
 const i18n=JSON.parse(template.match(/const i18n = (\{[\s\S]*?\n\});/)[1])
 for(const [group,keys] of [['hero',['tag','heading','quote']],['about',['intro']]])for(const key of keys)i18n[group+'.'+key]=Object.fromEntries(['zh','en'].map(lang=>[lang,esc(model[group][key][lang]).replace(/\n/g,'<br>')]))
 let html=template.replace(/const i18n = \{[\s\S]*?\n\};/,()=> 'const i18n = '+safeJSON(i18n)+';')
 const photos=model.photos.map(p=>({...p,src:image(p.src)}))
 const destinations=model.destinations.map(({markdown,markdownEn,comments,...d})=>({...d,cover:image(d.cover)}))
 html=html.replace('/* PHOTOGRAPHY_PHOTOS */',()=>safeJSON(photos)).replace('/* PHOTOGRAPHY_DESTINATIONS */',()=>safeJSON(destinations))
 for(const [key,value] of [['hero-img',image(model.hero.src)],['about-portrait',image(model.about.portrait)]]){
  html=html.replace(new RegExp('<img\\b[^>]*data-admin="'+key+'"[^>]*>'),tag=>tag.replace(/\bsrc="[^"]*"/,'src="'+esc(value)+'"'))
 }
 for(const [key,value]of [['hero-location',model.hero.location],['hero-gear',model.hero.gear],['about-portrait-label',model.about.label]]){
  html=html.replace(new RegExp('(<span\\b[^>]*data-admin="'+key+'"[^>]*>)[\\s\\S]*?(</span>)'),(_,a,b)=>a+esc(value)+b)
 }
 return html
}
