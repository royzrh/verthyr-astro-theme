import {micromark} from 'micromark'
import {gfm,gfmHtml} from 'micromark-extension-gfm'
export const STICKER_LIMIT=1048576
export const EMOJI_IMAGE_LIMIT=262144
export const EMOJI_COUNT_LIMIT=12
const stickerPattern=/(?:^|\n)\[roy-sticker:(data:image\/(?:webp|png);base64,[A-Za-z0-9+/]+={0,2})\]$/
const emojiPattern=/\[roy-emoji:(data:image\/(?:webp|png);base64,[A-Za-z0-9+/]+={0,2})\]/g
export function validSticker(value){if(typeof value!=='string'||value.length>EMOJI_IMAGE_LIMIT||!/^data:image\/(?:webp|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return false;try{const bytes=atob(value.slice(value.indexOf(',')+1));return value.startsWith('data:image/png;')?bytes.slice(0,8)==='\x89PNG\r\n\x1a\n':bytes.length>=12&&bytes.slice(0,4)==='RIFF'&&bytes.slice(8,12)==='WEBP'}catch{return false}}
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export function splitBody(value){const body=String(value??''),match=body.match(stickerPattern);return match&&validSticker(match[1])?{text:body.slice(0,match.index),sticker:match[1]}:{text:body,sticker:''}}
export function packBody(text,sticker='',limit=2000){text=String(text).trim();if(text.length>limit||(!text&&!sticker)||sticker&&!validSticker(sticker))throw Error('内容或贴纸格式无效');return text+(sticker?(text?'\n':'')+'[roy-sticker:'+sticker+']':'')}
export function inlineBody(value,limit=2000){
 const body=String(value).trim();if(body.includes('\ufffc'))throw Error('浏览器未提供表情图片，请使用 Safari 或复制后粘贴重试。');let count=0,bytes=0
 const text=body.replace(emojiPattern,(_,data)=>{if(!validSticker(data))throw Error('表情格式无效');count++;bytes+=data.length;return '\ufffc'})
 if(!text||text.length>limit||count>EMOJI_COUNT_LIMIT||bytes>STICKER_LIMIT||text.includes('[roy-emoji:')||text.includes('[roy-sticker:'))throw Error('内容过长或表情过多，请减少后再发送。')
 return body
}
export function bodyHTML(value,{markdown=true}={}){
 const image=data=>'<img class="roy-comment-emoji" src="'+data+'" alt="拟我表情" width="16" height="16" decoding="async">'
 let {text,sticker}=splitBody(value);const images=[]
 if(!markdown){let count=0;return '<p>'+escape(text).replace(emojiPattern,(marker,data)=>validSticker(data)&&count++<EMOJI_COUNT_LIMIT?image(data):marker).replace(/\n/g,'<br>')+'</p>'+(sticker?image(sticker):'')}
 text=text.replace(emojiPattern,(marker,data)=>{if(!validSticker(data)||images.length>=EMOJI_COUNT_LIMIT)return marker;const n=images.push(data)-1;return `![roy-inline-emoji-${n}](https://roy-emoji.invalid/${n})`})
 let html=text.length<=12000?micromark(text,{allowDangerousHtml:false,allowDangerousProtocol:false,extensions:[gfm()],htmlExtensions:[gfmHtml()]}):'<p>'+escape(text)+'</p>'
 images.forEach((data,n)=>{html=html.replaceAll(`<img src="https://roy-emoji.invalid/${n}" alt="roy-inline-emoji-${n}" />`,image(data))})
 return html+(sticker?image(sticker):'')
}
export function renderBody(node,value,options={}){installStyles();node.classList.add('roy-rich-body');node.innerHTML=bodyHTML(value,options);for(const link of node.querySelectorAll('a')){link.rel='nofollow ugc noopener noreferrer';link.target='_blank'}}
export function installStyles(){if(typeof document==='undefined'||document.querySelector('[data-roy-rich-style]'))return;const link=document.createElement('link');link.rel='stylesheet';link.href='/shared/comment-rich.css?v=20261103-inline-reply-3';link.dataset.royRichStyle='';document.head.append(link)}
// Safari exposes AdaptiveImageGlyph / Memoji as an image in a rich editable area.
// Decode the native image before converting it; never remove a black JPEG background
// heuristically, since it may be part of the user's expression.
export async function compressSticker(source){
 let image=source,url=''
 if(source instanceof Blob){if(!source.size||source.size>12*1024*1024)throw Error('表情超过 12 MB。');url=URL.createObjectURL(source);image=new Image();image.src=url}
 try{
  if(!image.complete||!image.naturalWidth)await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{cleanup();reject(Error('无法读取键盘图片，请复制表情后粘贴重试。'))},10000);const cleanup=()=>{clearTimeout(timer);image.removeEventListener('load',loaded);image.removeEventListener('error',failed)};const loaded=()=>{cleanup();resolve()};const failed=()=>{cleanup();reject(Error('此浏览器无法解码这个表情。'))};image.addEventListener('load',loaded);image.addEventListener('error',failed)})
  const w=image.naturalWidth,h=image.naturalHeight;if(!w||!h||w*h>64000000)throw Error('表情尺寸无效。')
  // Safari can decode WebP while canvas encoding may fall back to PNG.
  // Keep native Memoji resolution; visual emoji size is controlled by CSS.
  // The 512 px cap only protects against large pasted photos.
  const nativeEdge=Math.min(w,h,512)
  for(const edge of [...new Set([nativeEdge,Math.round(nativeEdge*.9),Math.round(nativeEdge*.8),Math.round(nativeEdge*.7)])]){
   const canvas=document.createElement('canvas');canvas.width=canvas.height=edge;const ctx=canvas.getContext('2d');if(!ctx)throw Error('浏览器不支持表情处理。')
   ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.beginPath();ctx.arc(edge/2,edge/2,edge/2,0,Math.PI*2);ctx.clip();const size=Math.min(w,h);ctx.drawImage(image,(w-size)/2,(h-size)/2,size,size,0,0,edge,edge)
   for(const quality of [.98,.96]){const data=canvas.toDataURL('image/webp',quality);if(validSticker(data)&&data.length<=EMOJI_IMAGE_LIMIT)return data;if(data.startsWith('data:image/png;'))break}
  }
  throw Error('表情数据过大，请减少表情数量。')
 }finally{if(url)URL.revokeObjectURL(url)}
}
export function createComposer(textarea,{en=false,limit=2000,stickers=true,markdown=true}={}){
 installStyles();let pending=0,serial=0,dead=false;const required=textarea.required,wasHidden=textarea.hidden
 const editor=document.createElement('div');editor.className=textarea.className+' roy-rich-editor';editor.setAttribute('role','textbox');editor.setAttribute('aria-multiline','true');editor.setAttribute('aria-label',textarea.getAttribute('aria-label')||(en?'Message':'留言内容'));editor.dataset.placeholder=textarea.placeholder||(en?'Write a message…':'写下留言…');editor.textContent=textarea.value;editor.spellcheck=true
 textarea.hidden=true;textarea.dataset.richSource='';textarea.required=false;textarea.insertAdjacentElement('afterend',editor)
 const panel=document.createElement('div');panel.className='roy-rich-compose';panel.innerHTML=`<div class="roy-rich-body roy-rich-preview" data-rich-output hidden></div><p class="roy-rich-status" role="status" aria-live="polite"></p><div class="roy-rich-footer"><div class="roy-rich-meta"><span class="roy-rich-hint">${markdown?'<svg class="roy-markdown-icon" viewBox="0 0 24 18" role="img" aria-label="Markdown"><title>Markdown</title><rect x="1" y="1" width="22" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M4 13V5l4 5 4-5v8m6-8v8m-3-3 3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>':''}<span>${en?'Memoji supported':'支持拟我表情'}</span></span><span class="roy-rich-count" data-rich-count>0 / ${limit}</span></div><button type="button" class="roy-rich-preview-toggle" data-rich-preview aria-expanded="false">${en?'Preview':'预览'}</button></div>`
 const frame=document.createElement('div');frame.className='roy-rich-frame'+(markdown?'':' roy-rich-plain')
 const anchor=textarea.parentElement?.tagName==='LABEL'?textarea.parentElement:editor;anchor.insertAdjacentElement('afterend',frame);frame.append(editor,panel)
 const status=panel.querySelector('.roy-rich-status'),preview=panel.querySelector('[data-rich-output]'),toggle=panel.querySelector('[data-rich-preview]'),counter=panel.querySelector('[data-rich-count]')
 const scope=textarea.closest('form,#modalReplyForm'),submit=scope?.querySelector('button[type=submit],[data-submit-photo-reply]')
 let actions=null,submitPosition=null,oldActions=null,oldActionsHidden=false
 if(submit){
  actions=document.createElement('span');actions.className='roy-rich-actions'
  submitPosition=document.createComment('comment-submit-position');submit.before(submitPosition)
  if(scope.matches('[data-post],[data-compose]')||submit.parentElement.matches('.note-compose-actions')){oldActions=submit.parentElement;oldActionsHidden=oldActions.hidden;oldActions.hidden=true}
  panel.querySelector('.roy-rich-footer').append(actions);actions.append(toggle,submit)
 }
 const owned=image=>image.matches('img[data-roy-emoji]')&&validSticker(image.getAttribute('src'))
 function serialize(node,plain=false){if(node.nodeType===3)return node.textContent;if(node.nodeType!==1)return '';if(node.tagName==='IMG')return owned(node)?(plain?'\ufffc':'[roy-emoji:'+node.getAttribute('src')+']'):'';if(node.hasAttribute('data-rich-pending'))return '';if(node.tagName==='BR')return '\n';let text='';for(const child of node.childNodes){if(child.nodeType===1&&/^(DIV|P|LI)$/.test(child.nodeName)&&text&&!text.endsWith('\n'))text+='\n';text+=serialize(child,plain)}if(/^(DIV|P|LI)$/.test(node.tagName)&&node!==editor&&node.nextSibling&&!text.endsWith('\n'))text+='\n';return text}
 function setValue(body=''){
  serial++;pending=0;editor.replaceChildren();savedRange=null;status.textContent=''
  const parts=splitBody(body),source=parts.text+(parts.sticker?'[roy-emoji:'+parts.sticker+']':'');if(!source){update();return}let index=0
  for(const match of source.matchAll(emojiPattern)){if(!validSticker(match[1]))continue;editor.append(document.createTextNode(source.slice(index,match.index)));const image=new Image();image.src=match[1];image.alt=en?'Memoji':'拟我表情';image.className='roy-comment-emoji';image.dataset.royEmoji='';image.contentEditable='false';image.width=image.height=16;editor.append(image);index=match.index+match[0].length}
  editor.append(document.createTextNode(source.slice(index)));update()
 }
 const value=()=>inlineBody(serialize(editor),limit)
 function update(){if(dead)return;textarea.value=serialize(editor,true);counter.textContent=textarea.value.trim().length+' / '+limit;counter.classList.toggle('is-over-limit',textarea.value.trim().length>limit);if(serialize(editor).includes('\ufffc'))status.textContent=en?'The keyboard sent only a placeholder. Try Safari, or copy and paste the emoji.':'键盘只传来了占位符，请使用 Safari 或复制表情后粘贴。';if(!preview.hidden){try{renderBody(preview,value(),{markdown})}catch{preview.textContent=textarea.value}}textarea.dispatchEvent(new Event('input',{bubbles:true}));textarea.dispatchEvent(new Event('roy-rich-change',{bubbles:true}))}
 function disabled(){const off=textarea.matches(':disabled');editor.contentEditable=String(!off);editor.setAttribute('aria-disabled',String(off));editor.tabIndex=off?-1:0;toggle.disabled=off}
 const disabledObserver=new MutationObserver(disabled);disabledObserver.observe(textarea,{attributes:true,attributeFilter:['disabled']});const fieldset=textarea.closest('fieldset');if(fieldset)disabledObserver.observe(fieldset,{attributes:true,attributeFilter:['disabled']});disabled()
 let savedRange=null
 const remember=()=>{const selection=getSelection();if(selection?.rangeCount&&editor.contains(selection.anchorNode))savedRange=selection.getRangeAt(0).cloneRange()}
 document.addEventListener('selectionchange',remember)
 function insert(node){const selection=getSelection();let range=selection?.rangeCount&&editor.contains(selection.anchorNode)?selection.getRangeAt(0).cloneRange():savedRange;editor.focus();if(!range||!editor.contains(range.commonAncestorContainer)){range=document.createRange();range.selectNodeContents(editor);range.collapse(false)}range.deleteContents();range.insertNode(node);range.setStartAfter(node);range.collapse(true);selection.removeAllRanges();selection.addRange(range);savedRange=range.cloneRange();return node}
 async function receive(source,node){if(!stickers||textarea.matches(':disabled'))return;const id=serial;const mark=node||insert(Object.assign(document.createElement('span'),{textContent:'…'}));mark.setAttribute('data-rich-pending','');mark.contentEditable='false';pending++;status.textContent=en?'Processing emoji…':'正在处理表情…';update()
  try{const data=await compressSticker(source);if(dead||id!==serial||!editor.contains(mark))return;const images=[...editor.querySelectorAll('img[data-roy-emoji]')];if(images.length>=EMOJI_COUNT_LIMIT||images.reduce((n,img)=>n+img.src.length,0)+data.length>STICKER_LIMIT)throw Error('表情过多，请减少后再发送。');const image=new Image();image.src=data;image.alt=en?'Memoji':'拟我表情';image.className='roy-comment-emoji';image.dataset.royEmoji='';image.contentEditable='false';image.width=image.height=16;const selection=getSelection(),after=selection?.rangeCount&&selection.isCollapsed&&selection.anchorNode===mark.parentNode&&selection.anchorOffset===[...mark.parentNode.childNodes].indexOf(mark)+1;mark.replaceWith(image);if(after){const range=document.createRange();range.setStartAfter(image);range.collapse(true);selection.removeAllRanges();selection.addRange(range);savedRange=range.cloneRange()}status.textContent=''
  }catch(error){if(!dead&&id===serial){mark.remove();status.textContent=en?'This emoji could not be read. Try copying it from the keyboard and pasting again.':error.message}}
  finally{if(id===serial&&!dead){pending--;update()}}
 }
 function imageFile(transfer){return [...(transfer?.files||[]),...[...(transfer?.items||[])].filter(item=>item.kind==='file').map(item=>item.getAsFile()).filter(Boolean)].find(file=>file.type.startsWith('image/')||/\.(heic|heif|png|jpe?g|webp)$/i.test(file.name))}
 function transfer(event){
  if(textarea.matches(':disabled')){event.preventDefault();return}
  const data=event.clipboardData||event.dataTransfer,doc=new DOMParser().parseFromString(data?.getData('text/html')||'','text/html')
  const allowed=img=>/^(data:image\/|blob:)/i.test(img.getAttribute('src')||'')
  if(stickers&&[...doc.images].some(allowed)){
   event.preventDefault()
   const append=node=>{if(node.nodeType===3){insert(document.createTextNode(node.textContent.replace(/\ufffc/g,'')));return}if(node.nodeType!==1)return;if(node.tagName==='IMG'){if(allowed(node)){const image=new Image();image.src=node.getAttribute('src');void receive(image)}return}if(node.tagName==='SOURCE'||/^(SCRIPT|STYLE|IFRAME|OBJECT)$/.test(node.tagName))return;if(node.tagName==='BR'){insert(document.createTextNode('\n'));return}for(const child of node.childNodes)append(child);if(/^(DIV|P)$/.test(node.tagName)&&node.nextSibling)insert(document.createTextNode('\n'))}
   for(const node of doc.body.childNodes)append(node);update();return
  }
  const file=imageFile(data);if(file&&stickers){event.preventDefault();void receive(file);return}
  const text=data?.getData('text/plain');if(text&&text.replace(/\ufffc/g,'')){event.preventDefault();insert(document.createTextNode(text.replace(/\ufffc/g,'')));update()}else if(event.type==='drop')event.preventDefault()
  // If Apple hides the transfer payload, let WebKit insert its native image.
 }
 editor.addEventListener('paste',transfer);editor.addEventListener('drop',transfer)
 const before=event=>{if(textarea.matches(':disabled')){event.preventDefault();return}const file=imageFile(event.dataTransfer);if(file&&stickers){event.preventDefault();void receive(file)}}
 editor.addEventListener('beforeinput',before)
 const scan=()=>{if(dead)return;for(const img of editor.querySelectorAll('img:not([data-roy-emoji]):not([data-rich-pending])')){if(!stickers){img.remove();continue}const src=img.getAttribute('src')||'';if(!/^(data:image\/|blob:|webkit-fake-url:)/i.test(src)){img.replaceWith(document.createTextNode(img.alt||''));continue}void receive(img,img)}update()}
 const observer=new MutationObserver(scan);observer.observe(editor,{childList:true,subtree:true,characterData:true})
 editor.addEventListener('input',scan)
 toggle.onclick=()=>{preview.hidden=!preview.hidden;toggle.textContent=preview.hidden?(en?'Preview':'预览'):(en?'Hide preview':'收起预览');toggle.setAttribute('aria-expanded',String(!preview.hidden));update()}
 return {get hasSticker(){return !!editor.querySelector('img[data-roy-emoji]')},get busy(){return pending>0},focus(){editor.focus()},draft(){return serialize(editor)},setValue,value(){if(pending)throw Error(en?'Emoji is still processing.':'表情仍在处理中');return value()},clear(){serial++;pending=0;editor.replaceChildren();savedRange=null;status.textContent='';preview.hidden=true;toggle.textContent=en?'Preview':'预览';toggle.setAttribute('aria-expanded','false');update()},destroy(){dead=true;serial++;observer.disconnect();disabledObserver.disconnect();document.removeEventListener('selectionchange',remember);textarea.hidden=wasHidden;delete textarea.dataset.richSource;textarea.required=required;if(submitPosition){submitPosition.replaceWith(submit);actions.remove();if(oldActions)oldActions.hidden=oldActionsHidden}editor.remove();frame.remove()}}
}
