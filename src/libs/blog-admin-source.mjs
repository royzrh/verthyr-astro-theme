// Only the two scalar fields managed by the blog schema are needed for UI badges.
// Support JSON front matter and the plain/quoted YAML produced by Decap and the travel sync.
export function articleSourceLabel(raw) {
  const front = raw.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)?.[1]
  if (!front) return ''
  let values
  try { values = JSON.parse(front) } catch {
    values = {}
    for (const key of ['category','albumDestination']) {
      const match = front.match(new RegExp(`^${key}:[ \t]*(?:"([a-z0-9-]+)"|'([a-z0-9-]+)'|([a-z0-9-]+))[ \t]*(?:#.*)?$`, 'm'))
      if (match) values[key] = match[1] || match[2] || match[3]
    }
  }
  const destination = values?.albumDestination
  if (typeof destination === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(destination) && destination !== 'null') return '目的地同步'
  return values?.category === 'travel' ? '旅行' : ''
}
