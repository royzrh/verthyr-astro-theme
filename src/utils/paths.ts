const base = import.meta.env.BASE_URL.replace(/\/$/, '')

/** Prefix site-local URLs once; leave external URLs and fragments intact. */
export function withBase(path: string): string
export function withBase(path: undefined): undefined
export function withBase(path: string | undefined): string | undefined
export function withBase(path: string | undefined): string | undefined {
  if (path === undefined || !base || !path.startsWith('/') || path.startsWith('//')) return path
  if (path === base) return `${base}/`
  if (path.startsWith(`${base}/`) || path.startsWith(`${base}?`) || path.startsWith(`${base}#`)) return path
  return `${base}${path}`
}

/** Return a site-local pathname before applying language routing. */
export function stripBase(path: string): string {
  if (!base) return path
  if (path === base) return '/'
  return path.startsWith(`${base}/`) ? path.slice(base.length) : path
}
