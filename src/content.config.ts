import { defineCollection } from 'astro:content'
import { z } from 'astro/zod'
import { glob } from 'astro/loaders'
import { existsSync } from 'node:fs'

// Astro 5's glob loader returns early for an empty folder, leaving cached entries.
// Prune removed sources first so withdrawing the last article also removes its pages.
const articleGlob: typeof glob = options => {
  const loader = glob(options)
  return {...loader, load: async context => {
    for (const [id, entry] of context.store.entries()) {
      if (entry.filePath && !existsSync(new URL(entry.filePath, context.config.root))) {
        context.store.delete(id)
      }
    }
    await loader.load(context)
  }}
}

import { contentSchemas } from './libs/content-schema.mjs'

const articleID = ({entry}: {entry:string}) => entry.replace(/\\/g,'/').replace(/\/index(?:-en)?\.(md|mdx)$/,'')
const blog = defineCollection({
  loader: articleGlob({base:'./src/content/blogs',pattern:'**/index.{md,mdx}',generateId:articleID}),
  schema:({image})=>contentSchemas(z,image).blog
})
const blogEn = defineCollection({
  loader: articleGlob({base:'./src/content/blogs',pattern:'**/index-en.{md,mdx}',generateId:articleID}),
  schema:({image})=>contentSchemas(z,image).blog
})
const research = defineCollection({
  loader: articleGlob({base:'./src/content/research',pattern:'**/index.{md,mdx}',generateId:articleID}),
  schema:({image})=>contentSchemas(z,image).research
})
const researchEn = defineCollection({
  loader: articleGlob({base:'./src/content/research',pattern:'**/index-en.{md,mdx}',generateId:articleID}),
  schema:({image})=>contentSchemas(z,image).research
})

const collectionSchema = ({ image }: { image: () => any }) =>
  z.object({
    title: z.string(),
    /** Optional English title used on /en routes */
    title_en: z.string().optional(),
    description: z.string().optional(),
    /** Optional English description used on /en routes */
    description_en: z.string().optional(),
    heroImage: z
      .object({
        src: image(),
        alt: z.string().optional(),
        inferSize: z.boolean().optional(),
        width: z.number().optional(),
        height: z.number().optional()
      })
      .optional(),
    bloglist: z.array(z.string()).default([])
  })

const postCollections = defineCollection({
  loader: articleGlob({ base: './src/content/collection', pattern: '**/*.{md,mdx}' }),
  schema: collectionSchema
})

export const collections = { blog, blogEn, research, researchEn, postCollections }
