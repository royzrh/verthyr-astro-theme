import { createHash } from 'node:crypto'
import type { Page } from 'astro'
import type { BlogPostEntry } from './server'
import type { ResearchEntry } from '@/libs/research-content'
import { sameCategoryRelated } from './related-posts'

// Keep time-dependent footer text and public environment configuration current.
const context = () => [new Date().getFullYear(), import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY, import.meta.env.PUBLIC_BLOG_AUTH_URL]
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const own = (post: BlogPostEntry | ResearchEntry) => [post.id, post.collection, post.filePath, post.digest, post.body, post.data]
const summary = (post: BlogPostEntry | undefined) => post ? [post.id, post.data.title, post.data.category, post.data.publishDate] : null

export function blogCacheKey(post: BlogPostEntry, posts: readonly BlogPostEntry[]) {
  // ArticleBottom uses the previous and next entries in the sorted category.
  const category = post.data.category
  const navigation = category ? posts.filter(entry => entry.data.category === category) : posts
  const index = navigation.findIndex(entry => entry.id === post.id)
  const related = sameCategoryRelated(post, posts)
  return hash([context(), own(post), related.map(summary), summary(navigation[index - 1]), summary(navigation[index + 1])])
}

export function contentCacheKey(post: BlogPostEntry | ResearchEntry, extra?: unknown) {
  return hash([context(), own(post), extra])
}

export const researchCacheKey = contentCacheKey

export function paginatedCacheKey(page: Page<BlogPostEntry>, extra?: unknown, allPosts?: readonly BlogPostEntry[]) {
  const { data, ...pagination } = page
  return hash([context(), pagination, data.map(own), extra,
    allPosts ? data.map(post => sameCategoryRelated(post, allPosts).map(summary)) : null])
}
