export function normalizeBlogURL(value){
 if(typeof value!=='string')return ''
 let input=value.trim();if(!input)return ''
 if(!/^[a-z][a-z0-9+.-]*:/i.test(input))input='https://'+input
 try{const url=new URL(input);if(!['http:','https:'].includes(url.protocol)||url.username||url.password||!url.hostname.includes('.')||/[\s<>"\\]/.test(input)||url.href.length>2048)return '';return url.href}catch{return ''}
}
