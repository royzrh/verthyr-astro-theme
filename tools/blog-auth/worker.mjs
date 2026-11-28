import {sitePublisher} from './site-publisher.mjs'
// Legacy OAuth remains available during the transition. Site publishing uses
// verified site sessions and never sends repository credentials to the browser.
const encoder = new TextEncoder()
const cookieName = '__Host-blog-oauth'
const headers = {'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff'}
const clearCookie = `${cookieName}=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`
const base64url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const decode64 = text => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - text.length % 4) % 4)), c => c.charCodeAt(0))
async function key(secret) {return crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify'])}
async function sign(payload, secret) {return `${payload}.${base64url(new Uint8Array(await crypto.subtle.sign('HMAC', await key(secret), encoder.encode(payload))))}`}
async function verify(token, secret) {
  try {
    const [payload, signature, extra] = token.split('.')
    if (extra || !signature || !await crypto.subtle.verify('HMAC', await key(secret), decode64(signature), encoder.encode(payload))) return null
    return JSON.parse(new TextDecoder().decode(decode64(payload)))
  } catch {return null}
}
function json(data, status = 200) {return new Response(JSON.stringify(data), {status, headers: {...headers, 'Content-Type': 'application/json'}})}
const safeJSON = value => JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e').replaceAll('&', '\\u0026')
function resultPage(origin, success, data, status = 200) {
  const nonce = crypto.randomUUID()
  const message = `authorization:github:${success ? 'success' : 'error'}:${JSON.stringify(data)}`
  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Roy Zhao GitHub登录</title><body><p>${success ? '登录完成，正在返回写作室。' : '登录未完成，请返回写作室重试。'}</p><script nonce="${nonce}">
const origin=${safeJSON(origin)},message=${safeJSON(message)};
if(window.opener){window.addEventListener('message',function receive(event){if(event.origin!==origin||event.source!==window.opener||event.data!=='authorizing:github')return;window.removeEventListener('message',receive);window.opener.postMessage(message,origin);});window.opener.postMessage('authorizing:github',origin);}
</script></body></html>`
  return new Response(html, {status, headers: {...headers, 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': clearCookie, 'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`}})
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/site/')) return sitePublisher(request, env)
    const configured = Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.OAUTH_STATE_SECRET && env.CMS_ORIGIN && env.ALLOWED_GITHUB_LOGIN && env.SOURCE_REPO)
    if (request.method !== 'GET') return json({error: 'Method not allowed'}, 405)
    if (url.pathname === '/health') return json({ready: configured}, configured ? 200 : 503)
    if (!['/auth', '/callback'].includes(url.pathname)) return json({error: 'Not found'}, 404)
    if (!configured) return json({error: 'GitHub登录服务尚未配置。'}, 503)
    const origin = new URL(env.CMS_ORIGIN).origin
    const redirectURI = new URL('/callback', url.origin).href
    if (url.pathname === '/auth') {
      if (url.searchParams.get('provider') !== 'github' || url.searchParams.get('site_id') !== new URL(origin).hostname) return json({error: 'Invalid login source'}, 400)
      const state = base64url(crypto.getRandomValues(new Uint8Array(32)))
      const payload = base64url(encoder.encode(JSON.stringify({state, exp: Date.now() + 600000})))
      const signed = await sign(payload, env.OAUTH_STATE_SECRET)
      const github = new URL('https://github.com/login/oauth/authorize')
      github.search = new URLSearchParams({client_id: env.GITHUB_CLIENT_ID, redirect_uri: redirectURI, scope: 'repo', state}).toString()
      return new Response(null, {status: 302, headers: {...headers, Location: github.href, 'Set-Cookie': `${cookieName}=${signed}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=600`}})
    }
    const cookie = request.headers.get('Cookie')?.split(';').map(s => s.trim()).find(s => s.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1)
    const session = await verify(cookie || '', env.OAUTH_STATE_SECRET)
    if (!session || session.exp < Date.now() || session.state !== url.searchParams.get('state')) return resultPage(origin, false, {message: '登录已过期或校验失败，请重新登录。'}, 400)
    if (url.searchParams.has('error') || !url.searchParams.get('code')) return resultPage(origin, false, {message: 'GitHub授权已取消，请重新登录。'}, 400)
    try {
      const exchanged = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST', headers: {'Content-Type': 'application/json', Accept: 'application/json'},
        body: JSON.stringify({client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code: url.searchParams.get('code'), redirect_uri: redirectURI}), signal: AbortSignal.timeout(15000),
      })
      const token = await exchanged.json()
      if (!exchanged.ok || !token.access_token) throw new Error('exchange')
      const options = {headers: {Authorization: `Bearer ${token.access_token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'verthyr-publisher'}, signal: AbortSignal.timeout(15000)}
      const profileResponse = await fetch('https://api.github.com/user', options)
      const profile = await profileResponse.json()
      if (!profileResponse.ok || String(profile.login).toLowerCase() !== env.ALLOWED_GITHUB_LOGIN.toLowerCase()) return resultPage(origin, false, {message: '此GitHub账号没有写作室访问权限。'}, 403)
      const repoResponse = await fetch(`https://api.github.com/repos/${env.SOURCE_REPO}`, options)
      const repository = await repoResponse.json()
      if (!repoResponse.ok || !repository.permissions?.push) return resultPage(origin, false, {message: '此账号没有源码仓库的写入权限。'}, 403)
      return resultPage(origin, true, {token: token.access_token, provider: 'github'})
    } catch {
      // Do not put GitHub errors, authorization codes, or tokens into responses/logs.
      return resultPage(origin, false, {message: 'GitHub连接失败，请稍后重新登录。'}, 502)
    }
  },
}
