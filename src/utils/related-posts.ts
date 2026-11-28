import type { BlogPostEntry } from './server'

/** Shared recommendations for the list and reader; never expose unpublished posts. */
export function sameCategoryRelated<T extends BlogPostEntry>(current: BlogPostEntry, posts: readonly T[], limit = 4): T[] {
  const now = Date.now()
  return posts.filter(post => post.id !== current.id && post.data.category === current.data.category && !post.data.draft && post.data.publishDate.getTime() <= now)
    .sort((a, b) => (b.data.updatedDate ?? b.data.publishDate).getTime() - (a.data.updatedDate ?? a.data.publishDate).getTime() || a.id.localeCompare(b.id))
    .slice(0, limit)
}
