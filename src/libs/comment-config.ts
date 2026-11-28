const url = (import.meta.env.PUBLIC_SUPABASE_URL || '').trim().replace(/\/$/, '')
const key = (import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY || '').trim()
if (Boolean(url) !== Boolean(key)) throw new Error('Set both public Supabase variables, or leave both empty.')
if (url) {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) throw new Error('Supabase must use HTTPS.')
  if (key.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
      if (payload.role !== 'anon') throw new Error('Not an anon key')
    } catch {throw new Error('Only a public anon key is allowed, never service_role.')}
  } else if (!key.startsWith('sb_publishable_')) throw new Error('Use a Publishable key, never a Secret or Resend key.')
}
export const commentConfig = {url, key, configured: Boolean(url && key)}
