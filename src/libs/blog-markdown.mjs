// Pure edits keep the same Markdown bytes used by the local content editor.
export function editMarkdown(value, start, end, action, argument = '') {
  start = Math.max(0, Math.min(start, value.length))
  end = Math.max(start, Math.min(end, value.length))
  const selected = value.slice(start, end)
  const wrap = (before, after, fallback) => {
    const text = selected || fallback
    return {value:value.slice(0,start)+before+text+after+value.slice(end), start:start+before.length, end:start+before.length+text.length}
  }
  if (action === 'bold') return wrap('**','**','文字')
  if (action === 'italic') return wrap('*','*','文字')
  if (action === 'strike') return wrap('~~','~~','文字')
  if (action === 'inline-math') return wrap('$','$','x^2')
  if (action === 'math') return wrap('\n$$\n','\n$$\n','E=mc^2')
  if (action === 'code') return wrap('\n```\n','\n```\n','代码')
  if (action === 'link' || action === 'image') {
    const {url, text} = argument
    if (!url || /[\r\n<>]/.test(url) || /^(?:javascript|data|vbscript):/i.test(url.trim())) throw new Error('请输入有效的链接地址。')
    const label = (text || selected || (action === 'image' ? '图片说明' : '链接文字')).replace(/[\[\]]/g, '\\$&')
    const address = url.trim().replace(/ /g,'%20').replace(/\(/g,'%28').replace(/\)/g,'%29')
    const insertion = `${action === 'image' ? '!' : ''}[${label}](${address})`
    return {value:value.slice(0,start)+insertion+value.slice(end),start:start+insertion.length,end:start+insertion.length}
  }
  const lineStart = start === 0 ? 0 : value.lastIndexOf('\n', start-1) + 1
  const lineEnd = value.indexOf('\n', end)
  const stop = lineEnd < 0 ? value.length : lineEnd
  const text = value.slice(lineStart,stop) || '文字'
  const lines = text.split('\n').map((line,index) => {
    if (action === 'heading') return line.replace(/^#{1,6}\s+/, '').replace(/^/, '## ')
    if (action === 'quote') return '> ' + line
    if (action === 'unordered') return '- ' + line
    if (action === 'ordered') return `${index+1}. ` + line
    throw new Error('未知的正文操作。')
  }).join('\n')
  return {value:value.slice(0,lineStart)+lines+value.slice(stop),start:lineStart,end:lineStart+lines.length}
}
