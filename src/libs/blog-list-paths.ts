import type {GetStaticPaths} from 'astro'
import {getBlogCollection,getCollectionsByCategory,getUniqueTags,sortMDByDate} from '@/server'
import config from '@/site-config'
import { paginatedCacheKey } from '@/utils/incremental-content'
export const getStaticPaths = (async ({ paginate }) => {
  const categoryMap: Record<string, string> = {
    'all': '全部',
    'tech': '技术',
    'travel': '旅行',
    'daily': '文字',
    'research': '学术',
    'journal': 'Month Journal'
  }

  const categoryOrder = ['all', 'daily', 'research', 'tech', 'travel'] as const

  const allCollections = await getBlogCollection()

  const uniqueCategories = [...categoryOrder]

  return uniqueCategories.flatMap((category, index) => {
    const collections = sortMDByDate(category === 'all' ? allCollections : getCollectionsByCategory(allCollections, category))
    const uniqueTags = getUniqueTags(collections)
    const collectionsCount = collections.length

    // Get previous and next categories (circular navigation)
    const prevIndex = index === 0 ? uniqueCategories.length - 1 : index - 1
    const nextIndex = index === uniqueCategories.length - 1 ? 0 : index + 1
    const prevCategory = uniqueCategories[prevIndex]
    const nextCategory = uniqueCategories[nextIndex]

    return paginate(collections, {
      params: { category },
      pageSize: config.content?.blogPageSize || 8,
      props: { uniqueTags, collectionsCount, category, prevCategory, nextCategory, categoryMap }
    }).map(path => ({...path, cacheKey: paginatedCacheKey(path.props.page, [uniqueTags, collectionsCount, category, prevCategory, nextCategory, categoryMap], allCollections)}))
  })
}) satisfies GetStaticPaths
